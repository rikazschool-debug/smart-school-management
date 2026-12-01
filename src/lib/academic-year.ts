import { tl } from "@/i18n";

/** Keep selection tied to the displayed school list; preparing years need an explicit choice. */
export function selectedAcademicYearId(years: readonly { id?: unknown; is_current?: unknown }[], selected = ""): string {
  const year = years.find((item) => item.id === selected) ?? years.find((item) => item.is_current === true);
  return typeof year?.id === "string" ? year.id : "";
}

/** One display format for school years across Rikaz: «1448/1449 هـ» (Hijri) or «2026/2027 م» (Gregorian).
 *  Stored names stay untouched; this only formats what is shown or newly saved. */
export function formatAcademicYear(name: string | null | undefined): string {
  const raw = String(name ?? "").trim();
  const nums = raw.match(/\d{4}/g)?.map(Number) ?? [];
  const first = nums[0];
  if (first == null) return raw;
  const hijri = first < 1700;
  const second = nums[1] != null && nums[1] === first + 1 ? nums[1] : first + 1;
  return `${first}/${second} ${hijri ? "هـ" : "م"}`;
}

/** Current year first (default), then the following years in the same format. */
export function academicYearOptions(current: string | null | undefined, following = 2): string[] {
  const base = formatAcademicYear(current);
  const m = base.match(/^(\d{4})\/\d{4} (��ـ|م)$/);
  if (!m) return base ? [base] : [];
  const y = Number(m[1]);
  return Array.from({ length: following + 1 }, (_, i) => `${y + i}/${y + i + 1} ${m[2]}`);
}

/** Display-only: «1448/1449 هـ» shows as «1448/1449 AH» in English. Never save the result; saved names stay Arabic. */
export function displayAcademicYear(name: string | null | undefined): string {
  return formatAcademicYear(name).replace(/ (هـ|م)$/, (_, u: string) => " " + tl(u));
}
