import { hostOnly, safeError } from "./integration-services";

/** WATI connection from the existing project settings (the same values OTP, outbox, automation and the inbox use). */
export function watiEnv(env: Record<string, string | undefined>) {
  const base = env["WATI_API_BASE_URL"],
    token = env["WATI_API_TOKEN"],
    secret = env["WATI_WEBHOOK_SECRET"];
  return {
    keysSet: !!base && !!token,
    host: hostOnly(base),
    channelSet: !!env["WATI_CHANNEL"],
    webhookSecretSet: (secret?.length ?? 0) >= 24,
    accountTemplateSet: !!env["WATI_ACCOUNT_TEMPLATE"],
  };
}

/** Read-only probe: lists one message template. Never sends a message. Returns the number of templates on the first page. */
export async function watiProbe(env: Record<string, string | undefined>): Promise<number> {
  const base = env["WATI_API_BASE_URL"],
    token = env["WATI_API_TOKEN"];
  if (!base || !token) throw new Error("ربط WATI غير مُعدّ");
  let origin: string;
  try {
    origin = new URL(base).origin;
  } catch {
    throw new Error("عنوان خادم WATI المحفوظ ليس عنوانًا صالحًا");
  }
  const auth = `Bearer ${token.replace(/^Bearer\s+/i, "")}`;
  let res: Response;
  try {
    res = await fetch(`${origin}/api/ext/v3/messageTemplates?page_size=1&page_number=1`, {
      headers: { Authorization: auth, "User-Agent": "Rikaz/1.0" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new Error(
      /abort|timeout/i.test(String(e)) ? "انتهت مهلة الاتصال بـ WATI" : "تعذّر الوصول إلى WATI",
    );
  }
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Error("بيانات ربط WATI غير صحيحة");
  if (!res.ok) {
    console.error(`WATI probe [${res.status}]: ${safeError(text)}`);
    throw new Error(`WATI ${res.status}`);
  }
  let j: { templates?: unknown[] };
  try {
    j = JSON.parse(text || "{}") as { templates?: unknown[] };
  } catch {
    throw new Error("WATI: استجابة غير متوقعة");
  }
  if (!Array.isArray(j.templates)) throw new Error("WATI: استجابة غير متوقعة");
  return j.templates.length;
}
