import { hasSpreadsheetFormulaPrefix } from "@/lib/text-controls";
export const TABS = [
  "overview",
  "transactions",
  "import",
  "imports",
  "claims",
  "matching",
  "payers",
  "settings",
  "financial",
  "settlement",
  "operations",
] as const;
export type Tab = (typeof TABS)[number];
export const SORTS = [
  "received_at",
  "occurred_at",
  "amount",
  "bank",
  "status",
  "bank_ref",
] as const;
export const CLASSIFICATIONS = {
  new: "حركة جديدة صالحة",
  duplicate: "مكررة مؤكدة",
  possible: "تكرار محتمل",
  review: "تحتاج مراجعة",
  invalid: "سجل غير صالح",
} as const;
export type Classification = keyof typeof CLASSIFICATIONS;
export const classificationLabel = (value: string) =>
  CLASSIFICATIONS[value as Classification] ?? "تصنيف غير معروف";
export interface Filters {
  bank?: string;
  account?: string;
  from?: string;
  to?: string;
  direction?: string;
  source?: string;
  status?: string;
  match_status?: string;
  q?: string;
  page?: number;
  page_size?: number;
  sort?: string;
  order?: string;
}
const integer = (v: unknown, fallback: number, max: number) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(max, Math.max(1, Math.floor(v)))
    : fallback;
export function serializeFilters(input: Filters): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const key of ["bank", "account", "source", "status", "match_status", "q"] as const)
    if (typeof input[key] === "string" && input[key]!.trim()) out[key] = input[key]!.trim();
  for (const key of ["from", "to"] as const)
    if (input[key] && /^\d{4}-\d{2}-\d{2}$/.test(input[key]!)) out[key] = input[key]!;
  if (out["from"] && out["to"] && out["from"] > out["to"])
    throw new Error("تاريخ البداية يجب ألا يتجاوز تاريخ النهاية");
  if (["in", "out", "reversal", "return"].includes(input.direction ?? ""))
    out["direction"] = input.direction!;
  return {
    ...out,
    page: integer(input.page, 1, Number.MAX_SAFE_INTEGER),
    page_size: integer(input.page_size, 25, 100),
    sort: SORTS.includes(input.sort as (typeof SORTS)[number]) ? input.sort! : "received_at",
    order: input.order === "asc" ? "asc" : "desc",
  };
}
export function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (hasSpreadsheetFormulaPrefix(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export const toCsv = (rows: readonly (readonly unknown[])[]) =>
  "\ufeff" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
export interface Account {
  id: string;
  bank_id: string;
  bank: string;
  bank_name: string;
  logo_path: string | null;
  beneficiary: string;
  account_name: string | null;
  iban: string;
  currency: string;
  active: boolean;
}
export interface Transaction {
  id: string;
  account_id: string;
  bank: string;
  bank_name: string;
  logo_path: string | null;
  account: string;
  bank_txn_id: string | null;
  bank_ref: string | null;
  direction: "in" | "out" | "reversal" | "return";
  amount: string;
  currency: string;
  occurred_at: string | null;
  booking_date: string | null;
  value_date: string | null;
  payer_name: string | null;
  payer_account: string | null;
  description: string | null;
  source: string;
  status: string;
  match_status: string;
  needs_review: boolean;
  received_at: string;
  reversal_of: string | null;
}
export interface Page<T> {
  rows: T[];
  total: number;
  page: number;
  page_size: number;
}
export interface ImportBatch {
  id: string;
  bank_id: string;
  bank: string;
  account_id: string;
  account: string;
  file_name: string;
  source: string;
  user: string | null;
  at: string;
  rows_total: number;
  rows_new: number;
  rows_duplicate: number;
  rows_rejected: number;
  rows_review: number;
  sources_linked: number;
  status: string;
  error_summary: { row_no?: number; reason?: string }[];
  template: string | null;
  template_version: number | null;
  completed_at: string | null;
}
export interface Overview {
  incoming: string;
  outgoing: string;
  reversed_returned: string;
  transactions: number;
  unmatched: number;
  review: number;
  imports: number;
  last_import: string | null;
  accounts: number;
}
export interface TransactionDetail {
  transaction: Transaction & {
    extra_refs: unknown;
    raw: unknown;
    beneficiary: string;
    school: string;
  };
  sources: Record<string, unknown>[];
  events: Record<string, unknown>[];
  original: Record<string, unknown> | null;
}
export const TRANSACTION_COLUMNS: readonly [keyof Transaction, string][] = [
  ["bank_name", "البنك"],
  ["account", "الحساب المستفيد"],
  ["occurred_at", "تاريخ الحركة"],
  ["booking_date", "تاريخ القيد"],
  ["bank_ref", "المرجع البنكي"],
  ["payer_name", "اسم المحول"],
  ["amount", "المبلغ"],
  ["currency", "العملة"],
  ["direction", "النوع"],
  ["source", "المصدر"],
  ["status", "الحالة البنكية"],
  ["match_status", "المطابقة"],
  ["received_at", "تاريخ الاستلام"],
];
export const DIRECTION_LABELS: Record<string, string> = {
  in: "وارد",
  out: "صادر",
  reversal: "معكوس",
  return: "مرتجع",
};
export const STATUS_LABELS: Record<string, string> = {
  received: "مستلمة",
  verifying: "قيد التحقق",
  confirmed: "مؤكدة",
  reversed: "معكوسة",
  returned: "مرتجعة",
  unmatched: "غير مطابقة",
  possible: "محتملة",
  pending_approval: "بانتظار الاعتماد",
  approved: "معتمدة",
  rejected: "مرفوضة",
  processing: "قيد المعالجة",
  completed: "مكتملة",
  failed: "فاشلة",
  dry_run: "محاكاة دون حفظ",
};
export function minorUnits(value: string): bigint {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) throw new Error("مبلغ غير صالح");
  const negative = value.startsWith("-"),
    [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  return (BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))) * (negative ? -1n : 1n);
}
export function decimal(value: bigint): string {
  const n = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${n / 100n}.${String(n % 100n).padStart(2, "0")}`;
}
export function totals(rows: readonly Pick<Transaction, "currency" | "direction" | "amount">[]) {
  const result: Record<
    string,
    {
      incoming: bigint;
      outgoing: bigint;
      reversed_returned: bigint;
      count: number;
    }
  > = {};
  for (const row of rows) {
    const sum = (result[row.currency] ??= {
      incoming: 0n,
      outgoing: 0n,
      reversed_returned: 0n,
      count: 0,
    });
    sum.count++;
    sum[
      row.direction === "in"
        ? "incoming"
        : row.direction === "out"
          ? "outgoing"
          : "reversed_returned"
    ] += minorUnits(row.amount);
  }
  return Object.fromEntries(
    Object.entries(result).map(([currency, x]) => [
      currency,
      {
        incoming: decimal(x.incoming),
        outgoing: decimal(x.outgoing),
        reversed_returned: decimal(x.reversed_returned),
        count: x.count,
      },
    ]),
  );
}
export async function collectPages<T extends { id: string }>(
  fetchPage: (f: Record<string, string | number>) => Promise<Page<T>>,
  filters: Filters,
): Promise<T[]> {
  const rows: T[] = [],
    ids = new Set<string>();
  let expected: number | undefined;
  for (let page = 1; ; page++) {
    const response = await fetchPage({
      ...serializeFilters(filters),
      page,
      page_size: 100,
    });
    if (!Number.isSafeInteger(response.total) || response.total < 0)
      throw new Error("إجمالي غير صالح");
    expected ??= response.total;
    if (expected !== response.total || response.rows.length > 100)
      throw new Error("تغيرت النتائج؛ أعد التصدير");
    for (const row of response.rows) {
      if (ids.has(row.id)) throw new Error("تغير ترتيب النتائج؛ أعد التصدير");
      ids.add(row.id);
      rows.push(row);
    }
    if (rows.length === expected) return rows;
    if (!response.rows.length || rows.length > expected)
      throw new Error("تعذر التقاط جميع النتائج");
  }
}
