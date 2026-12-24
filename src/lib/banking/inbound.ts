// Bank-neutral checks on an inbound notification before any adapter sees it. No bank protocol is assumed here.
import type { NotificationFormat } from "./types";

export const MAX_NOTIFICATION_BYTES = 262144;
export type InboundRefusal = { status: number; reason: string };

/** Returns the body format, or a refusal. XML with a DTD/entity declaration is always refused (no external entities, no entity expansion). */
export function inspectBody(
  contentType: string | null,
  raw: string,
  accepted: readonly NotificationFormat[],
): { format: NotificationFormat } | InboundRefusal {
  const ct = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
  const looksXml =
    ct === "application/xml" || ct === "text/xml" || ct.endsWith("+xml") || /^\s*</.test(raw);
  if (looksXml && /<!DOCTYPE|<!ENTITY|<!\[CDATA\[[\s\S]*<!ENTITY/i.test(raw))
    return { status: 400, reason: "xml_dtd_refused" };
  const format: NotificationFormat | null = looksXml
    ? "xml"
    : ct === "application/json" || ct.endsWith("+json")
      ? "json"
      : null;
  if (!format) return { status: 415, reason: "unsupported_media_type" };
  if (!accepted.includes(format))
    return {
      status: accepted.length ? 415 : 401,
      reason: accepted.length ? "unsupported_media_type" : "notifications_unsupported",
    };
  return { format };
}
/** Maps a database refusal raised as "bank_notify:<code>" to an HTTP status. Unknown errors are retryable (500) because nothing was saved. */
export function ingestRefusal(message: string): InboundRefusal {
  const code = /bank_notify:([a-z_]+)/.exec(message)?.[1];
  switch (code) {
    case "paused":
      return { status: 503, reason: "paused" };
    case "connection_refused":
      return { status: 401, reason: "connection_refused" };
    case "account_unknown":
      return { status: 422, reason: "account_unknown" };
    case "account_missing":
    case "account_mismatch":
    case "currency_mismatch":
    case "reversal_unknown":
    case "invalid_payload":
    case "delivery_conflict":
      return { status: 422, reason: code };
    default:
      return /violates check constraint|invalid input syntax|out of range/i.test(message)
        ? { status: 422, reason: "invalid_payload" }
        : { status: 500, reason: "storage_failed" };
  }
}
