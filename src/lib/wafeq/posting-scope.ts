/** Owner-approved sending scope: a student source is sent only when every academic year it bills is in the
 * connection's approved years. An empty approval, an unknown year or a non-student source is never sent. */
export const POSTING_SOURCE_TYPES = ["sf_obligations", "sf_collections"] as const;
export function postingYearAllowed(
  approvedYears: readonly string[] | null | undefined,
  sourceType: string,
  sourceYears: readonly (string | null | undefined)[],
): boolean {
  if (!(POSTING_SOURCE_TYPES as readonly string[]).includes(sourceType)) return false;
  const approved = new Set((approvedYears ?? []).filter(Boolean));
  if (!approved.size || !sourceYears.length) return false;
  return sourceYears.every((year) => typeof year === "string" && approved.has(year));
}
