// Node server only. Reuse the reviewed public-DNS/pinned-address guard; no URL is supplied by a request caller.
import { request } from "node:https";
import { X509Certificate } from "node:crypto";
import { resolvePaymentUrl } from "../payment-transport.server";
import { BankAdapterError, type ConnectionRuntime } from "./types";
import { bankTransportApproved } from "./environment-policy";

export async function snbPost(
  rt: ConnectionRuntime,
  bytes: Uint8Array,
  headers: Record<string, string>,
  signal?: AbortSignal,
) {
  if (process.env["RIKAZ_ISOLATED_STACK"] !== "1" || process.env["RIKAZ_BANK_USE_RELAY"] === "1")
    return (await import("./snb-relay")).relaySnbPost(rt, bytes, signal);
  return snbDirectPost(rt, bytes, headers, signal);
}
/** Invoked by the VPS gateway only, or the loopback-only acceptance lab. Cloudflare uses the relay above. */
export async function snbDirectPost(
  rt: ConnectionRuntime,
  bytes: Uint8Array,
  headers: Record<string, string>,
  signal?: AbortSignal,
) {
  const isolated = process.env["RIKAZ_ISOLATED_STACK"] === "1";
  const profile = rt.protocolConfig as { transport?: string };
  let url: URL, address: { address: string; family: number };
  if (profile.transport === "simulator") {
    url = new URL(rt.apiUrl ?? "");
    if (
      !isolated ||
      url.protocol !== "https:" ||
      url.hostname !== "localhost" ||
      !url.port ||
      url.username ||
      url.password ||
      url.hash
    )
      throw new BankAdapterError("not_configured", false);
    address = { address: "127.0.0.1", family: 4 };
  } else {
    // Owner's later real-UAT approval is operational, not a checkbox able to override the server.
    if (
      !bankTransportApproved(rt.environment) ||
      rt.bankCode !== "SNB" ||
      (rt.environment === "test"
        ? process.env["RIKAZ_SNB_UAT_APPROVED"] !== "1" || profile.transport !== "bank-uat"
        : profile.transport !== "bank-production")
    )
      throw new BankAdapterError("not_configured", false);
    // Enrollment supplies exact endpoints. Constrain them to the official bank domain; redirects are never followed.
    const u = new URL(rt.apiUrl ?? "");
    if (!/^(?:[a-z0-9-]+\.)*alahli\.com$/.test(u.hostname) || u.search)
      throw new BankAdapterError("not_configured", false);
    ({ url, address } = await resolvePaymentUrl(u.href, [u.hostname]));
  }
  const { certificate: cert, private_key: key, ca_bundle: ca } = rt.secrets;
  if (!cert || !key || !ca || bytes.length > 262144)
    throw new BankAdapterError("not_configured", false);
  return new Promise<{ status: number; body: unknown; errorCode?: string }>((resolve, reject) => {
    const fail = () => reject(new BankAdapterError("unavailable", true));
    // Connect to the validated address directly. Some standalone runtimes do not implement Node's
    // custom lookup callback; SNI and certificate identity still use the original bank hostname.
    const req = request(
      url,
      {
        method: "POST",
        agent: false,
        hostname: address.address,
        family: address.family,
        cert,
        key,
        ca,
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
        servername: url.hostname,
        headers: { ...headers, Host: url.host },
        signal: signal ?? AbortSignal.timeout(10000),
      },
      (res) => {
        if ((res.statusCode ?? 0) >= 300 && (res.statusCode ?? 0) < 400) {
          res.destroy();
          reject(new BankAdapterError("unsupported", false));
          return;
        }
        const parts: Buffer[] = [];
        let n = 0;
        res.on("data", (b: Buffer) => {
          n += b.length;
          if (n > 5 * 1024 * 1024) {
            res.destroy();
            reject(new BankAdapterError("invalid_payload", false));
          } else parts.push(b);
        });
        res.on("error", fail);
        res.on("end", () => {
          try {
            const body: unknown = JSON.parse(Buffer.concat(parts).toString("utf8"));
            const values =
              body && typeof body === "object" && !Array.isArray(body)
                ? [body, ...Object.values(body)]
                : [];
            const fault = values.find((v) => v && typeof v === "object" && "Fault" in v) as
              { Fault?: { ErrorCode?: unknown } } | undefined;
            const code = fault?.Fault?.ErrorCode;
            resolve({
              status: res.statusCode ?? 500,
              body,
              ...(typeof code === "string" && /^\d{1,4}$/.test(code) ? { errorCode: code } : {}),
            });
          } catch {
            reject(new BankAdapterError("invalid_payload", false));
          }
        });
      },
    );
    // A bounded total duration also covers a caller-supplied signal which has no deadline.
    const timer = setTimeout(() => req.destroy(), 10000);
    req.on("close", () => clearTimeout(timer));
    req.on("error", (e: Error & { code?: string }) => {
      if (isolated)
        console.warn(
          JSON.stringify({
            event: "isolated_snb_transport_refused",
            code: e.code ?? "transport_error",
          }),
        );
      if (/CERT|TLS.*CERT|UNABLE_TO_VERIFY|SELF_SIGNED/.test(e.code ?? ""))
        reject(new BankAdapterError("auth_failed", false));
      else fail();
    });
    req.end(bytes);
  });
}
/** Called only with the transport's verified mTLS peer, never an HTTP header from a public caller. */
export function snbPeerMatches(expected: string, verified: string | undefined, production = false) {
  if (!verified) return false;
  try {
    const e = new X509Certificate(expected),
      v = new X509Certificate(verified);
    if (
      production &&
      (v.ca ||
        (v.publicKey.asymmetricKeyType === "rsa" &&
          (v.publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) ||
        (v.keyUsage && !v.keyUsage.includes("1.3.6.1.5.5.7.3.2")))
    )
      return false;
    return (
      e.fingerprint256 === v.fingerprint256 &&
      Date.parse(v.validFrom) <= Date.now() &&
      Date.parse(v.validTo) > Date.now()
    );
  } catch {
    return false;
  }
}
