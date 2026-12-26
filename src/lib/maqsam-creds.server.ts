/**
 * Per-organization Maqsam credentials. Stored AES-GCM encrypted (key derived from MQ_CRED_KEY) in mq_creds, which has no
 * client grants; read only through the service-only _mq_creds_get. The project secrets MAQSAM_ACCESS_* remain a fallback for
 * the original organization only, until its owner saves its own link.
 */
export const LEGACY_ORG = "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074";

async function aesKey() {
  const raw = process.env["MQ_CRED_KEY"];
  if (!raw) throw new Error("مفتاح التشفير غير مضبوط");
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return crypto.subtle.importKey("raw", d, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

type CredentialPart = "key" | "secret";
function scope(org: string, part: CredentialPart) {
  if (!org) throw new Error("mq_scope");
  return new TextEncoder().encode(JSON.stringify(["rikaz", "maqsam", org, part]));
}
export async function encrypt(plain: string, org: string, part: CredentialPart) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: scope(org, part) },
      await aesKey(),
      new TextEncoder().encode(plain),
    ),
  );
  return "v2." + b64(iv) + "." + b64(ct);
}
async function decrypt(s: string, org: string, part: CredentialPart) {
  const scoped = s.startsWith("v2.");
  const parts = (scoped ? s.slice(3) : s).split(".");
  if (parts.length !== 2) throw new Error("mq_scope");
  const [iv, ct] = parts;
  const key = await aesKey();
  try {
    const p = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unb64(iv!), ...(scoped ? { additionalData: scope(org, part) } : {}) },
      key,
      unb64(ct!),
    );
    return new TextDecoder().decode(p);
  } catch {
    // AES-GCM refuses a different MQ_CRED_KEY than the one the link was saved with (e.g. a copied environment)
    throw new Error(
      "تعذّر قراءة المفتاح المحفوظ: مفتاح التشفير في هذه البيئة لا يطابق المفتاح الذي حُفظ به الربط — أعد حفظ مفتاح مقسم أو صحّح مفتاح التشفير",
    );
  }
}

export const authHeader = (id: string, secret: string) => "Basic " + btoa(`${id}:${secret}`);

/** Normalizes "https://mq.maqsam.com/" → "mq.maqsam.com"; only *.maqsam.com hosts are accepted. */
export function normBase(u: string) {
  const h = u
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^api\./i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
  if (!/^([a-z0-9-]+\.)*maqsam\.com$/.test(h))
    throw new Error("الرابط الأساسي يجب أن يكون على نطاق maqsam.com");
  return h;
}

/** Only the organization's own saved link (no project-secret fallback). */
export async function storedCreds(orgId: string): Promise<{ base: string; auth: string } | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await supabaseAdmin.rpc("_mq_creds_get" as never, { _org: orgId } as never);
  if (r.error) throw new Error("mq_credentials_unavailable");
  const c = r.data as unknown as {
    base_url: string;
    key_enc: string;
    secret_enc: string;
  } | null;
  return c?.key_enc
    ? {
        base: normBase(c.base_url),
        auth: authHeader(
          await decrypt(c.key_enc, orgId, "key"),
          await decrypt(c.secret_enc, orgId, "secret"),
        ),
      }
    : null;
}

export async function orgCreds(orgId: string): Promise<{ base: string; auth: string } | null> {
  const own = await storedCreds(orgId);
  if (own) return own;
  if (orgId === LEGACY_ORG) {
    const id = process.env["MAQSAM_ACCESS_KEY_ID"],
      secret = process.env["MAQSAM_ACCESS_SECRET"];
    if (id && secret) return { base: "mq.maqsam.com", auth: authHeader(id, secret) };
  }
  return null;
}

/** Read-only probe (agents list). */
export async function probe(base: string, auth: string) {
  const res = await fetch(`https://api.${base}/v1/agents`, {
    headers: { Authorization: auth },
    redirect: "error",
  });
  const text = await res.text();
  if (!res.ok)
    throw new Error(
      res.status === 401 || res.status === 403 ? "بيانات الربط غير صحيحة" : `Maqsam ${res.status}`,
    );
  const j = JSON.parse(text) as { result?: string; message?: unknown[] };
  if (j.result !== "success") throw new Error("Maqsam: استجابة غير متوقعة");
  return (j.message ?? []).length;
}
