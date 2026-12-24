import type { SvRecord } from "./model";

// Records stay documents; their free-text scores never become authoritative measures.
export const ACHIEVEMENT_KEYS = [
  "achievement_plan",
  "achievement_diagnosis",
  "enrichment_tracking",
  "remedial_student_card",
  "achievement_change_card",
  "results_decision_log",
  "achievement_final_report",
  "trip_report",
] as const;

export type AchievementFilter = {
  school: string;
  key: string;
  status: string;
  query: string;
};
export function achievementRecords(records: SvRecord[], filter: AchievementFilter): SvRecord[] {
  const keys: readonly string[] = ACHIEVEMENT_KEYS;
  return records.filter(
    (r) =>
      keys.includes(r.form_key) &&
      (!filter.school || r.school_id === filter.school) &&
      (!filter.key || r.form_key === filter.key) &&
      (!filter.status || r.status === filter.status) &&
      (!filter.query.trim() ||
        `${r.title} ${r.school} ${r.teacher ?? ""} ${r.author}`.includes(filter.query.trim())),
  );
}

/** Deliberately excludes comments, record data, links and confidential fields. */
export function achievementRows(
  records: SvRecord[],
  status: (s: SvRecord["status"]) => string,
  date: (iso: string) => string,
): string[][] {
  return records.map((r) => [
    r.title,
    r.school,
    r.teacher ?? "—",
    status(r.status),
    String(r.form_version),
    r.author,
    date(r.updated_at),
  ]);
}
