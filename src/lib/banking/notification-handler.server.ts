// Shared by TanStack and the isolated VPS gateway; transport supplies a trusted peer IP, never a browser header.
import { adapterFor } from "./adapters";
import { sha256Hex } from "./connection-crypto";
import { inspectBody, ingestRefusal, MAX_NOTIFICATION_BYTES } from "./inbound";
import { ipAllowed } from "./ip";
import { toNotifyPayload } from "./normalize";
import type { SyncRpc } from "./sync.server";
import type { ConnectionAdapter, ConnectionRuntime } from "./types";

export async function receiveBankNotification(
  request: Request,
  token: string,
  ip: string | null,
  environment: "test" | "production" | null,
  rpc: SyncRpc,
  resolveAdapter: (
    bank: string,
    runtime?: ConnectionRuntime,
  ) => ConnectionAdapter | Promise<ConnectionAdapter> = async (bank, runtime) =>
    (await import("./configured-adapter.server")).configuredAdapter(bank, runtime),
  verifiedClientCertificate?: string,
): Promise<Response> {
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...(status === 503 ? { "Retry-After": "300" } : {}),
      },
    });
  const refuse = (status = 401) => reply(status, { status: "refused" });
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(token)) return refuse();
  if (Number(request.headers.get("content-length") ?? "0") > MAX_NOTIFICATION_BYTES)
    return refuse(413);
  let target: {
    connection_id: string;
    bank_code: string;
    environment: "test" | "production";
    paused: boolean;
    inbound: string[];
    key: string | null;
    runtime?: ConnectionRuntime;
    notificationEnabled?: boolean;
  } | null;
  try {
    target = await rpc("_bank_notify_lookup", { _token: token });
  } catch {
    return refuse(500);
  }
  if (!target?.key || target.notificationEnabled === false) return refuse();
  const conn = target.connection_id;
  if (
    target.runtime &&
    (target.runtime.connectionId !== conn ||
      target.runtime.bankCode !== target.bank_code ||
      target.runtime.environment !== target.environment ||
      (target.runtime.notifyToken !== undefined && target.runtime.notifyToken !== token))
  )
    return refuse();
  const log = async (reason: string, sha: string | null, bytes: number) => {
    await rpc("_bank_notify_reject", {
      _conn: conn,
      _reason: reason,
      _sha: sha,
      _bytes: bytes,
      _ip: ip,
    }).catch(() => undefined);
  };
  // Bound the actual stream, including chunked bodies, before allocating the full payload.
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (reader) {
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > MAX_NOTIFICATION_BYTES) {
          await reader.cancel();
          await log("body_too_large", null, bytes);
          return refuse(413);
        }
        chunks.push(part.value);
      }
    } catch {
      return refuse(400);
    }
  }
  const buffer = new Uint8Array(bytes);
  let offset = 0;
  for (const part of chunks) {
    buffer.set(part, offset);
    offset += part.length;
  }
  let raw: string;
  try {
    raw = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    await log("invalid_payload", null, bytes);
    return refuse(422);
  }
  if (environment !== target.environment) {
    await log("environment_refused", null, bytes);
    return refuse();
  }
  if (!ipAllowed(ip, target.inbound ?? [])) {
    await log("ip_refused", null, bytes);
    return refuse(403);
  }
  let adapter: ConnectionAdapter;
  try {
    adapter = await resolveAdapter(target.bank_code, target.runtime);
  } catch {
    await log("adapter_pending", null, bytes);
    return refuse(503);
  }
  const shape = inspectBody(request.headers.get("content-type"), raw, adapter.notificationFormats);
  if ("reason" in shape) {
    await log(shape.reason, null, bytes);
    return refuse(shape.status);
  }
  const sha = await sha256Hex(raw);
  let verified;
  try {
    verified = await adapter.verifyNotification({
      headers: request.headers,
      raw,
      key: target.key,
      now: Date.now(),
      ...(verifiedClientCertificate ? { verifiedClientCertificate } : {}),
    });
  } catch (e) {
    const code = (e as { code?: string }).code;
    await log(
      code === "invalid_payload"
        ? "invalid_payload"
        : code === "not_configured"
          ? "adapter_pending"
          : "auth_failed",
      sha,
      bytes,
    );
    return refuse(code === "invalid_payload" ? 422 : 401);
  }
  if (target.paused) {
    await log("paused", sha, bytes);
    return refuse(503);
  }
  try {
    const result = await rpc<{
      status: string;
      created: number;
      duplicates: number;
      review: number;
      reversals: number;
    }>("_bank_notify_ingest", {
      _conn: conn,
      _delivery: verified.deliveryId,
      _sha: sha,
      _bytes: bytes,
      _ip: ip,
      _txns: verified.txns.map((t) => ({
        ...toNotifyPayload(t),
        ...(target.runtime?.protocolConfig
          ? { _connection_revision: target.runtime.configRevision }
          : {}),
      })),
    });
    if (adapter.notificationAck) return adapter.notificationAck(verified);
    return reply(200, {
      status: result.status,
      created: result.created,
      duplicates: result.duplicates,
      review: result.review,
      reversals: result.reversals,
    });
  } catch (e) {
    const r = ingestRefusal(e instanceof Error ? e.message : "");
    await log(r.reason, sha, bytes);
    return refuse(r.status);
  }
}
