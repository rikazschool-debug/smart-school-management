import { safeEqual, watiStatus } from "./wati-otp";
import { inboxPolicy, currentInboxMessage } from "./wati-inbox-policy";
export async function handleWatiWebhook(request: Request) {
  const secret = process.env["WATI_WEBHOOK_SECRET"];
  const params = new URL(request.url).searchParams;
  const selectors = [...params.keys()].filter((key) => key.toLowerCase() === "key");
  const key = selectors.length === 1 ? (params.get("key") ?? "") : "";
  if (!secret || secret.length < 24 || !safeEqual(secret, key))
    return new Response("unauthorized", { status: 401 });
  if (Number(request.headers.get("content-length")) > 262144)
    return new Response("too large", { status: 413 });
  const reader = request.body?.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  if (reader)
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 262144) {
        await reader.cancel();
        return new Response("too large", { status: 413 });
      }
      chunks.push(value);
    }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  let ev: Record<string, unknown>;
  try {
    ev = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return new Response("bad payload", { status: 400 });
  }
  if (!ev || Array.isArray(ev) || typeof ev["eventType"] !== "string")
    return new Response("bad payload", { status: 400 });
  const { supabaseAdmin: a } = await import("@/integrations/supabase/client.server");
  const local = String(ev["localMessageId"] ?? ""),
    status = watiStatus(ev);
  if (local.startsWith("rk-")) {
    const identity = await a.rpc("_rk_delivery_identity" as never);
    if (identity.error) return new Response("retry", { status: 500 });
    const instance = (identity.data as { instance?: string } | null)?.instance;
    if (!instance || !local.startsWith(`rk-${instance}-`))
      return new Response("ignored", { status: 200 });
  }
  if (status && local.startsWith("au-")) {
    // automation messages (au_msgs.client_ref): delivery/read/failed only
    const u = await a.rpc(
      "_au_msg_status" as never,
      { _ref: local.slice(3), _status: status.status } as never,
    );
    return u.error ? new Response("retry", { status: 500 }) : new Response("ok", { status: 200 });
  }
  if (status) {
    const updated = await a.rpc(
      "_rk_delivery_status" as never,
      { _ref: status.localId, _status: status.status } as never,
    );
    if (updated.error) return new Response("retry", { status: 500 });
    if (updated.data === true) return new Response("ok", { status: 200 });
  }
  const policy = inboxPolicy(process.env);
  if (!policy.enabled) return new Response("ignored", { status: 200 });
  const inbound = ["message", "message_bsuid", "newContactMessageReceived"].includes(
    ev["eventType"],
  );
  if (inbound && (!currentInboxMessage(ev, policy) || !ev["conversationId"]))
    return new Response("ignored", { status: 200 });
  // Delivery events enter the support inbox only if this database already owns the outgoing message.
  const delivery = /sent|delivered|read|failed/i.test(ev["eventType"]);
  if (delivery) {
    const known = await a.rpc(
      "_rk_wa_status_known" as never,
      {
        _local: local,
        _wati: String(ev["id"] ?? ""),
        _wamid: String(ev["whatsappMessageId"] ?? ""),
      } as never,
    );
    if (known.error) return new Response("retry", { status: 500 });
    if (known.data !== true) return new Response("ignored", { status: 200 });
  }
  const basis = [
    ev["eventType"],
    ev["id"],
    ev["whatsappMessageId"],
    ev["localMessageId"],
    ev["statusString"],
  ]
    .map((x) => String(x ?? ""))
    .join("|");
  const source = ev["id"] || ev["whatsappMessageId"] ? basis : JSON.stringify(ev);
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source))),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const r = await a.rpc(
    "_rk_wa_ingest_live" as never,
    {
      _org: policy.org,
      _not_before: policy.notBefore,
      _key: hash,
      _type: ev["eventType"].slice(0, 80),
      _payload: ev,
    } as never,
  );
  const pending = !r.error && (r.data as { done?: boolean } | null)?.done === false;
  return new Response(r.error || pending ? "retry" : "ok", {
    status: r.error || pending ? 500 : 200,
  });
}
