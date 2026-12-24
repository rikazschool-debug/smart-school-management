import {
  createFixture,
  custody,
  expense,
  must,
  admin,
  cleanup,
  dir,
  type Fixture,
} from "./wafeq-four-fixture";
import {
  stageWafeqSourceJourney,
  simulateFinancialOperation,
} from "../src/lib/wafeq-financial.server";
import { writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
const checks: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  checks.push(name);
  console.log("PASS", name);
}
let f: Fixture | undefined;
try {
  f = await createFixture("payment-restart");
  const c = await custody(f, 100),
    e = await expense(f, c.id, 20);
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_expenses", e);
  const ops = await must(
    admin.from("wf_operations").select("id,operation").eq("connection_id", f.connection),
  );
  for (const op of ["contact.create", "bill.create"])
    await simulateFinancialOperation(
      f.owner.id,
      f.org,
      f.connection,
      ops.find((o) => o.operation === op)!.id,
    );
  const payment = ops.find((o) => o.operation === "payment.create")!;
  const path = dir + "/payment-restart-process.json";
  writeFileSync(
    path,
    JSON.stringify({
      owner: f.owner.id,
      org: f.org,
      connection: f.connection,
      operation: payment.id,
    }),
  );
  if (existsSync(path + ".committed")) rmSync(path + ".committed");
  const killed = spawnSync(
    process.execPath,
    ["scripts/wafeq-four-worker.ts", path, "--kill-before-finish"],
    { cwd: "/dev-server", env: process.env, encoding: "utf8", timeout: 60000 },
  );
  check(
    "actual payment worker receives SIGKILL after provider commit",
    killed.signal === "SIGKILL" && existsSync(path + ".committed"),
  );
  let expired = false;
  for (let n = 0; n < 40; n++) {
    const o = await must(
      admin.from("wf_operations").select("lease_until").eq("id", payment.id).single(),
    );
    if (o.lease_until && new Date(o.lease_until).getTime() < Date.now()) {
      expired = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!expired) throw new Error("lease_did_not_expire");
  const trace = dir + "/payment-recovery-methods.jsonl";
  if (existsSync(trace)) rmSync(trace);
  const resumed = spawnSync(process.execPath, ["scripts/wafeq-four-worker.ts", path], {
    cwd: "/dev-server",
    env: { ...process.env, WF_FOUR_TRACE: trace },
    encoding: "utf8",
    timeout: 60000,
  });
  if (resumed.status !== 0) throw new Error(resumed.stderr);
  check(
    "fresh process recovers the committed payment",
    JSON.parse(resumed.stdout.trim()).recovered === 1,
  );
  const methods = existsSync(trace)
    ? readFileSync(trace, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((s) => JSON.parse(s).method)
    : [];
  check(
    "payment recovery performs reads and never another POST",
    methods.length > 0 && methods.every((m) => m === "GET"),
  );
  const docs = await must(
      admin
        .from("wf_alt_documents")
        .select("document_id,resource,document")
        .eq("connection_id", f.connection),
    ),
    o = await must(
      admin
        .from("wf_operations")
        .select("simulation_state,simulation_result,state,wafeq_id")
        .eq("id", payment.id)
        .single(),
    );
  check(
    "original bill/payment IDs survive restart without duplicates or official posting",
    docs.filter((d) => d.resource === "payments").length === 1 &&
      o.simulation_state === "succeeded" &&
      o.state === "blocked" &&
      o.wafeq_id === null &&
      docs.find((d) => d.resource === "payments")!.document.bill_payments[0].bill ===
        docs.find((d) => d.resource === "bills")!.document_id,
  );
  writeFileSync(
    dir + "/payment-restart.json",
    JSON.stringify({ checks, passed: checks.length, methods, org: f.org }, null, 2),
  );
  console.log("PAYMENT_RESTART " + checks.length + "/" + checks.length);
} finally {
  if (f) await cleanup(f);
}
