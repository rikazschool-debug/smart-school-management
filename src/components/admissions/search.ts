/** Admissions page search params — plain module so the route file stays code-split. */
export type AdSearch = {
  tab?: "summary" | "apps" | "transfers" | "students" | "settings" | "family_requests";
  r?: string;
  tr?: string;
  dir?: "outgoing" | "incoming";
  new?: "1";
  status?: string;
  assignee?: string;
  due?: string;
  pending?: string;
  linked?: string;
};
/** Both request streams share the admissions menu entry; legacy transfer links remain valid. */
export function admissionsTitle(s: AdSearch): string {
  if (s.r || s.new || s.tr || !s.tab || s.tab === "apps" || s.tab === "transfers")
    return "طلبات القبول";
  return {
    summary: "الملخص والمؤشرات",
    students: "الطلاب",
    family_requests: "طلبات ولي الأمر",
    settings: "الإعدادات والربط (WordPress)",
  }[s.tab];
}
export function validateAdSearch(s: Record<string, unknown>): AdSearch {
  const str = (k: string) => (typeof s[k] === "string" && s[k] ? { [k]: s[k] as string } : {});
  const tabs = ["summary", "apps", "transfers", "students", "settings", "family_requests"];
  return {
    ...(tabs.includes(s["tab"] as string) ? { tab: s["tab"] as NonNullable<AdSearch["tab"]> } : {}),
    ...str("r"),
    ...str("tr"),
    ...(s["dir"] === "incoming"
      ? { dir: "incoming" as const }
      : s["dir"] === "outgoing"
        ? { dir: "outgoing" as const }
        : {}),
    ...(s["new"] === "1" || s["new"] === 1 ? { new: "1" as const } : {}),
    ...str("status"),
    ...str("assignee"),
    ...str("due"),
    ...str("pending"),
    ...str("linked"),
  };
}
