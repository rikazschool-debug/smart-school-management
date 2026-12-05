import { z } from "zod";

const field = z.string().regex(/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*){0,4}$/).max(120).refine(s=>s.split(".").every(k=>!["constructor","prototype","__proto__"].includes(k)));
const path = z.string().max(200).regex(/^\/[A-Za-z0-9_/{\}.?=&-]*$/).refine((s) => !s.includes("..") && !s.startsWith("//"));
export const gatewaySchema = z.object({
  name: z.string().trim().min(2).max(100), environment: z.enum(["test", "production"]),
  baseUrl: z.string().url().max(300), simulated: z.boolean(),
  auth: z.enum(["header", "bearer", "basic"]), header: z.string().regex(/^[A-Za-z][A-Za-z0-9-]{0,60}$/),
  createPath: path, createMethod: z.enum(["POST", "PUT"]),
  amountField: field, currencyField: field, referenceField: field, unit: z.enum(["major", "minor"]),
  urlField: field, transactionField: field,
  verification: z.enum(["query", "hmac-sha256", "unsupported"]), queryPath: path,
  statusField: field, verifiedAmountField: field, verifiedCurrencyField: field, verifiedReferenceField: field, verifiedTransactionField: field,
  success: z.string().min(1).max(60), failure: z.string().min(1).max(60), cancelled: z.string().min(1).max(60),
  signatureHeader: z.string().regex(/^[A-Za-z][A-Za-z0-9-]{0,60}$/),
}).superRefine((c, ctx) => {
  if (new Set([c.amountField, c.currencyField, c.referenceField]).size !== 3 || new Set([c.success,c.failure,c.cancelled]).size !== 3) ctx.addIssue({ code: "custom", message: "حقول وحالات متمايزة مطلوبة" });
  if (c.auth === "header" && /^(host|content-type|content-length|cookie|connection)$/i.test(c.header)) ctx.addIssue({ code: "custom", message: "ترويسة مصادقة غير مسموحة" });
});
export type GatewayConfig = z.infer<typeof gatewaySchema>;
export const defaultGateway: GatewayConfig = {
  name: "", environment: "test", baseUrl: "https://simulator.rikaz.test", simulated: true, auth: "header", header: "X-API-Key",
  createPath: "/payments", createMethod: "POST", amountField: "amount", currencyField: "currency", referenceField: "reference", unit: "major",
  urlField: "checkout_url", transactionField: "transaction_id", verification: "query", queryPath: "/payments/{id}",
  statusField: "status", verifiedAmountField: "amount", verifiedCurrencyField: "currency", verifiedReferenceField: "reference", verifiedTransactionField: "transaction_id",
  success: "paid", failure: "failed", cancelled: "cancelled", signatureHeader: "X-Payment-Signature",
};
export function fieldValue(body: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((v, k) => v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>)[k] : undefined, body);
}
export function setField(body: Record<string, unknown>, key: string, value: unknown) {
  if (!field.safeParse(key).success) throw new Error("حقل غير مسموح");
  const parts = key.split("."); let at = body;
  for (const p of parts.slice(0, -1)) { const old = at[p]; if (!old || typeof old !== "object" || Array.isArray(old)) at[p] = {}; at = at[p] as Record<string, unknown>; }
  const last = parts.at(-1); if (last) at[last] = value;
}
export function createPaymentBody(c: GatewayConfig, amount: number, reference: string) {
  const body: Record<string, unknown> = {}; setField(body, c.amountField, c.unit === "minor" ? Math.round(amount * 100) : amount); setField(body, c.currencyField, "SAR"); setField(body, c.referenceField, reference); return body;
}
export function verifiedPayment(c: GatewayConfig, body: unknown) {
  const value = fieldValue(body,c.verifiedAmountField); const raw = typeof value === "number" || typeof value === "string" && value.trim() ? Number(value) : NaN;
  const amount = c.unit === "minor" ? raw / 100 : raw;
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001) throw new Error("مبلغ تأكيد غير صالح");
  const status = fieldValue(body,c.statusField);
  return { amount, currency: String(fieldValue(body,c.verifiedCurrencyField) ?? ""), reference: String(fieldValue(body,c.verifiedReferenceField) ?? ""), transaction: String(fieldValue(body,c.verifiedTransactionField) ?? ""), status: status === c.success ? "paid" : status === c.failure ? "failed" : status === c.cancelled ? "cancelled" : "pending" };
}
export function allowedGatewayUrl(value: string, hosts: string[], simulated = false) {
  try { const u = new URL(value); const h = u.hostname.toLowerCase(); return u.protocol === "https:" && !u.username && !u.password && (!u.port || u.port === "443") && !u.hash && (simulated ? h === "simulator.rikaz.test" : hosts.includes(h) && !h.includes(":") && !/^\d+[.]/.test(h) && !/(^|\.)(localhost|local|internal|test|invalid)$/.test(h)); } catch { return false; }
}