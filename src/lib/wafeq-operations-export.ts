import {
  operationReference,
  operationTypeLabels,
} from "@/components/integrations/wafeq-operation-presentation";
type Row = Record<string, unknown>;
export type OperationsPage = { items: Row[]; total: number };
/** All pages use the same filters and upper time boundary; incomplete exports are refused. */
export async function allOperationResults(
  read: (offset: number, until: string) => Promise<OperationsPage>,
) {
  const until = new Date().toISOString();
  const rows: Row[] = [];
  const ids = new Set<string>();
  let total: number | undefined;
  for (let offset = 0; ; offset += 50) {
    const page = await read(offset, until);
    if (total !== undefined && total !== page.total)
      throw new Error("تغيّرت نتائج العمليات أثناء التصدير؛ أعد المحاولة.");
    total = page.total;
    for (const row of page.items) {
      const id = String(row["id"]);
      if (ids.has(id)) throw new Error("تغيّرت صفحات العمليات أثناء التصدير؛ أعد المحاولة.");
      ids.add(id);
      rows.push(row);
    }
    if (rows.length === total) return rows;
    if (!page.items.length || rows.length > total)
      throw new Error("تعذر جلب جميع النتائج؛ لم يُصدّر ملف ناقص.");
  }
}
export function operationExportRows(rows: Row[]) {
  return rows.map((row) => {
    const raw = row["document_amount"];
    const numeric =
      raw !== null && raw !== undefined && raw !== "" && Number.isFinite(Number(raw))
        ? Number(raw)
        : null;
    return [
      operationReference(row),
      operationTypeLabels[String(row["operation"])] ?? String(row["operation"]),
      numeric,
      String(row["created_at"] ?? ""),
      String(row["state"] ?? ""),
      String(row["provider_status"] ?? "غير متحقق"),
      String(row["simulation_state"] ?? "غير متحقق"),
    ];
  });
}
