// Cloudflare-compatible caller. Neither TLS private keys nor bank credentials cross this request.
import { hmacSha256Hex } from "./connection-crypto";
import { BankAdapterError, type ConnectionRuntime } from "./types";
import { bankNotificationOrigin, bankTransportApproved } from "./environment-policy";

export async function relaySnbPost(rt: ConnectionRuntime, bytes: Uint8Array, signal?: AbortSignal) {
  if (
    !bankTransportApproved(rt.environment) ||
    !rt.notifyToken ||
    !rt.secrets.transport_key ||
    !rt.configRevision
  )
    throw new BankAdapterError("not_configured", false);
  const isolated = process.env["RIKAZ_ISOLATED_STACK"] === "1";
  const expectedOrigin = bankNotificationOrigin(rt.environment);
  const origin =
    isolated && rt.environment === "test"
      ? process.env["RIKAZ_BANK_ISOLATED_RELAY_ORIGIN"]
      : expectedOrigin;
  const u = new URL(origin ?? "");
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash ||
    (isolated && rt.environment === "test"
      ? u.hostname !== "localhost"
      : u.origin !== expectedOrigin)
  )
    throw new BankAdapterError("not_configured", false);
  const timestamp = String(Math.floor(Date.now() / 1000)),
    nonce = crypto.randomUUID();
  const body = JSON.stringify({
    revision: rt.configRevision,
    payload: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")),
  });
  const signature = await hmacSha256Hex(rt.secrets.transport_key, `${timestamp}.${nonce}.${body}`);
  let response: Response;
  try {
    response = await fetch(`${u.origin}/api/private/bank/transport/${rt.notifyToken}`, {
      method: "POST",
      redirect: "error",
      signal: signal ?? AbortSignal.timeout(15000),
      headers: {
        "Content-Type": "application/json",
        "X-Rikaz-Time": timestamp,
        "X-Rikaz-Nonce": nonce,
        "X-Rikaz-Signature": signature,
      },
      body,
    });
  } catch {
    throw new BankAdapterError("unavailable", true);
  }
  if (!response.ok) {
    const code = response.headers.get("x-rikaz-error");
    const safe =
      code === "not_configured" ||
      code === "auth_failed" ||
      code === "unavailable" ||
      code === "rate_limited" ||
      code === "invalid_payload" ||
      code === "unsupported"
        ? code
        : response.status === 429
          ? "rate_limited"
          : response.status === 503
            ? "unavailable"
            : "auth_failed";
    throw new BankAdapterError(safe, safe === "unavailable" || safe === "rate_limited");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new BankAdapterError("invalid_payload", false);
  let n = 0;
  const parts: Uint8Array[] = [];
  for (;;) {
    const p = await reader.read();
    if (p.done) break;
    n += p.value.length;
    if (n > 6 * 1024 * 1024) {
      await reader.cancel();
      throw new BankAdapterError("invalid_payload", false);
    }
    parts.push(p.value);
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  const result: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(all));
  if (
    !result ||
    typeof result !== "object" ||
    !("status" in result) ||
    typeof result.status !== "number" ||
    !("body" in result)
  )
    throw new BankAdapterError("invalid_payload", false);
  return result as { status: number; body: unknown; errorCode?: string };
}
