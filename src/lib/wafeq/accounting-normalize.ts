import { ACCOUNTING_WRITABLE_KEYS } from "./writable-fields";

export type AccountingValue =
  | null
  | string
  | number
  | boolean
  | AccountingValue[]
  | {
      [key: string]: AccountingValue | undefined;
    };

const DECIMAL_KEYS = new Set([
  "amount",
  "amount_to_bcy",
  "amount_to_pcy",
  "balance",
  "discount",
  "discount_amount",
  "exchange_rate",
  "net",
  "paid",
  "quantity",
  "rate",
  "remaining_net",
  "remaining_tax",
  "remaining_total",
  "rounding_amount",
  "subtotal",
  "tax",
  "tax_amount",
  "tax_percent",
  "total",
  "unit_amount",
  "vat",
  "vat_amount",
]);

const REFERENCE_KEYS = new Set([
  "account",
  "bill",
  "branch",
  "contact",
  "cost_center",
  "credit_note",
  "debit_note",
  "invoice",
  "item",
  "original_bill",
  "original_invoice",
  "paid_through_account",
  "payment",
  "prepayment_invoice",
  "project",
  "purchase_order",
  "supplier",
  "tax_rate",
]);

const UNORDERED_KEYS = new Set([
  "allocations",
  "bill_payments",
  "credit_notes",
  "debit_notes",
  "invoice_payments",
  "line_items",
  "payments",
  "prepayments",
  "taxes",
]);

const READ_ONLY_KEYS = new Set([
  "created_ts",
  "modified_ts",
  "created_at",
  "updated_at",
  "url",
  "attachments",
  "ineligibility_reasons",
  "prepayments_editable",
]);

const DOCUMENT_KEYS: ReadonlySet<string> = new Set([
  ...ACCOUNTING_WRITABLE_KEYS,
  "id",
  "journal",
  "number",
  "original_bill",
  "original_invoice",
  "payment",
  "supplier",
  "remaining_net",
  "remaining_tax",
  "remaining_total",
  "net",
  "tax",
  "total",
  "subtotal",
]);

function digits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٫]/g, ".");
}

/** Return an exact, non-exponent decimal representation without changing the source value. */
export function normalizeDecimal(input: string | number): string {
  const raw = digits(String(input).trim());
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) {
    throw new Error("invalid_decimal");
  }
  const match = raw.match(/^([+-]?)(\d*(?:\.\d*)?)(?:[eE]([+-]?\d+))?$/);
  if (!match) throw new Error("invalid_decimal");
  const sign = match[1] === "-" ? "-" : "";
  const mantissa = match[2] ?? "";
  const exponent = Number(match[3] ?? 0);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 100)
    throw new Error("invalid_decimal");
  const [whole = "", fraction = ""] = mantissa.split(".");
  let all = `${whole}${fraction}`;
  if (!all) all = "0";
  let point = whole.length + exponent;
  if (point < 0) {
    all = `${"0".repeat(-point)}${all}`;
    point = 0;
  } else if (point > all.length) {
    all = `${all}${"0".repeat(point - all.length)}`;
    point = all.length;
  }
  const integer = (all.slice(0, point) || "0").replace(/^0+(?=\d)/, "");
  const fractional = all.slice(point).replace(/0+$/, "");
  const result = `${integer}${fractional ? `.${fractional}` : ""}`;
  return result === "0" ? "0" : `${sign}${result}`;
}

function reference(value: AccountingValue | undefined): AccountingValue | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, AccountingValue | undefined>;
    return record["id"] == null ? null : normalizeValue("id", record["id"]);
  }
  return value == null ? value : String(value);
}

export function normalizeValue(
  key: string,
  value: AccountingValue | undefined,
): AccountingValue | undefined {
  if (value === undefined) return undefined;
  if (
    DECIMAL_KEYS.has(key) &&
    value !== null &&
    (typeof value === "string" || typeof value === "number")
  ) {
    return normalizeDecimal(value);
  }
  if (REFERENCE_KEYS.has(key)) return reference(value);
  if (value === null || typeof value !== "object") {
    if (key === "currency" || key === "status" || key === "type" || key === "tax_amount_type") {
      return String(value).toUpperCase();
    }
    return value;
  }
  if (Array.isArray(value)) {
    const normalized = value
      .map((entry) => normalizeValue(key === "line_items" ? "line_item" : key, entry))
      .filter((entry): entry is AccountingValue => entry !== undefined);
    if (UNORDERED_KEYS.has(key)) {
      normalized.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    }
    return normalized;
  }
  const source = value as Record<string, AccountingValue | undefined>;
  const output: Record<string, AccountingValue> = {};
  for (const childKey of Object.keys(source).sort()) {
    if (READ_ONLY_KEYS.has(childKey)) continue;
    const child = normalizeValue(childKey, source[childKey]);
    if (child !== undefined) output[childKey] = child;
  }
  return output;
}

/**
 * Project the expected accounting payload onto fields it actually specifies. Read-only response
 * metadata never creates a false difference, while IDs, monetary values and accounting relations
 * remain part of the proof.
 */
export function normalizeAccountingDocument(input: Record<string, unknown>) {
  const output: Record<string, AccountingValue> = {};
  for (const key of Object.keys(input)) {
    if (!DOCUMENT_KEYS.has(key) || READ_ONLY_KEYS.has(key)) continue;
    const normalized = normalizeValue(key, input[key] as AccountingValue | undefined);
    if (normalized !== undefined) output[key] = normalized;
  }
  return output;
}

function difference(
  path: string,
  expected: AccountingValue | undefined,
  actual: AccountingValue | undefined,
): string | null {
  if (expected === undefined) return null;
  if (expected === null) return actual === null || actual === undefined ? null : path;
  if (actual === undefined || actual === null) return path;
  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(expected) || !Array.isArray(actual) || expected.length !== actual.length)
      return path;
    const used = new Set<number>();
    for (const entry of expected) {
      let found = false;
      for (let index = 0; index < actual.length; index += 1) {
        if (used.has(index)) continue;
        if (difference(path, entry, actual[index]) === null) {
          used.add(index);
          found = true;
          break;
        }
      }
      if (!found) return path;
    }
    return null;
  }
  if (typeof expected === "object" || typeof actual === "object") {
    if (
      typeof expected !== "object" ||
      typeof actual !== "object" ||
      Array.isArray(expected) ||
      Array.isArray(actual)
    )
      return path;
    const left = expected as Record<string, AccountingValue | undefined>;
    const right = actual as Record<string, AccountingValue | undefined>;
    for (const key of Object.keys(left)) {
      const found = difference(path ? `${path}.${key}` : key, left[key], right[key]);
      if (found) return found;
    }
    return null;
  }
  return expected === actual ? null : path;
}

export function accountingDifferences(
  expectedInput: Record<string, unknown>,
  actualInput: Record<string, unknown>,
): string[] {
  const expected = normalizeAccountingDocument(expectedInput);
  const actual = normalizeAccountingDocument(actualInput);
  const differences: string[] = [];
  for (const key of Object.keys(expected)) {
    const found = difference(key, expected[key], actual[key]);
    if (found) differences.push(found);
  }
  return differences;
}

export function sameAccountingDocument(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
): boolean {
  return accountingDifferences(expected, actual).length === 0;
}

/** Keep complete pagination bounded by pages and retained candidates, never by silent truncation. */
export async function collectAccountingPages<T>(options: {
  firstPage: () => Promise<{ results: T[]; next: string | null }>;
  nextPage: (url: string) => Promise<{ results: T[]; next: string | null }>;
  maxPages: number;
  maxRows: number;
}) {
  const rows: T[] = [];
  const visited = new Set<string>();
  let page = 0;
  let next: string | null = null;
  while (page < options.maxPages) {
    const result: { results: T[]; next: string | null } =
      next === null ? await options.firstPage() : await options.nextPage(next);
    page += 1;
    rows.push(...result.results);
    if (rows.length > options.maxRows) throw new Error("accounting_search_row_limit");
    if (!result.next) return { rows, pages: page, complete: true as const };
    if (visited.has(result.next)) throw new Error("accounting_search_page_cycle");
    visited.add(result.next);
    next = result.next;
  }
  throw new Error("accounting_search_page_limit");
}
