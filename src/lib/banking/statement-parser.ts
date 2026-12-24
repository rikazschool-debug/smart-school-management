import { hasC0Control } from "@/lib/text-controls";
import * as XLSX from "xlsx";

export const STATEMENT_LIMITS = {
  bytes: 5 * 1024 * 1024,
  rows: 5000,
  columns: 60,
} as const;
export const STATEMENT_FIELDS = [
  "bank_txn_id",
  "bank_ref",
  "occurred_at",
  "booking_date",
  "value_date",
  "amount",
  "credit",
  "debit",
  "direction",
  "currency",
  "payer_name",
  "payer_iban",
  "payer_account",
  "description",
  "balance_after",
  "beneficiary_account",
  "reversal_ref",
] as const;
export type StatementField = (typeof STATEMENT_FIELDS)[number];
export type Direction = "in" | "out" | "reversal" | "return";
export interface InspectOptions {
  encoding?: string;
  delimiter?: "," | ";" | "\t";
  header_row?: number;
}
export interface ParseConfig extends InspectOptions {
  sheet?: string;
  data_start_row?: number;
  /** Column indexes are zero-based; physical row numbers are one-based. */
  mapping: Partial<Record<StatementField, number>>;
  date_format?: "DMY" | "MDY" | "YMD";
  decimal_separator?: "." | ",";
  default_currency?: string;
}
export interface SheetInfo {
  name: string;
  row_count: number;
  column_count: number;
  headers: string[];
}
export interface Inspection {
  sheets: SheetInfo[];
  size: number;
  hash_ready_bytes: Uint8Array;
}
export type NormalizedRow = Partial<Record<StatementField, string>> & {
  amount: string;
  direction: Direction;
};
export interface RowError {
  code: string;
  message: string;
  field?: StatementField;
}
export interface StatementRow {
  row_no: number;
  raw: string[];
  normalized: NormalizedRow | null;
  errors: RowError[];
}
export interface ParseResult {
  rows: StatementRow[];
  rejected: StatementRow[];
  sheet: SheetInfo;
  size: number;
}
export class StatementError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "StatementError";
  }
}
const fail = (code: string, message: string): never => {
  throw new StatementError(code, message);
};
const digits = (s: string) =>
  s.replace(/[٠-٩۰-۹]/g, (c) =>
    String("٠١٢٣٤٥٦٧٨٩".includes(c) ? "٠١٢٣٤٥٦٧٨٩".indexOf(c) : "۰۱۲۳۴۵۶۷۸۹".indexOf(c)),
  );
const scientific = (s: string) => /^[+-]?\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(digits(s.trim()));
const dangerous = (s: string) =>
  /^[=+@]/.test(s.trimStart()) ||
  /^-(?![\d٠-٩۰-۹])/.test(s.trimStart()) ||
  /^(?:https?:|ftp:|file:|javascript:|data:|mailto:|www\.|\\\\)/i.test(s.trimStart()) ||
  hasC0Control(s, true);
type Grid = { name: string; cells: string[][]; unsafe: Set<string> };
function bounds(rows: number, columns: number): void {
  if (rows > STATEMENT_LIMITS.rows)
    fail("rows", "يتجاوز الكشف الحد الأقصى 5000 صف شاملاً العناوين");
  if (columns > STATEMENT_LIMITS.columns) fail("columns", "يتجاوز الكشف الحد الأقصى 60 عموداً");
}
function csv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  const pushCell = () => {
    row.push(cell);
    cell = "";
    closed = false;
    bounds(rows.length + 1, row.length);
  };
  const pushRow = () => {
    pushCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        closed = true;
      } else cell += c;
    } else if (c === delimiter) pushCell();
    else if (c === "\r" || c === "\n") {
      pushRow();
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else if (c === '"' && cell === "" && !closed) quoted = true;
    else {
      if (closed || c === '"') fail("csv", "بنية CSV غير صالحة");
      cell += c;
    }
  }
  if (quoted) fail("csv", "علامات اقتباس CSV غير مكتملة");
  if (cell || row.length || closed) pushRow();
  return rows;
}
// Check ZIP central-directory sizes before decompression (including unused entries).
function zipGuard(bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (
      view.getUint32(i, true) === 0x06054b50 &&
      i + 22 + view.getUint16(i + 20, true) === bytes.length
    ) {
      end = i;
      break;
    }
  }
  if (end < 0) fail("xlsx", "أرشيف XLSX تالف");
  const count = view.getUint16(end + 10, true);
  let pos = view.getUint32(end + 16, true),
    total = 0;
  if (!count || count > 2048 || view.getUint16(end + 4, true) || view.getUint16(end + 6, true))
    fail("xlsx", "أرشيف XLSX غير مدعوم");
  const names = new Set<string>();
  for (let n = 0; n < count; n++) {
    if (pos + 46 > end || view.getUint32(pos, true) !== 0x02014b50) fail("xlsx", "فهرس XLSX تالف");
    total += view.getUint32(pos + 24, true);
    if (total > 32 * 1024 * 1024 || view.getUint16(pos + 8, true) & 1)
      fail("xlsx", "حجم XLSX المفكوك كبير أو الملف مشفر");
    const length = view.getUint16(pos + 28, true),
      next = pos + 46 + length + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
    if (next > end) fail("xlsx", "فهرس XLSX تالف");
    const name = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + length));
    if (names.has(name) || /vbaProject|\.bin$|(?:^|\/)\.\.(?:\/|$)/i.test(name))
      fail("xlsx", "محتوى XLSX غير مسموح");
    names.add(name);
    pos = next;
  }
  if (pos !== end || !names.has("[Content_Types].xml") || !names.has("xl/workbook.xml"))
    fail("xlsx", "الملف ليس مصنف XLSX");
}
function load(
  input: Uint8Array | ArrayBuffer,
  fileName: string,
  options: InspectOptions,
): { grids: Grid[]; bytes: Uint8Array } {
  const bytes = new Uint8Array(input instanceof Uint8Array ? input : new Uint8Array(input));
  if (!bytes.length) fail("empty", "الملف فارغ");
  if (bytes.length > STATEMENT_LIMITS.bytes) fail("size", "يتجاوز الملف 5 ميغابايت");
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext !== "csv" && ext !== "xlsx") fail("type", "يسمح بملفات XLSX وCSV فقط");
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  if (ext === "csv") {
    if (zip) fail("type", "محتوى الملف لا يطابق CSV");
    let text: string;
    try {
      const encoding =
        bytes[0] === 0xff && bytes[1] === 0xfe
          ? "utf-16le"
          : bytes[0] === 0xfe && bytes[1] === 0xff
            ? "utf-16be"
            : (options.encoding ?? "utf-8");
      text = new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
    } catch {
      return fail("encoding", "تعذر فك ترميز الملف؛ اختر الترميز الصحيح");
    }
    if (hasC0Control(text, true) || /^\s*</.test(text) || /^%PDF-/.test(text))
      fail("type", "محتوى الملف ليس CSV نصياً");
    return {
      bytes,
      grids: [
        {
          name: "CSV",
          cells: csv(text, options.delimiter ?? ","),
          unsafe: new Set(),
        },
      ],
    };
  }
  if (!zip) fail("magic", "توقيع XLSX ZIP غير صحيح");
  zipGuard(bytes);
  try {
    const book = XLSX.read(bytes, {
      type: "array",
      raw: false,
      cellFormula: true,
      cellText: true,
      cellDates: false,
      sheetRows: 5001,
    });
    if (book.Workbook?.Sheets?.some((s) => s.Hidden === 2))
      fail("xlsx", "أوراق مخفية جداً غير مدعومة");
    const grids = book.SheetNames.map((name) => {
      const sheet = book.Sheets[name];
      if (!sheet) return fail("xlsx", "ورقة مفقودة");
      const ref = sheet["!fullref"] ?? sheet["!ref"];
      const range = ref ? XLSX.utils.decode_range(ref) : { s: { r: 0, c: 0 }, e: { r: -1, c: -1 } };
      bounds(range.e.r + 1, range.e.c + 1);
      const unsafe = new Set<string>();
      const cells = Array.from({ length: range.e.r + 1 }, (_, r) =>
        Array.from({ length: range.e.c + 1 }, (_, c) => {
          const cell: XLSX.CellObject | undefined = sheet[XLSX.utils.encode_cell({ r, c })];
          if (!cell) return "";
          if (
            cell.f ||
            cell.F ||
            cell.l ||
            cell.t === "e" ||
            (cell.t === "n" &&
              (/e[+]?(?:1[5-9]|[2-9]\d)/i.test(String(cell.v)) ||
                String(cell.v).replace(/^-/, "").split(".")[0]!.length > 15))
          )
            unsafe.add(`${r}:${c}`);
          return XLSX.utils.format_cell(cell);
        }),
      );
      return { name, cells, unsafe };
    });
    if (!grids.length) fail("xlsx", "لا توجد أوراق");
    return { grids, bytes };
  } catch (e) {
    if (e instanceof StatementError) throw e;
    return fail("xlsx", "تعذر قراءة ملف XLSX التالف");
  }
}
function rowIndex(value: number | undefined, fallback: number): number {
  const n = value ?? fallback;
  if (!Number.isInteger(n) || n < 1 || n > 5000) fail("config", "رقم الصف غير صالح");
  return n;
}
function info(grid: Grid, header: number): SheetInfo {
  return {
    name: grid.name,
    row_count: grid.cells.length,
    column_count: Math.max(0, ...grid.cells.map((r) => r.length)),
    headers: [...(grid.cells[header - 1] ?? [])],
  };
}
export function inspectStatement(
  bytes: Uint8Array | ArrayBuffer,
  fileName: string,
  options: InspectOptions = {},
): Inspection {
  const loaded = load(bytes, fileName, options),
    header = rowIndex(options.header_row, 1);
  return {
    sheets: loaded.grids.map((g) => info(g, header)),
    size: loaded.bytes.length,
    hash_ready_bytes: loaded.bytes,
  };
}
function decimal(input: string, separator?: "." | ","): string {
  let s = digits(input).trim().replace(/−/g, "-").replace(/٫/g, ".").replace(/٬/g, ",");
  let sign = "";
  if (/^\(.*\)$/.test(s)) {
    sign = "-";
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    if (sign) throw Error("إشارة مبلغ غير صالحة");
    sign = "-";
    s = s.slice(1);
  }
  const dec = separator ?? ".";
  const group = dec === "." ? "," : ".";
  const parts = s.split(dec);
  if (parts.length > 2) throw Error("تنسيق المبلغ غير صالح");
  const integer = parts[0] ?? "",
    fraction = parts[1];
  if (
    !new RegExp(`^(?:\\d+|\\d{1,3}(?:\\${group}\\d{3})+|\\d{1,3}(?: \\d{3})+)$`).test(integer) ||
    (fraction !== undefined && !/^\d{1,2}$/.test(fraction))
  )
    throw Error("المبلغ غير صالح؛ حدد الفاصل العشري الصحيح (منزلتان كحد أقصى)");
  const whole = integer
    .split(group)
    .join("")
    .replace(/ /g, "")
    .replace(/^0+(?=\d)/, "");
  const value = `${whole}.${(fraction ?? "").padEnd(2, "0")}`;
  return value === "0.00" ? value : sign + value;
}
function dateValue(input: string, format?: ParseConfig["date_format"]): string {
  const s = digits(input).trim();
  let y: string, m: string, d: string;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) [y, m, d] = s.split("-") as [string, string, string];
  else {
    const p = s.split(/[/.-]/);
    if (p.length !== 3 || !p.every((v) => /^\d+$/.test(v)))
      throw Error("تاريخ غير صالح؛ استخدم تاريخاً دون وقت");
    if (format === "YMD" || (!format && p[0]?.length === 4))
      [y, m, d] = p as [string, string, string];
    else if (format === "DMY") [d, m, y] = p as [string, string, string];
    else if (format === "MDY") [m, d, y] = p as [string, string, string];
    else if (Number(p[0]) > 12) [d, m, y] = p as [string, string, string];
    else if (Number(p[1]) > 12) [m, d, y] = p as [string, string, string];
    else throw Error("تاريخ ملتبس؛ اختر DMY أو MDY أو YMD");
  }
  const year = Number(y),
    month = Number(m),
    day = Number(d);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  if (y.length !== 4 || year < 1900 || month < 1 || month > 12 || day < 1 || day > days)
    throw Error("تاريخ غير صالح");
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}
function direction(value: string): Direction {
  const s = value.trim().toLowerCase().replace(/أ|إ|آ/g, "ا");
  if (/^(in|credit|cr|incoming|ايداع|دائن|وارد)$/.test(s)) return "in";
  if (/^(out|debit|dr|outgoing|سحب|مدين|صادر)$/.test(s)) return "out";
  if (/^(reversal|reversed|عكس|عكس قيد)$/.test(s)) return "reversal";
  if (/^(return|returned|refund|مرتجع|استرجاع|اعادة)$/.test(s)) return "return";
  throw Error("نوع الحركة غير معروف");
}
const summary =
  /(?:^|\s)(?:grand total|total|totals|opening balance|closing balance|balance brought forward|balance carried forward|الإجمالي|الاجمالي|إجمالي|اجمالي|المجموع|الرصيد الافتتاحي|رصيد افتتاحي|الرصيد الختامي|رصيد ختامي)(?:\s|:|$)/i;
export function parseStatement(
  bytes: Uint8Array | ArrayBuffer,
  fileName: string,
  config: ParseConfig,
): ParseResult {
  const header = rowIndex(config.header_row, 1),
    start = rowIndex(config.data_start_row, header + 1);
  if (start <= header) fail("config", "يجب أن تبدأ البيانات بعد العناوين");
  const loaded = load(bytes, fileName, config),
    grid =
      config.sheet === undefined
        ? loaded.grids[0]
        : loaded.grids.find((g) => g.name === config.sheet);
  if (!grid) return fail("sheet", "الورقة المطلوبة غير موجودة");
  const sheet = info(grid, header),
    entries = Object.entries(config.mapping) as [StatementField, number][];
  const used = new Set<number>();
  for (const [field, col] of entries) {
    if (
      !STATEMENT_FIELDS.includes(field) ||
      !Number.isInteger(col) ||
      col < 0 ||
      col >= sheet.column_count ||
      used.has(col)
    )
      fail("mapping", "ربط الأعمدة غير صالح أو مكرر");
    used.add(col);
  }
  const has = (f: StatementField) => config.mapping[f] !== undefined;
  if (has("amount") ? has("credit") || has("debit") : !has("credit") && !has("debit"))
    fail("mapping", "اختر عمود مبلغ واحد أو أعمدة دائن/مدين");
  const rows: StatementRow[] = [],
    rejected: StatementRow[] = [];
  for (let i = start - 1; i < grid.cells.length; i++) {
    const raw = [...(grid.cells[i] ?? [])];
    if (raw.every((v) => !v.trim())) continue;
    const errors: RowError[] = [],
      values: Partial<Record<StatementField, string>> = {};
    const error = (code: string, message: string, field?: StatementField) =>
      errors.push(field === undefined ? { code, message } : { code, message, field });
    if (raw.some((v) => summary.test(v)))
      error("summary", "صف إجماليات أو رصيد افتتاحي/ختامي وليس حركة");
    raw.forEach((v, c) => {
      if (grid.unsafe.has(`${i}:${c}`) || dangerous(v))
        error("unsafe", "قيمة خطيرة: صيغة أو رابط أو محرف تحكم");
    });
    for (const [field, col] of entries) {
      const value = raw[col]?.trim() ?? "";
      if (!value) continue;
      if (scientific(value)) {
        error("scientific", "الصيغة العلمية غير مقبولة؛ صدّر القيمة كنص كامل", field);
        continue;
      }
      try {
        values[field] = ["amount", "credit", "debit", "balance_after"].includes(field)
          ? decimal(value, config.decimal_separator)
          : ["occurred_at", "booking_date", "value_date"].includes(field)
            ? dateValue(value, config.date_format)
            : field === "direction"
              ? direction(value)
              : value;
      } catch (e) {
        error("value", e instanceof Error ? e.message : "قيمة غير صالحة", field);
      }
    }
    let amount = values.amount,
      inferred: Direction | undefined;
    if (!has("amount")) {
      const credit = values.credit,
        debit = values.debit;
      const c = credit !== undefined && credit !== "0.00",
        d = debit !== undefined && debit !== "0.00";
      if (c === d || credit?.startsWith("-") || debit?.startsWith("-"))
        error("amount", "يجب وجود مبلغ موجب في دائن أو مدين فقط");
      else {
        amount = c ? credit : debit;
        inferred = c ? "in" : "out";
      }
    } else if (amount) inferred = amount.startsWith("-") ? "out" : "in";
    if (!amount || amount === "0.00") error("amount", "المبلغ مطلوب ويجب ألا يساوي صفراً");
    const dir = values.direction as Direction | undefined;
    if (
      (dir === "in" || dir === "out") &&
      inferred &&
      dir !== inferred &&
      (!has("amount") || amount?.startsWith("-"))
    )
      error("direction", "الاتجاه يتعارض مع إشارة المبلغ أو عمود دائن/مدين");
    const currency = values.currency ?? config.default_currency;
    if (currency && !/^[A-Za-z]{3}$/.test(currency))
      error("currency", "رمز العملة يجب أن يتكون من ثلاثة أحرف إنجليزية");
    const normalized: NormalizedRow = {
      ...values,
      amount: (amount ?? "").replace(/^-/, ""),
      direction: dir ?? inferred ?? "in",
    };
    if (currency) normalized.currency = currency.toUpperCase();
    const row: StatementRow = {
      row_no: i + 1,
      raw,
      normalized: errors.length ? null : normalized,
      errors,
    };
    rows.push(row);
    if (errors.length) rejected.push(row);
  }
  return { rows, rejected, sheet, size: loaded.bytes.length };
}
export const STATEMENT_MAPPING_LABELS: Record<StatementField, string> = {
  bank_txn_id: "معرف الحركة",
  bank_ref: "المرجع البنكي",
  occurred_at: "تاريخ الحركة",
  booking_date: "تاريخ القيد",
  value_date: "تاريخ القيمة",
  amount: "المبلغ",
  credit: "دائن",
  debit: "مدين",
  direction: "نوع الحركة",
  currency: "العملة",
  payer_name: "اسم الدافع",
  payer_iban: "آيبان الدافع",
  payer_account: "حساب الدافع",
  description: "الوصف",
  balance_after: "الرصيد بعد الحركة",
  beneficiary_account: "حساب المستفيد",
  reversal_ref: "مرجع الحركة الأصلية",
};
export const STATEMENT_CSV_TEMPLATE =
  "\uFEFF" + STATEMENT_FIELDS.filter((f) => f !== "credit" && f !== "debit").join(",") + "\r\n";
