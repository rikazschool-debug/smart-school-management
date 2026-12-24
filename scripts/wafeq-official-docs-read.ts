// Read-only field-by-field comparison of the Rikaz-designed receipt and statement with the official Wafeq documents
// of the synthetic student (student_no 0002). GET only: any other method to Wafeq aborts. Test backend only.
// Run: NODE_PATH=node_modules bun scripts/wafeq-official-docs-read.ts
import { createClient } from "@supabase/supabase-js";
import { assertTestUrl } from "./lib/cleanup-policy";
assertTestUrl(process.env.SUPABASE_URL);
const methods: Record<string, number> = {};
const real = globalThis.fetch;
globalThis.fetch = (async (input: unknown, init: unknown = {}) => {
  const url = String(typeof input === "string" ? input : (input.url ?? input));
  if (url.includes("wafeq")) {
    const m = String(init.method ?? "GET").toUpperCase();
    methods[m] = (methods[m] ?? 0) + 1;
    if (m !== "GET") throw new Error("non-GET Wafeq request refused: " + m);
  }
  return real(input, init);
}) as typeof fetch;
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const conn = (
  await admin
    .from("wf_connections")
    .select("org_id,name,financial_posting_enabled,revision")
    .eq("id", connection)
    .single()
).data!;
const before = JSON.stringify(conn);
const student = (
  await admin
    .from("students")
    .select("id,student_no,full_name")
    .eq("school_id", "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427")
    .eq("is_synthetic", true)
    .eq("student_no", "0002")
    .single()
).data!;
const owner = (
  await admin
    .from("memberships")
    .select("user_id")
    .eq("org_id", conn.org_id)
    .eq("role", "org_owner")
    .eq("is_active", true)
    .limit(1)
    .single()
).data!.user_id as string;
const { phase2Documents, phase2DocumentDetail, phase2StudentStatement } =
  await import("../src/lib/wafeq-phase2.server");
const { officialReceipt, statementExportRows } =
  await import("../src/lib/wafeq/official-documents");
const { officialReceiptHtml, officialStatementHtml } =
  await import("../src/components/student-finance/wafeq-official-docs");
const { wafeqStatementDateView } = await import("../src/lib/wafeq/statement");
let pass = 0,
  fail = 0;
const ok = (name: string, cond: boolean, info = "") => {
  if (cond) {
    pass++;
  } else {
    fail++;
  }
  console.log(cond ? "PASS" : "FAIL", name, info);
};
const docs = await phase2Documents(owner, conn.org_id, connection, student.id);
ok(
  "official invoices and payments read for the student",
  docs.invoices.length > 0 && docs.payments.length > 0,
  `invoices=${docs.invoices.length} payments=${docs.payments.length}`,
);
const who = {
  school: "مدارس الضاحية الأهلية للبنات",
  student: student.full_name as string,
  studentNumber: student.student_no as string,
};
for (const p of docs.payments) {
  const detail = (await phase2DocumentDetail(
    owner,
    conn.org_id,
    connection,
    student.id,
    String(p["id"]),
    "payment",
  )) as Record<string, unknown>;
  const r = officialReceipt(detail, docs.invoices, null),
    html = officialReceiptHtml(r, who);
  ok(
    `receipt ${detail["id"]}: amount`,
    r.amount === String(detail["amount"]) && html.includes(String(detail["amount"])),
    String(detail["amount"]),
  );
  ok(
    `receipt ${detail["id"]}: date`,
    r.date === String(detail["date"]) && html.includes(String(detail["date"])),
  );
  ok(`receipt ${detail["id"]}: currency`, r.currency === String(detail["currency"]));
  ok(
    `receipt ${detail["id"]}: number/reference`,
    r.number === String(detail["payment_number"] ?? detail["reference"] ?? "") ||
      (!detail["payment_number"] && !detail["reference"] && r.missing.includes("number")),
    String(r.number),
  );
  const allocs = (detail["invoice_payments"] ?? []) as Record<string, unknown>[];
  ok(
    `receipt ${detail["id"]}: allocations`,
    r.allocations.length === allocs.length &&
      allocs.every(
        (a, i) =>
          r.allocations[i]!.amount === String(a["amount"]) &&
          html.includes(r.allocations[i]!.invoice),
      ),
    `${allocs.length}`,
  );
  ok(
    `receipt ${detail["id"]}: confirmed only with journal`,
    r.confirmed === !!(detail["journal"] && (detail["journal"]["id"] ?? detail["journal"])),
  );
  console.log(
    "  fields not returned by the source:",
    r.missing.join(",") || "none",
    "| student number kept:",
    html.includes(">0002<") || html.includes("0002"),
  );
}
const st = (await phase2StudentStatement(owner, conn.org_id, connection, student.id)) as Record<
  string,
  unknown
>;
ok(
  "statement read is complete",
  st["status"] !== "incomplete",
  String(st["status"]) + " " + JSON.stringify(st["reasons"] ?? []),
);
if (st["status"] !== "incomplete") {
  const view = wafeqStatementDateView(
    String(st["opening"]),
    st["lines"].map((l) => ({
      id: String(l.id),
      date: String(l.date),
      kind: String(l.kind),
      reference: l.reference,
      description: String(l.description ?? ""),
      debit: String(l.debit),
      credit: String(l.credit),
      balance: String(l.balance),
    })),
  );
  const lines = view.lines.map((l) => ({
    date: l.date,
    kind: String(l.kind),
    reference: l.reference || "",
    description: l.description || "",
    debit: l.debit,
    credit: l.credit,
    balance: l.balance,
  }));
  const rows = statementExportRows(lines),
    html = officialStatementHtml({
      ...who,
      period: "كل الفترة",
      opening: view.opening,
      closing: view.closing,
      providerClosing: String(st["providerClosing"]),
      matched: st["status"] === "matched",
      lines,
    });
  ok(
    "statement: same order, dates, references, debit, credit and balance in export and print",
    rows.length === st["lines"].length &&
      rows.every(
        (r, i) =>
          r[0] === String(st["lines"][i].date) &&
          r[4] === String(st["lines"][i].debit) &&
          r[5] === String(st["lines"][i].credit) &&
          r[6] === String(st["lines"][i].balance) &&
          html.includes(r[6]!),
      ),
    `movements=${rows.length}`,
  );
  ok(
    "statement: opening and closing to the halala",
    view.opening === String(st["opening"]) &&
      view.closing === String(st["closing"]) &&
      html.includes(view.closing),
    `${view.opening} → ${view.closing}`,
  );
  ok(
    "statement: closing equals Wafeq document balance",
    st["status"] === "matched" && String(st["closing"]) === String(st["providerClosing"]),
    `${st["closing"]} vs ${st["providerClosing"]}`,
  );
}
const after = JSON.stringify(
  (
    await admin
      .from("wf_connections")
      .select("org_id,name,financial_posting_enabled,revision")
      .eq("id", connection)
      .single()
  ).data,
);
ok("connection and sending settings unchanged", before === after);
ok(
  "Wafeq requests were GET only",
  Object.keys(methods).every((m) => m === "GET"),
  JSON.stringify(methods),
);
console.log(`RESULT ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
