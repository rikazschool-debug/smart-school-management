import { fillOperator } from "@/lib/wa-placeholders";
import { waTplAutofill, type WaTpl } from "@/lib/wa-template";

/** Non-owner inbox users send an active owner-managed reply, never request-supplied text. */
export function staffQuickReply(
  rows: unknown,
  replyId: string,
  operatorName: string | null,
): string {
  const list = Array.isArray(rows)
    ? (rows as { id?: unknown; body?: unknown; is_active?: unknown }[])
    : [];
  const selected = list.find((row) => row.id === replyId && row.is_active === true);
  if (!selected || typeof selected.body !== "string")
    throw new Error("الرد المعتمد غير متاح؛ اختر ردًا من القائمة");
  const body = fillOperator(selected.body, operatorName).trim();
  if (!body || body.length > 4000) throw new Error("الرد المعتمد غير صالح");
  return body;
}

/** Owners may fill approved template variables; staff values are rebuilt from server conversation facts. */
export function waTemplateValues(
  owner: boolean,
  tpl: WaTpl,
  supplied: Record<string, string>,
  context: { name?: string | null; branch?: string | null },
) {
  if (!owner) return waTplAutofill(tpl, context);
  return Object.fromEntries(
    Object.entries(supplied).map(([key, value]) => [key, String(value ?? "").trim()]),
  );
}
