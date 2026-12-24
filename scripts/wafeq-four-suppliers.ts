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
  f = await createFixture("supplier-identities");
  const c = await custody(f, 500);
  const a = await must(
      f.owner.client.rpc("pc_supplier_save", {
        _org: f.org,
        _id: null,
        _d: { name: "مورد اختبار ألف", activity: "اختبار" },
        _rev: 0,
      }),
    ),
    b = await must(
      f.owner.client.rpc("pc_supplier_save", {
        _org: f.org,
        _id: null,
        _d: { name: "مورد اختبار ألف فرع", activity: "اختبار" },
        _rev: 0,
      }),
    );
  const ids = [];
  for (const [vendor, amount] of [
    [a, 10],
    [a, 11],
    [b, 12],
  ] as const) {
    const e = await expense(f, c.id, amount, {
      supplier_id: vendor.id,
      supplier: vendor.name,
    });
    ids.push(e);
    await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_expenses", e);
  }
  for (let n = 0; n < 8; n++) await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  const docs = await must(
    admin
      .from("wf_alt_documents")
      .select("resource,document_id,document")
      .eq("connection_id", f.connection),
  );
  const contacts = docs.filter((d) => d.resource === "contacts"),
    bills = docs.filter((d) => d.resource === "bills");
  check(
    "one registry identity creates only one supplier contact across different expense sources",
    contacts.length === 2 && bills.length === 3,
  );
  check(
    "distinct registry suppliers with similar names remain separate",
    new Set(contacts.map((d) => d.document_id)).size === 2,
  );
  const byAmount = (amount: number) =>
    bills.find((d) => Number(d.document.line_items[0].unit_amount) === amount)!.document;
  check(
    "two expenses reuse the exact same supplier ID",
    byAmount(10).contact === byAmount(11).contact && byAmount(12).contact !== byAmount(10).contact,
  );
  const before = docs.length;
  await stageWafeqSourceJourney(f.owner.id, f.org, f.connection, "pc_expenses", ids[1]!);
  await runSimulationWafeqWorker(f.owner.id, f.org, f.connection, 100);
  check(
    "supplier and bill replay creates no new provider document",
    (
      await must(
        admin.from("wf_alt_documents").select("document_id").eq("connection_id", f.connection),
      )
    ).length === before,
  );
  writeFileSync(
    dir + "/suppliers.json",
    JSON.stringify({ checks, passed: checks.length, org: f.org }, null, 2),
  );
  console.log("SUPPLIERS " + checks.length + "/" + checks.length);
} finally {
  if (f) await cleanup(f);
}
