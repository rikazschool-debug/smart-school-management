type Row = Record<string, unknown>;
export type GatewayPayment = { name: string; transaction: string; confirmedAt: string; currency: string; obligationId: string };
/** Only the server-frozen gateway metadata identifies an automatically issued receipt. */
export function gatewayPayment(row: Row): GatewayPayment | null {
  const v = row["payment_gateway"];
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const m = v as Row;
  if (typeof m["name"] !== "string" || typeof m["transaction"] !== "string" || typeof m["confirmed_at"] !== "string") return null;
  return { name: m["name"], transaction: m["transaction"], confirmedAt: m["confirmed_at"], currency: String(m["currency"] ?? "SAR"), obligationId: String(m["obligation_id"] ?? "") };
}
export function receiptIssuer(snapshot: Row): string | null {
  return gatewayPayment(snapshot) ? null : String(snapshot["actor"] || snapshot["payer"] || "—");
}