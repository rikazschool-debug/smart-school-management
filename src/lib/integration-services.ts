/**
 * Client-safe rules for the «الخدمات المتصلة» cards (Maqsam, WATI). A saved key alone is only «configured»; «verified» needs a
 * passed connection test at or after the last configuration change. Errors shown in the browser never carry credentials.
 */
export type SvcState = "not_configured" | "configured" | "verified" | "failing";

export function serviceState(s: {
  configured: boolean;
  lastTestOk?: boolean | null;
  lastTestAt?: string | null;
  configuredAt?: string | null;
}): SvcState {
  if (!s.configured) return "not_configured";
  if (s.lastTestOk === false) return "failing";
  if (s.lastTestOk !== true || !s.lastTestAt) return "configured";
  if (s.configuredAt && Date.parse(s.lastTestAt) < Date.parse(s.configuredAt)) return "configured";
  return "verified";
}

/** Strips anything that looks like a credential (auth headers, key= query values, long opaque tokens) and caps the length. */
export function safeError(msg: unknown): string {
  const s = typeof msg === "string" ? msg : msg instanceof Error ? msg.message : "";
  return s
    .replace(/(Bearer|Basic)\s+\S+/gi, "$1 ***")
    .replace(/([?&](key|token|secret|access_token)=)[^&\s]+/gi, "$1***")
    .replace(/[A-Za-z0-9_\-.]{32,}/g, "***")
    .slice(0, 200);
}

/** Host only (no tenant path or query), e.g. "https://live-mt-server.wati.io/1056520" → "live-mt-server.wati.io". */
export function hostOnly(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).host || null;
  } catch {
    return null;
  }
}

export const SERVICES = ["maqsam", "wati", "fingerprint", "wafeq", "cpay"] as const;
export type ServiceKey = (typeof SERVICES)[number];
export const isService = (v: unknown): v is ServiceKey => SERVICES.includes(v as ServiceKey);
