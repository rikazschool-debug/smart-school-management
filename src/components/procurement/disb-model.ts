export type DisbStatusRow = {
  status: string;
  active_lines?: number | string | null;
  rejected?: number | string | null;
};

/** Both pools are authorized by pc_disb_list. General procurement view does not
 * imply review authority, so the own pool must never depend on that capability. */
export async function loadDisbRows<T extends { id: string; created_at: string }>(
  mineOnly: boolean,
  read: (mine: boolean) => Promise<T[]>,
): Promise<T[]> {
  const pools = await Promise.all(mineOnly ? [read(true)] : [read(false), read(true)]);
  const rows = new Map<string, T>();
  for (const pool of pools) for (const row of pool) rows.set(row.id, row);
  return [...rows.values()].sort(
    (a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id),
  );
}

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
  return [row["ref"], row["creator"], row["school"], row["other_place"], row["descriptions"]].some(
    (x) =>
      String(x ?? "")
        .toLowerCase()
        .includes(k),
  );
}

/** Bulk actions receive only visible rows explicitly selected by the user; stale/hidden IDs never leak into exports. */
export function disbSelectedRows<T extends { id?: unknown }>(
  rows: T[],
  selected: ReadonlySet<string>,
): T[] {
  return rows.filter((row) => selected.has(String(row["id"] ?? "")));
}

/** Select all visible requests, or remove exactly those visible requests when all are already selected. */
export function disbToggleAll<T extends { id?: unknown }>(
  rows: T[],
  selected: ReadonlySet<string>,
): Set<string> {
  const next = new Set(selected);
  const all = rows.length > 0 && disbSelectedRows(rows, selected).length === rows.length;
  for (const row of rows) {
    const id = String(row["id"] ?? "");
    if (all) next.delete(id);
    else next.add(id);
  }
  return next;
}
