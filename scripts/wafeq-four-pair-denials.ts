import {
  createFixture,
  custody,
  must,
  admin,
  cleanup,
  dir,
  type Fixture,
} from "./wafeq-four-fixture";
import {
  approveWafeqPairSide,
  stageApprovedWafeqPair,
  readWafeqPairStatus,
  type PairInput,
} from "../src/lib/wafeq-pairs.server";
import { runSimulationWafeqWorker } from "../src/lib/wafeq-financial.server";
import { writeFileSync } from "node:fs";
const checks: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  checks.push(name);
  console.log("PASS", name);
}
let l: Fixture | undefined, r: Fixture | undefined;
try {
  l = await createFixture("pair-denials-left");
  r = await createFixture("pair-denials-right");
  const a = await custody(l, 100),
    b = await custody(r, 100);
  async function node(f: Fixture, id: string, key: string) {
    const p = await must(
      admin.rpc("_wf_source_projection", {
        _actor: f.owner.id,
        _org: f.org,
        _connection: f.connection,
        _type: "pc_moves",
        _id: id,
      }),
    );
    return {
      key,
      source_type: "pc_moves",
      source_id: id,
      source_hash: p.source_hash,
      operation: "journey." + key + ".create",
      request: {
        date: "2026-12-13",
        external_id: "pair:" + key,
        _document_kind: "journal",
        _simulation_blockers: [],
        line_items: [
          {
            account: "synthetic-accounts-1",
            amount: "100.00",
            amount_to_bcy: "100.00",
            currency: "SAR",
            description: "تسوية معتمدة",
          },
          {
            account: "synthetic-accounts-2",
            amount: "-100.00",
            amount_to_bcy: "-100.00",
            currency: "SAR",
            description: "تسوية معتمدة",
          },
        ],
      },
      mapping: p.mapping_snapshot,
      dependencies: [],
      bindings: [],
    };
  }
  const input: PairInput = {
    leftOrg: l.org,
    leftConnection: l.connection,
    rightOrg: r.org,
    rightConnection: r.connection,
    key: "rollback-pair",
    leftNodes: [await node(l, a.move, "rollback-pair")],
    rightNodes: [await node(r, b.move, "rollback-pair")],
  };
  async function approve(i: PairInput) {
    await approveWafeqPairSide(l!.owner.id, i);
    await approveWafeqPairSide(r!.owner.id, {
      ...i,
      leftOrg: i.rightOrg,
      leftConnection: i.rightConnection,
      rightOrg: i.leftOrg,
      rightConnection: i.leftConnection,
      leftNodes: i.rightNodes,
      rightNodes: i.leftNodes,
    });
  }
  const bad = structuredClone(input);
  bad.rightNodes[0]!.source_hash = "tampered";
  await approve(bad);
  let refusal = false;
  try {
    await stageApprovedWafeqPair(l.owner.id, bad);
  } catch {
    refusal = true;
  }
  check(
    "right source refusal rolls back every left-side operation",
    refusal &&
      (await must(admin.from("wf_operations").select("id").eq("connection_id", l.connection)))
        .length === 0 &&
      (await must(admin.from("wf_journey_pairs").select("id").eq("left_connection", l.connection)))
        .length === 0,
  );
  const malformed = structuredClone(input);
  malformed.rightNodes[0]!.request.line_items = [];
  let malformedRefused = false;
  try {
    await approveWafeqPairSide(r.owner.id, {
      ...malformed,
      leftOrg: r.org,
      leftConnection: r.connection,
      rightOrg: l.org,
      rightConnection: l.connection,
      leftNodes: malformed.rightNodes,
      rightNodes: malformed.leftNodes,
    });
  } catch {
    malformedRefused = true;
  }
  check("empty journals cannot be approved as paired documents", malformedRefused);
  const unknown = structuredClone(input);
  unknown.rightNodes[0]!.request.line_items[0].account = "not-this-connection";
  await approve(unknown);
  let account = false;
  try {
    await stageApprovedWafeqPair(l.owner.id, unknown);
  } catch {
    account = true;
  }
  check("foreign accounting IDs cannot enter either side", account);
  await approve(input);
  const membership = await must(
    admin.from("memberships").select("*").eq("org_id", r.org).eq("user_id", r.owner.id).single(),
  );
  await must(admin.from("memberships").delete().eq("id", membership.id));
  let revoked = false;
  try {
    await stageApprovedWafeqPair(l.owner.id, input);
  } catch {
    revoked = true;
  }
  await must(admin.from("memberships").insert(membership));
  check(
    "right authority is rechecked after its saved approval",
    revoked &&
      (await must(admin.from("wf_operations").select("id").eq("connection_id", l.connection)))
        .length === 0,
  );
  await stageApprovedWafeqPair(l.owner.id, input);
  await runSimulationWafeqWorker(l.owner.id, l.org, l.connection, 100);
  check(
    "pair status preserves an unfinished counterpart",
    !(await readWafeqPairStatus(l.owner.id, input)).complete,
  );
  await runSimulationWafeqWorker(r.owner.id, r.org, r.connection, 100);
  check(
    "pair completes only after both independently authorized journals succeed",
    (await readWafeqPairStatus(l.owner.id, input)).complete,
  );
  writeFileSync(
    dir + "/pair-denials.json",
    JSON.stringify({ checks, passed: checks.length, orgs: [l.org, r.org] }, null, 2),
  );
  console.log("PAIR_DENIALS " + checks.length + "/" + checks.length);
} finally {
  if (l) await cleanup(l);
  if (r) await cleanup(r);
}
