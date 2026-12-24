// Supplier Excel import: find the header row, map columns, keep every value as text (leading zeros stay).
export type SupplierRow = {
  code?: string;
  name: string;
  vat_no?: string;
  activity?: string;
  phone1?: string;
  phone2?: string;
  phone3?: string;
  notes?: string;
};

export const SUPPLIER_HEADERS = [
  "رقم المورد",
  "اسم المورد",
  "الرقم الضريبي",
  "النشاط",
  "رقم التواصل ١",
  "رقم التواصل ٢",
  "رقم التواصل ٣",
  "الملاحظات",
] as const;
const KEYS: (keyof SupplierRow)[] = [
  "code",
  "name",
  "vat_no",
  "activity",
  "phone1",
  "phone2",
  "phone3",
  "notes",
];
const norm = (s: unknown) =>
  String(s ?? "")
    .replace(/[\u200e\u200f]/g, "")
    .replace(/[1١]/g, "١")
    .replace(/[2٢]/g, "٢")
    .replace(/[3٣]/g, "٣")
    .replace(/\s+/g, " ")
    .trim();
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));

/** A Saudi mobile typed as a number in Excel loses its zero (551234567); put it back. */
export function fixPhone(v: string): string {
  const t = digits(v).trim();
  return /^5\d{8}$/.test(t) ? "0" + t : t;
}

/** rows = sheet as array of arrays (strings). Returns parsed suppliers, or an error when the header row is missing. */
export function parseSupplierSheet(rows: unknown[][]): {
  rows: SupplierRow[];
  error?: string;
} {
  const hi = rows.findIndex((r) => r.some((c) => norm(c) === "اسم المورد"));
  if (hi < 0) return { rows: [], error: "لم يُعثر على عمود «اسم المورد» في الملف" };
  const head = rows[hi]!.map(norm);
  const idx = SUPPLIER_HEADERS.map((h) => head.indexOf(norm(h)));
  const out: SupplierRow[] = [];
  for (const r of rows.slice(hi + 1)) {
    const o: Record<string, string> = {};
    KEYS.forEach((k, i) => {
      const j = idx[i]!;
      if (j >= 0) {
        const v = digits(String(r[j] ?? "")).trim();
        if (v) o[k] = k.startsWith("phone") ? fixPhone(v) : v;
      }
    });
    if (!Object.keys(o).length) continue;
    out.push({ ...o, name: o["name"] ?? "" } as SupplierRow);
  }
  return { rows: out };
}
