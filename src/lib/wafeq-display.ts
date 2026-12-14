export type WafeqRow = Record<string, unknown>;
export type WafeqNames = { arabic: string; english: string; primary: string; secondary: string };

const clean = (value: unknown): string => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
const localized = (value: unknown): { ar: string; en: string; plain: string } => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ar: '', en: '', plain: clean(value) };
  const row = value as WafeqRow;
  return { ar: clean(row['ar'] ?? row['arabic']), en: clean(row['en'] ?? row['english']), plain: '' };
};

/** Wafeq uses both localized objects and flat name fields across resources. */
export function wafeqNames(row: WafeqRow): WafeqNames {
  const nested = localized(row['name']);
  const fallback = [row['full_name'], row['display_name'], row['title'], row['legal_name'], row['number'], row['code'], row['reference']]
    .map(clean).find(Boolean) ?? '';
  const arabic = clean(row['name_ar'] ?? row['nameAr']) || nested.ar;
  const english = clean(row['name_en'] ?? row['nameEn']) || nested.en;
  const plain = nested.plain;
  const primary = arabic || english || plain || fallback;
  const secondary = arabic && english && arabic !== english ? english : '';
  return { arabic, english, primary, secondary };
}

/** Keep the provider payload intact while adding safe, derived labels for every resource. */
export function normalizeWafeqReference<T extends WafeqRow>(row: T): T & { name_ar: string; name_en: string; display_name: string } {
  const names = wafeqNames(row);
  return { ...row, name_ar: names.arabic || (!names.english ? names.primary : ''), name_en: names.english || (!names.arabic ? names.primary : ''), display_name: names.primary };
}
