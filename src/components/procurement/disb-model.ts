export type DisbStatusRow = {
  status: string;
  active_lines?: number | string | null;
  rejected?: number | string | null;
};

/** A running request whose entire active set was rejected is presented as «غير معتمد».
 * Mixed or still-pending requests stay running so their remaining review is not hidden.
 */
export function disbDisplayStatus(row: DisbStatusRow): string {
  const active = Number(row.active_lines ?? 0);
  const rejected = Number(row.rejected ?? 0);
  return row.status === "running" && active > 0 && rejected === active ? "rejected" : row.status;
}

/** List search: request number, requester, entity (school/other place) and the line descriptions of the request. */
export function disbMatchesSearch(row: Record<string, unknown>, term: string): boolean {
  const k = term.trim().toLowerCase();
  if (!k) return true;
  return [row["ref"], row["creator"], row["school"], row["other_place"], row["descriptions"]]
    .some((x) => String(x ?? "").toLowerCase().includes(k));
}
