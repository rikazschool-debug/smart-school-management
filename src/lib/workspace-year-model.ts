export type WorkspaceYear = {
  id: string;
  name: string;
  status: string;
  is_current: boolean;
  start_date: string;
  end_date: string;
};

/** An explicit selection must never silently fall back to another year. */
export function resolveWorkspaceYear(
  years: WorkspaceYear[],
  selected?: string,
): WorkspaceYear | null {
  if (selected !== undefined) return years.find((year) => year.id === selected) ?? null;
  return years.find((year) => year.status === "current" && year.is_current) ?? null;
}

/** A new branch keeps the selected academic name, never silently switches to its current year. */
export function resolveSchoolYear(
  years: WorkspaceYear[],
  selected?: string,
  preferredName?: string,
): WorkspaceYear | null {
  if (selected !== undefined) return resolveWorkspaceYear(years, selected);
  if (preferredName !== undefined) return years.find((year) => year.name === preferredName) ?? null;
  return resolveWorkspaceYear(years);
}

export const YEAR_TABLES = new Set([
  "sections",
  "courses",
  "enrollments",
  "homework",
  "timetables",
  "teacher_loads",
  "terms",
  "grade_plans",
  "grade_periods",
  "conversations",
  "section_rooms",
]);
export const YEAR_PAGES = new Set([
  "school-home",
  "students",
  "academic",
  "courses",
  "classrooms",
  "schedule",
  "attendance",
  "homework",
  "tests",
  "grades",
  "results",
  "finance",
  "reports",
  "uniform",
]);
