import {
  createFixture,
  custody,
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
  runSimulationWafeqWorker,
} from "../src/lib/wafeq-financial.server";
import { writeFileSync } from "node:fs";
const checks: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  checks.push(name);
  console.log("PASS", name);
}
let f: Fixture | undefined;
try {
  f = await createFixture("supplier-payments");
  const c = await custody(f, 100),
    e = await expense(f, c.id, 20);
  const stage = await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_expenses", e);
  if (stage.blockers.length) throw new Error(JSON.stringify(stage.blockers));
  for (let n = 0; n < 6; n++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  let docs = await must(
    admin
      .from("wf_alt_documents")
      .select("resource,document_id,document")
      .eq("connection_id", f.connection),
  );
  const bill = docs.find((d) => d.resource === "bills")!,
    payment = docs.find((d) => d.resource === "payments")!;
  check(
    "actual approved custody spending pays the generated original supplier bill",
    !!payment &&
      payment.document.bill_payments[0].bill === bill.document_id &&
      Number(payment.document.amount) === 20,
  );
  const r = (await must(
    f.holder.client.rpc("pc_refund_create", {
      _expense: e,
      _amount: 5,
      _reason: "رد مبلغ محصل للاختبار",
      _key: key(),
    }),
  )) as string;
  await file(f, "refund", r, f.holder);
  await must(
    f.accountant.client.rpc("pc_refund_decide", {
      _id: r,
      _collect: true,
      _reason: null,
    }),
  );
  const refund = await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_refunds", r);
  if (refund.blockers.length) throw new Error(JSON.stringify(refund.blockers));
  for (let n = 0; n < 8; n++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  docs = await must(
    admin
      .from("wf_alt_documents")
      .select("resource,document_id,document")
      .eq("connection_id", f.connection),
  );
  const note = docs.find((d) => d.resource === "debit-notes")!,
    returned = docs.find((d) => d.resource === "payments" && d.document.debit_note_payments)!;
  check(
    "independently collected supplier refund creates a payment on its real debit note",
    !!returned &&
      returned.document.debit_note_payments[0].debit_note === note.document_id &&
      Number(returned.document.amount) === 5,
  );
  const own = await expense(f, null, 11);
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_expenses", own);
  for (let n = 0; n < 5; n++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check(
    "own-funds liability never pretends a company payment or employee reimbursement",
    (
      await must(
        admin
          .from("wf_alt_documents")
          .select("document_id")
          .eq("connection_id", f.connection)
          .eq("resource", "payments"),
      )
    ).length === 2,
  );
  const before = (
    await must(
      admin.from("wf_alt_documents").select("document_id").eq("connection_id", f.connection),
    )
  ).length;
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_refunds", r);
  for (let n = 0; n < 4; n++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check(
    "original supplier payment and refund replay retain every original document ID",
    (
      await must(
        admin.from("wf_alt_documents").select("document_id").eq("connection_id", f.connection),
      )
    ).length === before,
  );
  check(
    "accounting worker does not modify the actual custody balance",
    Number((await must(f.owner.client.rpc("pc_custody_get", { _id: c.id }))).bal.book) === 85,
  );
  writeFileSync(
    dir + "/payments.json",
    JSON.stringify({ checks, passed: checks.length, org: f.org }, null, 2),
  );
  console.log("SUPPLIER_PAYMENTS " + checks.length + "/" + checks.length);
} finally {
  if (f) await cleanup(f);
}
