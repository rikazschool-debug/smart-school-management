import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SECRET_KINDS, type SecretKind } from "./types";

const uuid = z.string().uuid();
const kindSchema = z.enum(SECRET_KINDS as unknown as [SecretKind, ...SecretKind[]]);
type Ticket = { ticket: string; revision: number; environment: "test" | "production"; bank_code: string };

const PEM_KINDS: SecretKind[] = ["certificate", "private_key", "ca_bundle"];

/** Validates a secret by kind and returns non-secret metadata to store beside it. Never logs or returns the value. */
async function prepare(kind: SecretKind, raw: string): Promise<{ value: string; meta: Record<string, string> }> {
  const c = await import("./connection-crypto");
  const value = PEM_KINDS.includes(kind) || kind === "sftp_key" ? raw.replace(/\r\n/g, "\n").trim() + "\n" : raw.trim();
  if (!value.trim()) throw new Error("القيمة مطلوبة");
  if (kind === "certificate") {
    try { const info = await c.parseCertificatePem(value); return { value, meta: { subject: info.subject, issuer: info.issuer, serial: info.serial, fingerprint: info.fingerprint, not_before: info.notBefore, not_after: info.notAfter } }; }
    catch (e) { const m = e instanceof Error ? e.message : ""; throw new Error(m === "certificate_expired" ? "الشهادة منتهية الصلاحية" : m === "certificate_not_yet_valid" ? "الشهادة لم يبدأ سريانها بعد" : "الملف ليس شهادة PEM صالحة"); }
  }
  if (kind === "private_key" || kind === "sftp_key") {
    if (kind === "sftp_key" && /^-----BEGIN OPENSSH PRIVATE KEY-----/.test(value)) return { value, meta: { format: "openssh" } };
    try { return { value, meta: { format: c.privateKeyKind(value) } }; }
    catch (e) { throw new Error(e instanceof Error && e.message === "private_key_encrypted" ? "المفتاح الخاص مشفّر بكلمة مرور؛ أدخل المفتاح غير المشفر داخل الخادم فقط" : "المفتاح الخاص ليس بصيغة PEM صالحة"); }
  }
  if (kind === "ca_bundle") { if (!c.pemBlocks(value).some((b) => b.label === "CERTIFICATE")) throw new Error("حزمة الجهات المصدّرة لا تحتوي شهادة"); return { value, meta: {} }; }
  if (value.length > 4096 || /[\r\n]/.test(value)) throw new Error("القيمة يجب أن تكون سطرًا واحدًا لا يتجاوز 4096 حرفًا");
  return { value, meta: kind === "notify_key" ? { source: "bank_issued" } : {} };
}

export const bankConnectionSecretSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ connection_id: uuid, kind: kindSchema, value: z.string().min(1).max(20000) }).parse(d))
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    const prepared = await prepare(data.kind, data.value);
    const t = await s.userRpc<Ticket>(context.supabase, "bank_connection_ticket", { _conn: data.connection_id, _purpose: "secret", _kind: data.kind });
    if (data.kind === "certificate" || data.kind === "private_key") {
      // A certificate and its private key must belong together: checked on the server against the stored counterpart before saving.
      const peer = await s.adminRpc<string | null>("_bank_conn_secret_peer", { _ticket: t.ticket });
      if (peer) {
        const c = await import("./connection-crypto");
        const verdict = data.kind === "certificate" ? await c.certificateMatchesKey(prepared.value, peer) : await c.certificateMatchesKey(peer, prepared.value);
        if (verdict === "mismatch") throw new Error("المفتاح الخاص لا يطابق الشهادة المحفوظة؛ لم يُحفظ شيء");
        if (verdict === "unsupported") throw new Error("تعذر التحقق من تطابق الشهادة والمفتاح؛ استخدم مفتاح RSA أو EC بصيغة PKCS#8");
      }
    }
    const r = await s.adminRpc<{ kind: string; version: number }>("_bank_conn_secret_put", { _ticket: t.ticket, _value: prepared.value, _meta: prepared.meta });
    return { kind: r.kind, version: r.version, meta: data.kind === "certificate" ? prepared.meta : {} };
  });

/** Rikaz generates the notification verification key; it is returned exactly once so the owner can give it to the bank. */
export const bankNotifyKeyGenerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ connection_id: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server"); const c = await import("./connection-crypto");
    const key = c.randomKey(32);
    const t = await s.userRpc<Ticket>(context.supabase, "bank_connection_ticket", { _conn: data.connection_id, _purpose: "secret", _kind: "notify_key" });
    const r = await s.adminRpc<{ version: number }>("_bank_conn_secret_put", { _ticket: t.ticket, _value: key, _meta: { source: "generated" } });
    return { key, version: r.version };
  });

export const bankConnectionTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ connection_id: uuid, scenario: z.enum(["ok", "auth_failed", "unavailable", "certificate_rejected"]).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server"); const a = await import("./adapters");
    const t = await s.userRpc<Ticket>(context.supabase, "bank_connection_ticket", { _conn: data.connection_id, _purpose: "test" });
    const env = await s.serverEnvironment();
    if (env !== t.environment) return { ok: false, code: "environment_refused", recorded: false, detail: "هذا الخادم لا يخدم بيئة هذا الاتصال" };
    const { rt, revision, ticketRevision, actor } = await s.loadRuntime(t.ticket);
    if (revision !== ticketRevision) return { ok: false, code: "stale", recorded: false, detail: "تغيرت الإعدادات أثناء الاختبار؛ أعد المحاولة" };
    const adapter = a.adapterFor(rt.bankCode);
    let result: { ok: boolean; code: string; detail: string };
    try { result = await adapter.testConnection(rt, rt.bankCode === "MOCK" && data.scenario ? { scenario: data.scenario } : {}); }
    catch { result = { ok: false, code: "adapter_error", detail: "adapter error" }; }
    const recorded = await s.adminRpc<boolean>("_bank_conn_test_record", { _conn: rt.connectionId, _revision: revision, _ok: result.ok, _code: result.code, _actor: actor });
    return { ok: result.ok, code: result.code, recorded, detail: result.code };
  });
