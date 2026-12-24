export type WafeqRow = Record<string, unknown>;
export type WafeqNames = {
  arabic: string;
  english: string;
  primary: string;
  secondary: string;
};

const clean = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
const localized = (value: unknown): { ar: string; en: string; plain: string } => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return { ar: "", en: "", plain: clean(value) };
  const row = value as WafeqRow;
  return {
    ar: clean(row["ar"] ?? row["arabic"]),
    en: clean(row["en"] ?? row["english"]),
    plain: "",
  };
};

/** Wafeq uses both localized objects and flat name fields across resources. */
export function wafeqNames(row: WafeqRow): WafeqNames {
  const nested = localized(row["name"]);
  const fallback =
    [
      row["full_name"],
      row["display_name"],
      row["title"],
      row["legal_name"],
      row["number"],
      row["code"],
      row["reference"],
    ]
      .map(clean)
      .find(Boolean) ?? "";
  const arabic = clean(row["name_ar"] ?? row["nameAr"]) || nested.ar;
  const english = clean(row["name_en"] ?? row["nameEn"]) || nested.en;
  const plain = nested.plain;
  const primary = arabic || english || plain || fallback;
  const secondary = arabic && english && arabic !== english ? english : "";
  return { arabic, english, primary, secondary };
}

const TAX_ARABIC: Record<string, string> = {
  "vat on sales": "ضريبة القيمة المضافة على المبيعات",
  "vat on purchases": "ضريبة القيمة المضافة على المشتريات",
  "vat at customs": "ضريبة القيمة المضافة المدفوعة للجمارك",
  "zero-rated purchases": "مشتريات خاضعة لضريبة بنسبة صفر",
  "zero-rated exports": "صادرات خاضعة لضريبة بنسبة صفر",
  "zero-rated domestic sales": "توريدات محلية خاضعة لضريبة بنسبة صفر",
  "exempt purchases": "مشتريات معفاة من الضريبة",
  exempt: "توريد معفى من ضريبة القيمة المضافة",
  "out of scope": "خارج نطاق الضريبة",
  "reverse charge": "الاحتساب العكسي للضريبة",
};
const arabicText = (value: string) => /[\u0600-\u06ff]/.test(value);
export function wafeqTaxRate(row: WafeqRow): string {
  const raw = Number(row["rate"] ?? row["percentage"]);
  if (!Number.isFinite(raw)) return "";
  const percent = raw >= 0 && raw <= 1 ? raw * 100 : raw;
  return `${percent.toLocaleString("ar-SA-u-nu-latn", { maximumFractionDigits: 2 })}%`;
}
export function wafeqTaxNames(row: WafeqRow): WafeqNames {
  const base = wafeqNames(row);
  const original =
    base.english || (base.arabic && !arabicText(base.primary) ? base.primary : "") || base.primary;
  const description = clean(row["description"]);
  const arabic =
    TAX_ARABIC[original.toLocaleLowerCase("en")] ||
    (arabicText(description) ? description : base.arabic);
  return {
    arabic,
    english: original,
    primary: arabic || original,
    secondary: arabic && original && arabic !== original ? original : "",
  };
}

/** Keep provider IDs and original payload intact while deriving safe bilingual labels. */
export function normalizeWafeqReference<T extends WafeqRow>(
  row: T,
): T & { name_ar: string; name_en: string; display_name: string } {
  const names =
    row["tax_type"] !== undefined && row["rate"] !== undefined
      ? wafeqTaxNames(row)
      : wafeqNames(row);
  return {
    ...row,
    name_ar: names.arabic || (!names.english ? names.primary : ""),
    name_en: names.english || (!names.arabic ? names.primary : ""),
    display_name: names.primary,
  };
}

/** Decode unstructured RPC JSON before reading nested metadata. */
export function wafeqRecord(value: unknown): WafeqRow {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as WafeqRow) : {};
}
export function wafeqText(value: unknown): string {
  return clean(value);
}
