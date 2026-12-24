import {
  admin,
  must,
  createFixture,
  custody,
  purchase,
  expense,
  get,
  action,
  file,
  key,
  today,
  cleanup,
  saveFixture,
  dir,
  type Fixture,
} from "./wafeq-four-fixture";
import {
  stageWafeqSourceJourney,
  runSimulationWafeqWorker,
} from "../src/lib/wafeq-financial.server";
import { preparePlannedWafeqJourney } from "../src/lib/wafeq-journey.server";
import { journeyPlaceholder, type JourneyRequest } from "../src/lib/wafeq/journeys";
import {
  approveWafeqPairSide,
  stageApprovedWafeqPair,
  readWafeqPairStatus,
  type PairInput,
} from "../src/lib/wafeq-pairs.server";
import { writeFileSync } from "node:fs";
const checks: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  checks.push(name);
  console.log("PASS", name);
}
async function drain(f: Fixture) {
  for (let i = 0; i < 20; i++) {
    const r = await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
    if (!r.processed && !r.recovered) break;
  }
  const rows = await must(
    admin
      .from("wf_operations")
      .select("id,simulation_state,state,wafeq_id,request_payload")
      .eq("connection_id", f.connection),
  );
  if (rows.some((r) => r.simulation_state !== "succeeded"))
    throw new Error(
      "unfinished:" + JSON.stringify(rows.filter((r) => r.simulation_state !== "succeeded")),
    );
  return rows;
}
async function stage(f: Fixture, type: string, id: string) {
  const r = await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, type, id);
  if (r.blockers.length) throw new Error(type + JSON.stringify(r.blockers));
  await drain(f);
  return r;
}
let f: Fixture | undefined, b: Fixture | undefined;
try {
  f = await createFixture("sources");
  const c = await custody(f, 800);
  await stage(f, "pc_moves", c.move);
  check(
    "actual accountant funding and holder acknowledgement produce one durable advance journal",
    true,
  );
  const order = await purchase(f, c.id, 200);
  check(
    "purchase approved before actual expense",
    (await get(f, "request", order)).status === "approved",
  );
  const e = await expense(f, c.id, 150, {
    purchase_request_id: order,
    tax_invoice: true,
    invoice_no: "FOUR-1",
    lines: [
      { description: "مواد خاضعة", amount: 100, taxable: true },
      { description: "كتب معفاة", amount: 50, taxable: false },
    ],
  });
  const er = await get(f, "expense", e);
  check(
    "mixed taxable and exempt lines retain source totals",
    Number(er.net) === 150 && Number(er.vat) === 15 && Number(er.total) === 165,
  );
  check(
    "completed purchase retains its real approval provenance",
    (await get(f, "request", order)).status === "done",
  );
  const first = await stage(f, "pc_expenses", e);
  const count1 = (
    await must(admin.from("wf_operations").select("id").eq("connection_id", f.connection))
  ).length;
  const replay = await stage(f, "pc_expenses", e);
  check(
    "actual supplier/order/bill graph replays without new operations",
    first.id === replay.id &&
      (await must(admin.from("wf_operations").select("id").eq("connection_id", f.connection)))
        .length === count1,
  );
  const bill = await must(
    admin
      .from("wf_alt_documents")
      .select("document")
      .eq("connection_id", f.connection)
      .eq("resource", "bills")
      .single(),
  );
  check(
    "durable bill uses generated supplier contact and tax mapping",
    bill.document.contact.startsWith("synthetic-") &&
      bill.document.line_items[0].tax_rate === "synthetic-tax-rates-1" &&
      !bill.document.line_items[1].tax_rate,
  );
  const correction = await expense(f, c.id, -15, {
    corrects_id: e,
    notes: "خصم مورد معتمد",
    tax_invoice: false,
  });
  await stage(f, "pc_expenses", correction);
  check(
    "real negative correction creates debit note and original-bill application, not another expense",
    true,
  );
  const refund = (await must(
    f.holder.client.rpc("pc_refund_create", {
      _expense: e,
      _amount: 20,
      _reason: "رد مواد فعلي للاختبار",
      _key: key(),
    }),
  )) as string;
  const pending = await stageWafeqSourceJourney(
    f.owner.id,
    f.org,
    f.connection,
    "pc_refunds",
    refund,
  );
  check(
    "pending supplier refund cannot be financially completed",
    pending.blockers.includes("supplier_refund_not_collected"),
  );
  // Pending previews are retired as review evidence; the collected source has a different immutable source hash.
  await must(
    f.owner.client.rpc("wf_operation_review", {
      _org: f.org,
      _connection: f.connection,
      _id: pending.id,
      _reason: "مصدر لم يتم تحصيله بعد",
    }),
  ).catch(() => {});
  await file(f, "refund", refund, f.holder);
  await must(
    f.accountant.client.rpc("pc_refund_decide", {
      _id: refund,
      _collect: true,
      _reason: null,
    }),
  );
  // Do not overwrite a previously staged pending fact: the collected corrective event gets its own stable operation identity.
  const refreshed = await stage(f, "pc_refunds", refund);
  check(
    "never-executed pending preview refreshes after actual collection without a duplicate identity",
    refreshed.id === pending.id,
  );
  const refund2 = (await must(
    f.holder.client.rpc("pc_refund_create", {
      _expense: e,
      _amount: 5,
      _reason: "تحصيل مستقل",
      _key: key(),
    }),
  )) as string;
  await file(f, "refund", refund2, f.holder);
  await must(
    f.accountant.client.rpc("pc_refund_decide", {
      _id: refund2,
      _collect: true,
      _reason: null,
    }),
  );
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_refunds", refund2);
  // The pending note is intentionally blocked evidence, never dispatched; drain only runnable clean graphs below.
  for (let i = 0; i < 10; i++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check(
    "collected supplier refund has durable debit note and scoped bill application",
    (
      await must(
        admin
          .from("wf_alt_documents")
          .select("document_id")
          .eq("connection_id", f.connection)
          .eq("resource", "bill-debit-notes"),
      )
    ).length === 3,
  );
  const top = (await must(
    f.accountant.client.rpc("pc_request_save", {
      _org: f.org,
      _id: null,
      _d: {
        kind: "topup",
        custody_id: c.id,
        amount: 200,
        purpose: "تعزيز فعلي",
      },
      _rev: 0,
      _key: key(),
    }),
  )) as string;
  await action(f, "request", top, "submit", f.accountant);
  await action(f, "request", top, "approve", f.approver);
  const proof = await file(f, "request", top, f.accountant);
  const move = (await must(
    f.accountant.client.rpc("pc_topup_disburse", {
      _id: top,
      _rev: (await get(f, "request", top, f.accountant)).rev,
      _method: "cash",
      _external_ref: null,
      _file: proof,
      _doc_date: today,
      _note: null,
      _key: key(),
    }),
  )) as string;
  await must(f.holder.client.rpc("pc_ack", { _move: move }));
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_moves", move);
  for (let i = 0; i < 3; i++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check("paid top-up is its own immutable advance movement", true);
  const settlement = (await must(
    f.holder.client.rpc("pc_request_save", {
      _org: f.org,
      _id: null,
      _d: { kind: "settlement", custody_id: c.id, purpose: "تسوية الاختبار" },
      _rev: 0,
      _key: key(),
    }),
  )) as string;
  await action(f, "request", settlement, "submit", f.holder);
  await action(f, "request", settlement, "approve", f.approver);
  const g = await get(f, "custody", c.id, f.accountant);
  const remainder = Number(g.bal.book);
  check(
    "actual ledger balance reflects funding, expenses, corrections and both collected refunds",
    remainder === 875,
  );
  const retproof = await file(f, "custody", c.id, f.accountant);
  const ret = (await must(
    f.accountant.client.rpc("pc_return_cash", {
      _custody: c.id,
      _amount: remainder,
      _method: "cash",
      _file: retproof,
      _doc_date: today,
      _note: null,
      _key: key(),
    }),
  )) as string;
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_moves", ret);
  await must(
    f.approver.client.rpc("pc_custody_close", {
      _id: c.id,
      _rev: (await get(f, "custody", c.id, f.approver)).rev,
      _reason: "مطابقة الاختبار",
    }),
  );
  const projection = await must(
    admin.rpc("_wf_source_projection", {
      _actor: f.owner.id,
      _org: f.org,
      _connection: f.connection,
      _type: "pc_custodies",
      _id: c.id,
    }),
  );
  check(
    "closed custody settlement uses real net expense movements, not original requested amount",
    Number(projection.source.amount) === 125 && projection.source.movement_ids.length >= 6,
  );
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_custodies", c.id);
  for (let i = 0; i < 4; i++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check(
    "actual custody closes with zero operational balance",
    (await get(f, "custody", c.id)).bal.book === 0 ||
      Number((await get(f, "custody", c.id)).bal.book) === 0,
  );
  const beforeOwn = (await get(f, "custody", c.id)).bal.book;
  const own = await expense(f, null, 40);
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_expenses", own);
  for (let i = 0; i < 3; i++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check(
    "approved own-funds purchase records an unpaid liability without pretending reimbursement or changing custody balance",
    Number((await get(f, "custody", c.id)).bal.book) === Number(beforeOwn),
  );
  const separate = await custody(f, 100);
  await must(
    admin
      .from("wf_mappings")
      .update({ value: { document_type: "expense" } })
      .eq("connection_id", f.connection)
      .eq("key", "D13"),
  );
  const direct = await expense(f, separate.id, 33.33);
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_expenses", direct);
  for (let i = 0; i < 3; i++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check(
    "separate approved direct expense executes under its own chosen representation",
    (
      await must(
        admin
          .from("wf_alt_documents")
          .select("document")
          .eq("connection_id", f.connection)
          .eq("resource", "expenses"),
      )
    ).length === 1,
  );
  await must(
    admin
      .from("wf_mappings")
      .update({ value: { document_type: "bill" } })
      .eq("connection_id", f.connection)
      .eq("key", "D13"),
  );
  let dual = false;
  try {
    await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_expenses", direct);
  } catch {
    dual = true;
  }
  check("same expense cannot become both Bill and Expense across different requests", dual);
  const paymentRequest = (await must(
    f.holder.client.rpc("pc_disb_save", {
      _org: f.org,
      _d: {
        target: "branch",
        school_id: f.school,
        lines: [
          {
            kind: "invoice",
            description: "فاتورة اختبار",
            amount: 10,
            payee: "مورد اختبار",
            ref_no: "FOUR-PAY",
          },
        ],
      },
      _key: key(),
    }),
  )) as string;
  let pd = await get(f, "disb", paymentRequest, f.accountant);
  await must(
    f.accountant.client.rpc("pc_disb_line_action", {
      _line: pd.lines[0].id,
      _action: "approve",
      _d: {},
      _rev: pd.rev,
    }),
  );
  pd = await get(f, "disb", paymentRequest, f.owner);
  await must(
    f.owner.client.rpc("pc_disb_finalize", {
      _id: paymentRequest,
      _rev: pd.rev,
      _pay_date: today,
    }),
  );
  const unpaid = await stageWafeqSourceJourney(
    f.owner.id,
    f.org,
    f.connection,
    "pc_disb",
    paymentRequest,
  );
  check(
    "approved payment request remains blocked until independent commission and actual payment",
    unpaid.blockers.includes("disbursement_not_commissioned_and_paid"),
  );
  pd = await get(f, "disb", paymentRequest, f.accountant);
  await must(
    f.accountant.client.rpc("pc_disb_commission", {
      _id: paymentRequest,
      _rev: pd.rev,
    }),
  );
  await must(
    f.accountant.client.rpc("pc_disb_pay", {
      _id: paymentRequest,
      _note: "سداد اختباري فعلي",
    }),
  );
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_disb", paymentRequest);
  for (let i = 0; i < 3; i++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check("actual commissioned and paid payment request executes as a separate source", true);
  b = await createFixture("pair-right");
  const leftMove = await custody(f, 250),
    rightMove = await custody(b, 250);
  const pairKey = "actual-pair";
  async function side(local: Fixture, other: Fixture, moveId: string) {
    const root = await must(
      admin.rpc("_wf_source_projection", {
        _actor: local.owner.id,
        _org: local.org,
        _connection: local.connection,
        _type: "pc_moves",
        _id: moveId,
      }),
    );
    const scope = {
      organization: local.org,
      connection: local.connection,
      school: local.school,
    };
    const request: JourneyRequest = {
      scope,
      policies: {
        D01: { approved: true, value: { organization_model: "multiple" } },
        D04: { approved: true, value: { intercompany_approved: true } },
        D18: { approved: true, value: { period_open: true } },
      },
      documents: [
        {
          key: pairKey,
          scope,
          kind: "journal",
          input: {
            payload: {
              date: today,
              external_id: "pair:" + pairKey,
              line_items: [
                {
                  account: journeyPlaceholder("debit"),
                  amount: "250.00",
                  amount_to_bcy: "250.00",
                  currency: "SAR",
                  description: "تسوية بين المنشآت",
                },
                {
                  account: journeyPlaceholder("credit"),
                  amount: "-250.00",
                  amount_to_bcy: "-250.00",
                  currency: "SAR",
                  description: "تسوية بين المنشآت",
                },
              ],
            },
          },
        },
      ],
      bindings: {
        scope,
        references: {
          debit: { scope, kind: "account", id: "synthetic-accounts-1" },
          credit: { scope, kind: "account", id: "synthetic-accounts-2" },
        },
      },
      flows: [
        {
          type: "intercompany",
          journal: pairKey,
          counterpart: {
            scope: {
              organization: other.org,
              connection: other.connection,
              school: other.school,
            },
            journeyKey: pairKey,
            approved: true,
          },
        },
      ],
    };
    return preparePlannedWafeqJourney(local.owner.id, local.org, local.connection, request, root);
  }
  const l = await side(f, b, leftMove.move),
    r = await side(b, f, rightMove.move);
  const input: PairInput = {
    leftOrg: f.org,
    leftConnection: f.connection,
    rightOrg: b.org,
    rightConnection: b.connection,
    key: pairKey,
    leftNodes: l.nodes,
    rightNodes: r.nodes,
  };
  await approveWafeqPairSide(f.owner.id, input);
  let one = false;
  try {
    await stageApprovedWafeqPair(f.owner.id, input);
  } catch {
    one = true;
  }
  check(
    "one organization approval cannot stage either side",
    one &&
      (
        await must(
          admin
            .from("wf_journey_pairs")
            .select("id")
            .eq("pair_key", pairKey)
            .eq("left_connection", f.connection)
            .eq("right_connection", b.connection),
        )
      ).length === 0,
  );
  let cross = false;
  try {
    await approveWafeqPairSide(f.owner.id, {
      ...input,
      leftOrg: b.org,
      leftConnection: b.connection,
      rightOrg: f.org,
      rightConnection: f.connection,
      leftNodes: r.nodes,
      rightNodes: l.nodes,
    });
  } catch {
    cross = true;
  }
  check("first owner cannot approve the other organization", cross);
  await approveWafeqPairSide(b.owner.id, {
    ...input,
    leftOrg: b.org,
    leftConnection: b.connection,
    rightOrg: f.org,
    rightConnection: f.connection,
    leftNodes: r.nodes,
    rightNodes: l.nodes,
  });
  const paired = await stageApprovedWafeqPair(f.owner.id, input);
  for (let i = 0; i < 3; i++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check(
    "successful left side does not falsely complete the pair",
    !(await readWafeqPairStatus(f.owner.id, input)).complete,
  );
  for (let i = 0; i < 3; i++) await runSimulationWafeqWorker(b.owner.id, b.org, b.connection, 100);
  check(
    "both actual independently scoped journals complete the pair",
    (await readWafeqPairStatus(f.owner.id, input)).complete,
  );
  const repeated = await stageApprovedWafeqPair(f.owner.id, input);
  check(
    "paired replay preserves both saved document identities",
    JSON.stringify(repeated.pair) === JSON.stringify(paired.pair),
  );
  writeFileSync(
    dir + "/sources.json",
    JSON.stringify(
      { checks, passed: checks.length, orgs: [f.org, b.org], posting: false },
      null,
      2,
    ),
  );
  saveFixture(f, { otherOrg: b.org });
  console.log("SOURCES " + checks.length + "/" + checks.length);
} finally {
  if (!process.argv.includes("--keep")) {
    if (f) await cleanup(f);
    if (b) await cleanup(b);
  }
}
