// Existing gateway, same eight-function worker identity. No new role, broad credential or payment endpoint.
import { verify, X509Certificate, constants } from "node:crypto";
import { hmacSha256Hex, safeEqual } from "../../src/lib/banking/connection-crypto";
import { snbProfileSchema, snbEvidenceMissing } from "../../src/lib/banking/snb-profile";
import { snbStatementRequest, snbHttpHeaders } from "../../src/lib/banking/snb-requests";
import { snbDirectPost } from "../../src/lib/banking/snb-transport.server";
import type { ConnectionRuntime } from "../../src/lib/banking/types";
import { BankAdapterError } from "../../src/lib/banking/types";
import type { SyncRpc } from "../../src/lib/banking/sync.server";

/** Replay state is for read-only probes only. The durable ingest/lease/financial authorities remain in Postgres. */
export function snbRelayHandler(
  rpc: SyncRpc,
  stopped: () => boolean,
  environment: "test" | "production" = "test",
) {
  const seen = new Map<string, number>();
  return async (request: Request, token: string): Promise<Response> => {
    const refuse = (status: number, code = "auth_failed") =>
      Response.json(
        { code },
        {
          status,
          headers: { "Cache-Control": "no-store", "X-Rikaz-Error": code },
        },
      );
    if (stopped()) return refuse(503);
    if (
      request.method !== "POST" ||
      !/^[0-9a-f-]{36}$/i.test(token) ||
      request.headers.get("content-type") !== "application/json"
    )
      return refuse(401);
    const timestamp = request.headers.get("x-rikaz-time") ?? "",
      nonce = request.headers.get("x-rikaz-nonce") ?? "",
      sig = request.headers.get("x-rikaz-signature") ?? "";
    if (
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 60 ||
      !/^[0-9a-f-]{36}$/i.test(nonce) ||
      !/^[0-9a-f]{64}$/.test(sig)
    )
      return refuse(401);
    try {
      const reader = request.body?.getReader();
      if (!reader) return refuse(400);
      let size = 0;
      const parts: Uint8Array[] = [];
      for (;;) {
        const p = await reader.read();
        if (p.done) break;
        size += p.value.length;
        if (size > 355000) {
          await reader.cancel();
          return refuse(413);
        }
        parts.push(p.value);
      }
      const b = new Uint8Array(size);
      let at = 0;
      for (const p of parts) {
        b.set(p, at);
        at += p.length;
      }
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(b);
      const target = await rpc<{
        runtime?: ConnectionRuntime;
        controlPaused?: boolean;
      } | null>("_bank_notify_lookup", { _token: token });
      const rt = target?.runtime,
        key = rt?.secrets.transport_key;
      if (
        !rt ||
        !key ||
        rt.environment !== environment ||
        target?.controlPaused ||
        !safeEqual(sig, await hmacSha256Hex(key, `${timestamp}.${nonce}.${raw}`))
      )
        return refuse(401);
      for (const [k, expiry] of seen) if (expiry < Date.now()) seen.delete(k);
      const replay = `${token}:${nonce}`;
      if (seen.has(replay)) return refuse(409);
      if (seen.size >= 5000) return refuse(429);
      const data = JSON.parse(raw);
      if (
        !data ||
        Object.keys(data).sort().join(",") !== "payload,revision" ||
        data.revision !== rt.configRevision ||
        typeof data.payload !== "string" ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(data.payload)
      )
        return refuse(401);
      const bytes = Buffer.from(data.payload, "base64");
      if (bytes.length > 262144) return refuse(413);
      const wire = JSON.parse(bytes.toString("utf8")),
        p = snbProfileSchema.parse(rt.protocolConfig);
      if (snbEvidenceMissing(p).length || rt.missing.length) return refuse(401);
      const root = `${p.service}StatementRq`,
        message = wire[root],
        fields = message?.[`${root}Body`],
        hdr = message?.[`${root}Header`];
      if (
        Object.keys(wire).sort().join(",") !== `${root},Signature` ||
        !hdr ||
        !fields ||
        !rt.accounts?.some((a) => a.accountNumber === fields.AccountNumber) ||
        hdr.CorporateID !== p.corporateId ||
        Object.keys(wire.Signature ?? {}).join(",") !== "SignatureValue"
      )
        return refuse(401);
      if (typeof fields.FromDate !== "string" || typeof fields.ToDate !== "string")
        return refuse(401);
      const expected = snbStatementRequest(p.service, {
        corporateId: p.corporateId,
        reference: hdr.CorpReferenceNumber,
        account: fields.AccountNumber,
        from: fields.FromDate,
        to: fields.ToDate,
        identifier: p.identifier,
      });
      const span = (Date.parse(fields.ToDate) - Date.parse(fields.FromDate)) / 86400000 + 1;
      // Reject duplicate JSON keys and alternate wire interpretations before forwarding any bytes.
      const canonicalWire = `{${JSON.stringify(root)}:${expected.compact},"Signature":{"SignatureValue":${JSON.stringify(wire.Signature.SignatureValue)}}}`;
      if (
        bytes.toString("utf8") !== canonicalWire ||
        !Number.isSafeInteger(span) ||
        span < 1 ||
        span > p.maxDays
      )
        return refuse(401);
      const selected =
        p.signingPart === "root-value"
          ? expected.compact
          : `${JSON.stringify(root)}:${expected.compact}`;
      const cert = new X509Certificate(rt.secrets.signing_certificate ?? "");
      if (
        Date.parse(cert.validFrom) > Date.now() ||
        Date.parse(cert.validTo) <= Date.now() ||
        cert.publicKey.asymmetricKeyType !== "rsa" ||
        (cert.publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
      )
        return refuse(401);
      if (
        !verify(
          "RSA-SHA256",
          Buffer.from(selected),
          {
            key: cert.publicKey,
            padding:
              p.padding === "RSA-PSS"
                ? constants.RSA_PKCS1_PSS_PADDING
                : constants.RSA_PKCS1_PADDING,
            ...(p.padding === "RSA-PSS" ? { saltLength: p.pssSaltLength } : {}),
          },
          Buffer.from(wire.Signature.SignatureValue, "base64"),
        )
      )
        return refuse(401);
      seen.set(replay, Date.now() + 120000);
      if (stopped()) return refuse(503);
      const result = await snbDirectPost(
        rt,
        bytes,
        snbHttpHeaders(rt.secrets.client_id ?? "", rt.secrets.client_secret ?? ""),
        request.signal,
      );
      return Response.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      const code = error instanceof BankAdapterError ? error.code : "invalid_payload";
      if (process.env["RIKAZ_ISOLATED_STACK"] === "1")
        console.warn(JSON.stringify({ event: "isolated_snb_relay_refused", code }));
      return refuse(
        code === "unavailable"
          ? 503
          : code === "auth_failed"
            ? 401
            : code === "rate_limited"
              ? 429
              : 422,
        code,
      );
    }
  };
}
