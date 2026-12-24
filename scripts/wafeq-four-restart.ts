import {
  createFixture,
  expense,
  must,
  admin,
  cleanup,
  dir,
  file,
  key,
  type Fixture,
} from "./wafeq-four-fixture";
import {
  stageWafeqSourceJourney,
  simulateFinancialOperation,
} from "../src/lib/wafeq-financial.server";
import { writeFileSync, existsSync, rmSync } from "node:fs";
const checks: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  checks.push(name);
  console.log("PASS", name);
}
async function subprocess(f: Fixture, operation?: string) {
  const file = dir + "/restart-process.json";
  writeFileSync(
    file,
    JSON.stringify({
      owner: f.owner.id,
      org: f.org,
      connection: f.connection,
      operation,
    }),
  );
  if (existsSync(file + ".committed")) rmSync(file + ".committed");
  const { spawnSync } = await import("node:child_process");
  const result = spawnSync(
    process.execPath,
    ["scripts/wafeq-four-worker.ts", file, ...(operation ? ["--kill-before-finish"] : [])],
    { cwd: "/dev-server", env: process.env, encoding: "utf8", timeout: 60000 },
  );
  const code = result.status,
    out = result.stdout ?? "",
    err = result.stderr ?? "",
    signal = result.signal;
  if (operation) {
    if (!(signal === "SIGKILL" && existsSync(file + ".committed")))
      throw new Error("crash point not reached:" + JSON.stringify({ code, out, err }));
    check("worker was actually killed after provider commit", true);
  } else if (code !== 0) throw new Error(err);
  return out;
}
async function expiry(id: string) {
  for (let n = 0; n < 40; n++) {
    const row = await must(admin.from("wf_operations").select("lease_until").eq("id", id).single());
    if (row.lease_until && new Date(row.lease_until).getTime() < Date.now()) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("lease_did_not_expire");
}
let f: Fixture | undefined;
try {
  f = await createFixture("restart");
  for (const point of ["parent", "child"] as const) {
    const source = await expense(f, null, point === "parent" ? 31 : 32);
    const staged = await stageWafeqSourceJourney(
      f.owner.id,
      f.org,
      f.connection,
      "pc_expenses",
      source,
    );
    if (staged.blockers.length) throw new Error(JSON.stringify(staged.blockers));
    const operations = await must(
      admin
        .from("wf_operations")
        .select("id,source_id,operation,dependency_ids,simulation_state")
        .eq("connection_id", f.connection)
        .eq("source_id", source),
    );
    const contact = operations.find((r) => r.operation === "contact.create")!,
      bill = operations.find((r) => r.operation === "bill.create")!;
    if (point === "child")
      await simulateFinancialOperation(f.owner.id, f.org, f.connection, contact.id);
    const crashed = point === "parent" ? contact : bill;
    await subprocess(f, crashed.id);
    const before = await must(
      admin
        .from("wf_operations")
        .select("fence,simulation_state,idempotency_key")
        .eq("id", crashed.id)
        .single(),
    );
    check(
      point + " crash preserves claimed operation and identity",
      before.simulation_state === "processing",
    );
    const providerBefore = await must(
      admin.from("wf_alt_documents").select("document_id").eq("connection_id", f.connection),
    );
    check(point + " durable provider commit survived process death", providerBefore.length >= 1);
    await expiry(crashed.id);
    const resumed = await subprocess(f);
    check(
      point + " fresh process recovers an expired lease by reading",
      JSON.parse(resumed.trim()).recovered >= 1,
    );
    const after = await must(
      admin
        .from("wf_operations")
        .select("fence,simulation_state,idempotency_key")
        .eq("id", crashed.id)
        .single(),
    );
    check(
      point + " operation succeeds under the original permanent identity",
      after.simulation_state === "succeeded" &&
        after.idempotency_key === before.idempotency_key &&
        after.fence > before.fence,
    );
    const stale = await admin.rpc("_wf_sim_finish", {
      _actor: f.owner.id,
      _org: f.org,
      _connection: f.connection,
      _id: crashed.id,
      _fence: before.fence,
      _outcome: "succeeded",
      _result: {},
      _retry_seconds: 0,
    });
    check(point + " stale worker finish is refused", !!stale.error);
    const ownDocs = await must(
      admin
        .from("wf_alt_documents")
        .select("document_id,resource,document")
        .eq("connection_id", f.connection),
    );
    check(
      point + " descendants use the recovered parent ID",
      ownDocs
        .filter((d) => d.resource === "bills")
        .every((d) =>
          ownDocs.some(
            (parent) => parent.resource === "contacts" && parent.document_id === d.document.contact,
          ),
        ),
    );
    const count = ownDocs.length;
    await subprocess(f);
    check(
      point + " repeated fresh process creates no duplicate documents",
      (
        await must(
          admin.from("wf_alt_documents").select("document_id").eq("connection_id", f.connection),
        )
      ).length === count,
    );
  }
  const operations = await must(
    admin
      .from("wf_operations")
      .select("state,wafeq_id,simulation_state")
      .eq("connection_id", f.connection),
  );
  check(
    "every crash-tested document completed without external accounting confirmation",
    operations.every(
      (o) => o.simulation_state === "succeeded" && o.state === "blocked" && o.wafeq_id === null,
    ),
  );
  writeFileSync(
    dir + "/restart.json",
    JSON.stringify(
      {
        checks,
        passed: checks.length,
        operations: operations.length,
        org: f.org,
        realPosting: false,
      },
      null,
      2,
    ),
  );
  console.log("RESTART " + checks.length + "/" + checks.length);
} finally {
  if (f) await cleanup(f);
}
