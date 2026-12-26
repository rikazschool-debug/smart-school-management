import { integrationOrigins } from "../integration-origins";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SECRET_KINDS, type SecretKind } from "./types";
import { BankAdapterError } from "./types";

const uuid = z.string().uuid();
const kindSchema = z.enum(SECRET_KINDS as unknown as [SecretKind, ...SecretKind[]]);
type Ticket = {
  ticket: string;
  revision: number;
  environment: "test" | "production";
  bank_code: string;
};

const PEM_KINDS: SecretKind[] = [
  "certificate",
  "private_key",
  "ca_bundle",
  "signing_certificate",
  "signing_private_key",
  "bank_client_certificate",
];

/** Validates a secret by kind and returns non-secret metadata to store beside it. Never logs or returns the value. */
async function prepare(
  kind: SecretKind,
  raw: string,
): Promise<{ value: string; meta: Record<string, string> }> {
  const c = await import("./connection-crypto");
  const value =
    PEM_KINDS.includes(kind) || kind === "sftp_key"
      ? raw.replace(/\r\n/g, "\n").trim() + "\n"
      : raw.trim();
  if (!value.trim()) throw new Error("القيمة مطلوبة");
  if (
    kind === "certificate" ||
    kind === "signing_certificate" ||
    kind === "bank_client_certificate"
  ) {
    try {
      const info = await c.parseCertificatePem(value);
      return {
        value,
        meta: {
          subject: info.subject,
          issuer: info.issuer,
          serial: info.serial,
          fingerprint: info.fingerprint,
          not_before: info.notBefore,
          not_after: info.notAfter,
        },
      };
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      throw new Error(
        m === "certificate_expired"
          ? "الشهادة منتهية الصلاحية"
          : m === "certificate_not_yet_valid"
            ? "الشهادة لم يبدأ سريانها بعد"
            : "الملف ليس شهادة PEM صالحة",
      );
    }
  }
  if (kind === "private_key" || kind === "signing_private_key" || kind === "sftp_key") {
    if (kind === "sftp_key" && /^-----BEGIN OPENSSH PRIVATE KEY-----/.test(value))
      return { value, meta: { format: "openssh" } };
    try {
      return { value, meta: { format: c.privateKeyKind(value) } };
    } catch (e) {
      throw new Error(
        e instanceof Error && e.message === "private_key_encrypted"
          ? "المفتاح الخاص مشفّر بكلمة مرور؛ أدخل المفتاح غير المشفر داخل الخادم فقط"
          : "المفتاح الخاص ليس بصيغة PEM صالحة",
      );
    }
  }
  if (kind === "ca_bundle") {
    if (!c.pemBlocks(value).some((b) => b.label === "CERTIFICATE"))
      throw new Error("حزمة الجهات المصدّرة لا تحتوي شهادة");
    return { value, meta: {} };
  }
  if (value.length > 4096 || /[\r\n]/.test(value))
    throw new Error("القيمة يجب أن تكون سطرًا واحدًا لا يتجاوز 4096 حرفًا");
  return {
    value,
    meta: kind === "notify_key" ? { source: "bank_issued" } : {},
  };
}

export const bankConnectionSecretSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        connection_id: uuid,
        kind: kindSchema,
        value: z.string().min(1).max(20000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    const prepared = await prepare(data.kind, data.value);
    const t = await s.userRpc<Ticket>(context.supabase, "bank_connection_ticket", {
      _conn: data.connection_id,
      _purpose: "secret",
      _kind: data.kind,
    });
    if (data.kind === "certificate" || data.kind === "private_key") {
      // A certificate and its private key must belong together: checked on the server against the stored counterpart before saving.
      const peer = await s.adminRpc<string | null>("_bank_conn_secret_peer", {
        _ticket: t.ticket,
      });
      if (peer) {
        const c = await import("./connection-crypto");
        const verdict =
          data.kind === "certificate"
            ? await c.certificateMatchesKey(prepared.value, peer)
            : await c.certificateMatchesKey(peer, prepared.value);
        if (verdict === "mismatch")
          throw new Error("المفتاح الخاص لا يطابق الشهادة المحفوظة؛ لم يُحفظ شيء");
        if (verdict === "unsupported")
          throw new Error(
            "تعذر التحقق من تطابق الشهادة والمفتاح؛ استخدم مفتاح RSA أو EC بصيغة PKCS#8",
          );
      }
    }
    const r = await s.adminRpc<{ kind: string; version: number }>("_bank_conn_secret_put", {
      _ticket: t.ticket,
      _value: prepared.value,
      _meta: prepared.meta,
    });
    return {
      kind: r.kind,
      version: r.version,
      meta: data.kind === "certificate" ? prepared.meta : {},
    };
  });

/** Rikaz generates the notification verification key; it is returned exactly once so the owner can give it to the bank. */
export const bankNotifyKeyGenerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ connection_id: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    const c = await import("./connection-crypto");
    const key = c.randomKey(32);
    const t = await s.userRpc<Ticket>(context.supabase, "bank_connection_ticket", {
      _conn: data.connection_id,
      _purpose: "secret",
      _kind: "notify_key",
    });
    const r = await s.adminRpc<{ version: number }>("_bank_conn_secret_put", {
      _ticket: t.ticket,
      _value: key,
      _meta: { source: "generated" },
    });
    return { key, version: r.version };
  });

export const bankConnectionTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        connection_id: uuid,
        scenario: z.enum(["ok", "auth_failed", "unavailable", "certificate_rejected"]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    const a = await import("./configured-adapter.server");
    const t = await s.userRpc<Ticket>(context.supabase, "bank_connection_ticket", {
      _conn: data.connection_id,
      _purpose: "test",
    });
    const env = await s.serverEnvironment();
    if (env !== t.environment)
      return {
        ok: false,
        code: "environment_refused",
        recorded: false,
        detail: "هذا الخادم لا يخدم بيئة هذا الاتصال",
      };
    if (!(await import("./environment-policy")).bankTransportApproved(env))
      return {
        ok: false,
        code: "production_not_approved",
        recorded: false,
        detail: "إعدادات الإنتاج متاحة؛ الاتصال الحقيقي ينتظر اعتماد تشغيل مستقل",
      };
    const { rt, revision, ticketRevision, actor } = await s.loadRuntime(t.ticket);
    if (revision !== ticketRevision)
      return {
        ok: false,
        code: "stale",
        recorded: false,
        detail: "تغيرت الإعدادات أثناء الاختبار؛ أعد المحاولة",
      };
    let result: { ok: boolean; code: string; detail: string };
    try {
      const adapter = await a.configuredAdapter(rt.bankCode, rt);
      result = await adapter.testConnection(
        rt,
        rt.bankCode === "MOCK" && data.scenario ? { scenario: data.scenario } : {},
      );
    } catch (error) {
      result = {
        ok: false,
        code: error instanceof BankAdapterError ? error.code : "adapter_error",
        detail: "adapter error",
      };
    }
    const recorded = await s.adminRpc<boolean>("_bank_conn_test_record", {
      _conn: rt.connectionId,
      _revision: revision,
      _ok: result.ok,
      _code: result.code,
      _actor: actor,
    });
    return { ok: result.ok, code: result.code, recorded, detail: result.code };
  });

export const bankCsrGenerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        connection_id: uuid,
        purpose: z.enum(["mtls", "signing"]),
        bits: z.union([z.literal(2048), z.literal(3072), z.literal(4096)]),
        subject: z
          .object({
            commonName: z.string().min(1).max(64),
            organization: z.string().min(1).max(64),
            organizationalUnit: z.string().max(64),
            country: z.string().regex(/^[A-Z]{2}$/),
            city: z.string().min(1).max(64),
            state: z.string().max(64),
          })
          .strict(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    const env = await s.serverEnvironment();
    if (!env) throw new Error("خادم إعدادات البنك غير معتمد");
    const t = await s.userRpc<Ticket>(context.supabase, "bank_connection_ticket", {
      _conn: data.connection_id,
      _purpose: "secret",
      _kind: data.purpose === "mtls" ? "private_key" : "signing_private_key",
    });
    if (t.environment !== env) throw new Error("بيئة الاتصال لا تطابق هذا الخادم");
    const c = await import("./csr.server");
    const pair = c.generateCsr(data.subject, data.bits);
    const id = await s.adminRpc<string>("_bank_conn_csr_store", {
      _ticket: t.ticket,
      _purpose: data.purpose,
      _key: pair.privateKey,
      _csr: pair.csr,
      _subject: data.subject,
    });
    return { id, csr: pair.csr };
  });

/** Atomic rotation: preserve the active pair until the returned certificate matches the staged private key. */
export const bankCertificateInstall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        connection_id: uuid,
        purpose: z.enum(["mtls", "signing"]),
        request_id: uuid.nullable(),
        certificate: z.string().min(100).max(20000),
        private_key: z.string().min(100).max(20000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    const env = await s.serverEnvironment();
    if (!env) throw new Error("خادم إعدادات البنك غير معتمد");
    const t = await s.userRpc<Ticket>(context.supabase, "bank_connection_ticket", {
      _conn: data.connection_id,
      _purpose: "secret",
      _kind: data.purpose === "mtls" ? "certificate" : "signing_certificate",
    });
    if (t.environment !== env) throw new Error("بيئة الاتصال لا تطابق هذا الخادم");
    if ((data.request_id && data.private_key) || (!data.request_id && !data.private_key))
      throw new Error("اختر طلب CSR أو استيراد زوج شهادة ومفتاح");
    const key = data.request_id
      ? await s.adminRpc<string>("_bank_conn_csr_pending", {
          _ticket: t.ticket,
          _request: data.request_id,
        })
      : data.private_key!;
    const c = await import("./csr.server");
    let meta;
    try {
      meta = c.verifyCertificatePair(data.certificate, key, data.purpose);
    } catch {
      throw new Error("الشهادة غير صالحة أو لا تطابق المفتاح الخاص؛ لم يتغير الاتصال");
    }
    await s.adminRpc("_bank_conn_pair_install", {
      _ticket: t.ticket,
      _purpose: data.purpose,
      _request: data.request_id,
      _certificate: data.certificate,
      _key: key,
      _meta: meta,
    });
    return { fingerprint: meta.fingerprint, expires: meta.not_after };
  });

export const bankNotificationAddress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ org_id: uuid, connection_id: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    const list = await s.userRpc<{
      connections: {
        id: string;
        notify_token: string | null;
        environment: "test" | "production";
      }[];
    }>(context.supabase, "bank_connections_list", { _org: data.org_id });
    const conn = list.connections.find((c) => c.id === data.connection_id);
    if (!conn?.notify_token) return { url: null };
    const env = await s.serverEnvironment();
    if (!env || env !== conn.environment) return { url: null };
    const base =
      env === "test" && process.env["RIKAZ_ISOLATED_STACK"] === "1"
        ? (process.env["RIKAZ_BANK_NOTIFY_ORIGIN"] ?? integrationOrigins.bankTest)
        : (await import("./environment-policy")).bankNotificationOrigin(env);
    const p = await import("./snb-profile");
    return { url: p.snbNotificationUrl(base, conn.notify_token) };
  });
