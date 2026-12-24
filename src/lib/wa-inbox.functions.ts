import { createServerFn } from "@tanstack/react-start";
import { requireWatiInboxAuth } from "./wati-inbox-auth.server";
import { inboxPolicy, currentInboxMessage } from "./wati-inbox-policy";
import { waTplCheck, waTplFromWati, type WaTpl } from "@/lib/wa-template";
import { staffQuickReply, waTemplateValues } from "@/lib/wa-outbound";

/**
 * WhatsApp inbox (WATI v3) for the platform-run support desk. Every function first re-checks the caller through their own
 * RLS client (wa_ok / wa_conv_ref / wa_media_ref: owner, or wa_inbox mine/branch via WATI assignment links); privileged writes go through service-only _wa_* SQL.
 * Sending: claim by client key → one WATI call → record accepted/failed/unknown (a network timeout is "unknown", never retried).
 */
const UUID = /^[0-9a-f-]{36}$/i;
const MAX_UP = 5 * 1024 * 1024;
const MAX_DOWN = 16 * 1024 * 1024;

function cfg() {
  if (!inboxPolicy(process.env).enabled) throw new Error("محادثات WATI غير مفعلة في هذه البيئة");
  const base = process.env["WATI_API_BASE_URL"],
    token = process.env["WATI_API_TOKEN"];
  if (!base || !token) throw new Error("ربط WATI غير مُعدّ");
  return {
    origin: new URL(base).origin,
    auth: `Bearer ${token.replace(/^Bearer\s+/i, "")}`,
  };
}
async function wati(path: string, init?: RequestInit) {
  const c = cfg();
  const res = await fetch(`${c.origin}${path}`, {
    ...init,
    headers: {
      Authorization: c.auth,
      "User-Agent": "Rikaz/1.0",
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`WATI ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text || "{}") as Record<string, unknown>;
}
/** WATI workspace (tenant) id, needed only by legacy v1 routes (voice notes). */
function tenant() {
  const t = process.env["WATI_TENANT_ID"] ?? "1056520";
  if (!/^\d+$/.test(t)) throw new Error("رقم حساب WATI غير صالح");
  return t;
}
async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
async function mustAdmin(sb: {
  rpc: (f: never, a?: never) => PromiseLike<{ data: unknown; error: unknown }>;
}) {
  const { data, error } = await sb.rpc("wa_ok" as never);
  if (error || data !== true) throw new Error("غير مصرح");
}

/** Pull from WATI: without conv → refresh the conversation list (30 latest); with conv → that chat's last 100 messages. */
export const waSync = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { conv?: string }) => {
    if (d.conv && !UUID.test(d.conv)) throw new Error("bad");
    return d;
  })
  .handler(async ({ data, context }) => {
    await mustAdmin(context.supabase as never);
    const a = await admin();
    if (!data.conv) {
      if (!inboxPolicy(process.env).history) return { conversations: 0, historicalImport: false };
      const j = await wati("/api/ext/v3/conversations?page_size=30&page_number=1");
      const list = (j["conversation_list"] as Record<string, unknown>[] | undefined) ?? [];
      for (const c of list) {
        if (c["channel_type"] && c["channel_type"] !== "whatsapp") continue;
        const r = await a.rpc(
          "_wa_pull_save" as never,
          {
            _conv: {
              id: c["id"],
              contact_name: c["contact_name"],
              last_updated: c["last_updated"],
            },
            _msgs: [],
          } as never,
        );
        if (r.error) throw new Error("تعذّر الحفظ");
      }
      // Historical event recovery is a separate reviewed operation, never an effect of opening this tab.
      return { conversations: list.length };
    }
    const ref = await context.supabase.rpc("wa_conv_ref" as never, { _conv: data.conv } as never);
    if (ref.error) throw new Error("غير مصرح");
    const conv = ref.data as unknown as { wati_conv_id: string };
    const j = await wati(
      `/api/ext/v3/conversations/${encodeURIComponent(conv.wati_conv_id)}/messages?page_size=100&page_number=1`,
    );
    const policy = inboxPolicy(process.env);
    const msgs = ((j["message_list"] as Record<string, unknown>[] | undefined) ?? []).filter(
      (m) =>
        (!m["event_type"] || m["event_type"] === "message") &&
        (policy.history || currentInboxMessage(m, policy)),
    );
    const r = await a.rpc(
      "_wa_pull_save" as never,
      { _conv: { id: conv.wati_conv_id }, _msgs: msgs } as never,
    );
    if (r.error) throw new Error("تعذّر الحفظ");
    return { messages: msgs.length };
  });

type Adm = Awaited<ReturnType<typeof admin>>;
/** WATI is the assignment source: pull assignee/team codes (conversations/query, last 90 days) + contact owner/team names. */
async function pullAssign(a: Adm, maxAgeSec: number) {
  const policy = inboxPolicy(process.env);
  let known: Set<string> | null = null;
  if (!policy.history) {
    const existing = await a
      .from("wa_conversations" as never)
      .select("wati_conv_id")
      .eq("org_id", policy.org);
    if (existing.error) throw new Error("تعذّر التحقق من محادثات المؤسسة");
    known = new Set(
      ((existing.data ?? []) as { wati_conv_id: string }[]).map((c) => c.wati_conv_id),
    );
    if (known.size === 0) return { skipped: true, reason: "waiting_for_new_messages" };
  }
  const age = (await a.rpc("_wa_assign_age" as never)) as { data: unknown };
  if (typeof age.data === "number" && age.data < maxAgeSec) return { skipped: true };
  try {
    const now = new Date();
    const from = new Date(now.getTime() - 90 * 864e5);
    const items: unknown[] = [];
    let cursor = "";
    for (let i = 0; i < 30; i++) {
      const j = await wati("/api/ext/v3/conversations/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          time_range: {
            from: from.toISOString(),
            to: new Date(now.getTime() + 864e5).toISOString(),
          },
          page: { size: 100, ...(cursor ? { cursor } : {}) },
          count: { mode: "none" },
          result_mode: "conversations",
        }),
      });
      for (const it of (j["items"] as Record<string, unknown>[] | undefined) ?? []) {
        if (known && !known.has(String(it["conversation_id"] ?? ""))) continue;
        const ch = it["channel"] as Record<string, unknown> | string | undefined;
        items.push({
          conversation_id: it["conversation_id"],
          contact_id: it["contact_id"],
          assignee_id: it["assignee_id"] ?? null,
          team_ids: it["team_ids"] ?? [],
          assignment: it["assignment"],
          status: it["status"],
          channel_type:
            typeof ch === "object" && ch
              ? (ch["type"] ?? ch["channel_type"] ?? "whatsapp")
              : "whatsapp",
        });
      }
      const pg = j["page"] as { has_more?: boolean; next_cursor?: string } | undefined;
      if (!pg?.has_more || !pg.next_cursor) break;
      cursor = pg.next_cursor;
    }
    const contacts: unknown[] = [];
    const contactIds = new Set(
      (items as { contact_id: unknown }[]).map((x) => String(x.contact_id ?? "")),
    );
    for (let pn = 1; pn <= 20; pn++) {
      const j = await wati(`/api/ext/v3/contacts?page_size=100&page_number=${pn}`);
      const list = (j["contact_list"] as Record<string, unknown>[] | undefined) ?? [];
      for (const c of list) {
        if (known && !contactIds.has(String(c["id"] ?? ""))) continue;
        const cp = (c["custom_params"] as { name: string; value: string }[] | undefined) ?? [];
        contacts.push({
          id: c["id"],
          wa_id: c["wa_id"],
          name: c["name"],
          owner: cp.find((x) => x.name === "contact_owner")?.value ?? null,
          teams: c["teams"] ?? [],
        });
      }
      if (list.length < 100) break;
    }
    // save in batches so one call never hits the database statement timeout
    let saved = 0,
      changed = 0;
    const B = 400;
    for (let i = 0; i < Math.max(items.length, contacts.length); i += B) {
      const r = await a.rpc(
        "_wa_assign_save" as never,
        {
          _items: items.slice(i, i + B),
          _contacts: contacts.slice(i, i + B),
        } as never,
      );
      if (r.error) throw new Error(r.error.message);
      const d = r.data as { saved: number; changed: number };
      saved += d.saved;
      changed += d.changed;
    }
    return { saved, changed };
  } catch (e) {
    const m = e instanceof Error ? e.message : "sync";
    await a.rpc("_wa_assign_fail" as never, { _err: m } as never);
    throw new Error(`تعذّرت مزامنة الإسناد من WATI: ${m.slice(0, 120)}`);
  }
}

/** Assignment sync: on tab open and periodically while it is open (throttled server-side to once per 30s). */
export const waSyncAssign = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { force?: boolean }) => d)
  .handler(async ({ data, context }) => {
    await mustAdmin(context.supabase as never);
    const a = await admin();
    const r = await pullAssign(a, data.force ? 5 : 30);
    if (!(r as { skipped?: boolean }).skipped) {
      try {
        await syncOperatorEmails(a);
      } catch {
        /* optional */
      }
    }
    return r;
  });

type SendIn = {
  conv: string;
  key: string;
  text?: string;
  reply?: string;
  file?: {
    name: string;
    mime: string;
    b64: string;
    caption?: string;
    voice?: boolean;
  };
};
export const waSend = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: SendIn) => {
    if (!UUID.test(d.conv) || !/^[\w-]{8,64}$/.test(d.key)) throw new Error("bad");
    if (d.reply && !UUID.test(d.reply)) throw new Error("bad");
    if (!d.file && !d.reply && !(d.text && d.text.trim() && d.text.length <= 4000))
      throw new Error("اختر ردًا معتمدًا");
    if (
      d.file &&
      (d.file.b64.length > Math.ceil((MAX_UP * 4) / 3) + 8 ||
        !d.file.name ||
        d.file.name.length > 200)
    )
      throw new Error("الملف أكبر من 5 ميغابايت");
    return d;
  })
  .handler(async ({ data, context }) => {
    const pre = await context.supabase.rpc("wa_conv_ref" as never, { _conv: data.conv } as never);
    if (pre.error) throw new Error("غير مصرح");
    const a = await admin();
    // re-verify the WATI assignment right before sending (owner access does not depend on it)
    if ((pre.data as unknown as { access: string }).access !== "owner") await pullAssign(a, 10);
    const ref = await context.supabase.rpc("wa_conv_ref" as never, { _conv: data.conv } as never);
    if (ref.error) throw new Error("لم تعد هذه المحادثة مسندة إليك في WATI");
    const conv = ref.data as unknown as {
      wati_conv_id: string;
      access: string;
    };
    const owner = conv.access === "owner";
    let file = data.file,
      outboundText = data.text;
    if (!owner) {
      if (data.file || !data.reply) throw new Error("الموظف يرسل ردًا نصيًا معتمدًا فقط");
      const [quick, me] = await Promise.all([
        context.supabase.rpc("wa_quick_list0" as never),
        context.supabase.rpc("wa_me" as never),
      ]);
      if (quick.error || me.error) throw new Error("تعذّر التحقق من الرد المعتمد");
      outboundText = staffQuickReply(
        quick.data,
        data.reply,
        (me.data as { name?: string | null } | null)?.name ?? null,
      );
      file = undefined;
    }
    const local = `wa-${data.key}`;
    const kind = file ? (file.mime.startsWith("image/") ? "image" : "document") : "text";
    const conv2 = ref.data as unknown as { wa_id: string };
    const cl = await a.rpc(
      "_wa_out_claim" as never,
      {
        _local: local,
        _conv: data.conv,
        _kind: kind,
        _body: file ? (file.caption ?? null) : outboundText,
        _file: file?.name ?? null,
        _user: context.userId,
      } as never,
    );
    if (cl.error) throw new Error("تعذّر حفظ الرسالة");
    const claim = cl.data as unknown as { claimed: boolean; status: string };
    if (!claim.claimed) return { status: claim.status, duplicate: true };
    let status = "accepted",
      wid: string | null = null,
      wamid: string | null = null,
      err: string | null = null;
    try {
      const c = cfg();
      let res: Response;
      if (file) {
        const fd = new FormData();
        fd.set("target", conv.wati_conv_id);
        if (file.caption) fd.set("caption", file.caption);
        const bin = Uint8Array.from(atob(file.b64), (ch) => ch.charCodeAt(0));
        fd.set(
          "file",
          new Blob([bin], { type: file.mime || "application/octet-stream" }),
          file.name,
        );
        if (file.voice) {
          // WATI documents voice notes only on the legacy v1 route (audio/ogg + voice=true)
          const fv = new FormData();
          fv.set("file", new Blob([bin], { type: "audio/ogg" }), file.name);
          res = await fetch(
            `${c.origin}/${tenant()}/api/v1/sendSessionFile/${encodeURIComponent(conv2.wa_id)}?voice=true`,
            {
              method: "POST",
              headers: { Authorization: c.auth, "User-Agent": "Rikaz/1.0" },
              body: fv,
              signal: AbortSignal.timeout(30_000),
            },
          );
        } else
          res = await fetch(`${c.origin}/api/ext/v3/conversations/messages/file`, {
            method: "POST",
            headers: { Authorization: c.auth, "User-Agent": "Rikaz/1.0" },
            body: fd,
            signal: AbortSignal.timeout(30_000),
          });
      } else {
        res = await fetch(`${c.origin}/api/ext/v3/conversations/messages/text`, {
          method: "POST",
          headers: {
            Authorization: c.auth,
            "User-Agent": "Rikaz/1.0",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            target: conv.wati_conv_id,
            text: outboundText,
          }),
          signal: AbortSignal.timeout(15_000),
        });
      }
      const text = await res.text().catch(() => "");
      if (!res.ok) {
        status = "failed";
        err = `WATI ${res.status}: ${text.slice(0, 200)}`;
      } else {
        const j = (() => {
          try {
            return JSON.parse(text) as Record<string, unknown>;
          } catch {
            return null;
          }
        })();
        const m = (j?.["message"] ?? j) as Record<string, unknown> | null;
        wid = (m?.["id"] as string | undefined) ?? null;
        wamid =
          (m?.["whatsapp_message_id"] as string | undefined) ??
          (m?.["whatsappMessageId"] as string | undefined) ??
          null;
        if (!wid && file?.voice) {
          if (j?.["result"] !== true) {
            status = "failed";
            err = `WATI: ${text.slice(0, 160)}`;
          }
        } else if (!wid) {
          status = "unknown";
          err = `no_id: ${text.slice(0, 160)}`;
        }
      }
    } catch (e) {
      status = "unknown";
      err = e instanceof Error ? e.message.slice(0, 160) : "network";
    }
    const r = await a.rpc(
      "_wa_out_result" as never,
      {
        _local: local,
        _status: status,
        _wati: wid,
        _wamid: wamid,
        _err: err,
      } as never,
    );
    if (r.error) console.error("wa out result", r.error.message);
    return { status, error: err };
  });

/** Downloads one attachment through WATI's documented route (GET /api/ext/v3/conversations/messages/file/{message_id}). */
export const waMedia = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { msg: string }) => {
    if (!UUID.test(d.msg)) throw new Error("bad");
    return d;
  })
  .handler(async ({ data, context }) => {
    const ref = await context.supabase.rpc("wa_media_ref" as never, { _msg: data.msg } as never);
    if (ref.error) throw new Error("غير مصرح");
    const m = ref.data as unknown as {
      wati_msg_id: string;
      file_name: string | null;
    };
    const c = cfg();
    const res = await fetch(
      `${c.origin}/api/ext/v3/conversations/messages/file/${encodeURIComponent(m.wati_msg_id)}`,
      {
        headers: { Authorization: c.auth, "User-Agent": "Rikaz/1.0" },
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!res.ok || !res.body)
      throw new Error(`WATI ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_DOWN) throw new Error("الملف أكبر من 16 ميغابايت");
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_DOWN) {
        await reader.cancel();
        throw new Error("الملف أكبر من 16 ميغابايت");
      }
      parts.push(value);
    }
    const buf = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      buf.set(p, o);
      o += p.byteLength;
    }
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000)
      bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return {
      mime: res.headers.get("content-type") ?? "application/octet-stream",
      name: m.file_name,
      b64: btoa(bin),
    };
  });

/** Contact attributes straight from WATI (read-only; GET /api/ext/v3/contacts/{target}). */
export const waContactAttrs = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { conv: string }) => {
    if (!UUID.test(d.conv)) throw new Error("bad");
    return d;
  })
  .handler(async ({ data, context }) => {
    const ref = await context.supabase.rpc("wa_conv_ref" as never, { _conv: data.conv } as never);
    if (ref.error) throw new Error("غير مصرح");
    const r = ref.data as unknown as { wa_id: string };
    try {
      const j = await wati(`/api/ext/v3/contacts/${encodeURIComponent(r.wa_id)}`);
      const hide = new Set(["name", "phone", "1", "2", "3", "contact_owner"]);
      const params = ((j["custom_params"] as { name: string; value: string }[] | undefined) ?? [])
        .filter((p) => p.value && !hide.has(p.name) && !/^\d+$/.test(p.name))
        .slice(0, 30);
      return {
        ok: true,
        source: j["source"] as string | null,
        status: j["contact_status"] as string | null,
        teams: (j["teams"] as string[] | undefined) ?? [],
        params,
      };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message.slice(0, 120) : "WATI",
      };
    }
  });

/** Tag on/off: saved in Rikaz first (wa_tag_set checks access), then pushed to WATI (which only accepts tags already defined there and cannot list them back). */
export const waTag = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { conv: string; name: string; on: boolean }) => {
    if (!UUID.test(d.conv) || !d.name?.trim() || d.name.length > 40) throw new Error("bad");
    return { ...d, name: d.name.trim() };
  })
  .handler(async ({ data, context }) => {
    const set = await context.supabase.rpc(
      "wa_tag_set" as never,
      { _conv: data.conv, _name: data.name, _on: data.on } as never,
    );
    if (set.error) throw new Error(set.error.message);
    const ref = await context.supabase.rpc("wa_conv_ref" as never, { _conv: data.conv } as never);
    if (ref.error) throw new Error("غير مصرح");
    const id = (ref.data as unknown as { wati_conv_id: string }).wati_conv_id;
    let ok = false,
      err: string | null = null;
    try {
      const c = cfg();
      const res = data.on
        ? await fetch(`${c.origin}/api/ext/v3/conversations/${encodeURIComponent(id)}/tags`, {
            method: "POST",
            headers: {
              Authorization: c.auth,
              "User-Agent": "Rikaz/1.0",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ tagName: data.name }),
            signal: AbortSignal.timeout(15_000),
          })
        : await fetch(
            `${c.origin}/api/ext/v3/conversations/${encodeURIComponent(id)}/tags/${encodeURIComponent(data.name)}`,
            {
              method: "DELETE",
              headers: { Authorization: c.auth, "User-Agent": "Rikaz/1.0" },
              signal: AbortSignal.timeout(15_000),
            },
          );
      const t = await res.text().catch(() => "");
      ok = res.ok && !/"added"\s*:\s*false/.test(t);
      if (!ok) err = `WATI ${res.status}: ${t.slice(0, 160)}`;
    } catch (e) {
      err = e instanceof Error ? e.message.slice(0, 160) : "network";
    }
    if (data.on)
      await (
        await admin()
      ).rpc(
        "_wa_tag_sync" as never,
        { _conv: data.conv, _name: data.name, _ok: ok, _err: err } as never,
      );
    return { ok, error: err };
  });

/**
 * Chat transfer (WATI stays the assignment source): wa_transfer_begin checks the caller's scope and records a pending row →
 * one WATI write (operator by email, or contact team set by name) → re-read the assignment from WATI → only a verified
 * match is "done". A WATI error is "failed" (assignment kept); a timeout or non-matching read is "unknown" and must be
 * verified (waTransferVerify) before any new transfer — never blindly retried.
 */
async function readAssign(job: Record<string, unknown>) {
  const kind = job["kind"] as string,
    code = job["code"] as string;
  const now = Date.now();
  const filters = kind === "operator" ? { assignee_ids: [code] } : { team_ids: [code] };
  let cursor = "";
  for (let i = 0; i < 10; i++) {
    const j = await wati("/api/ext/v3/conversations/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        time_range: {
          from: new Date(now - 365 * 864e5).toISOString(),
          to: new Date(now + 864e5).toISOString(),
        },
        filters,
        page: { size: 100, ...(cursor ? { cursor } : {}) },
        count: { mode: "none" },
        result_mode: "conversations",
      }),
    });
    for (const it of (j["items"] as Record<string, unknown>[] | undefined) ?? [])
      if (it["conversation_id"] === job["wati_conv_id"])
        return {
          assignee_id: (it["assignee_id"] as string | null) ?? null,
          team_ids: (it["team_ids"] as string[]) ?? [],
        };
    const pg = j["page"] as { has_more?: boolean; next_cursor?: string } | undefined;
    if (!pg?.has_more || !pg.next_cursor) break;
    cursor = pg.next_cursor;
  }
  return null;
}
/** WATI staff list (legacy v1, the only route that returns operator emails) → wa_operator_links.wati_email. */
async function syncOperatorEmails(a: Adm) {
  const j = await wati(`/${tenant()}/api/v1/operators`);
  const ops = ((j["result"] as Record<string, unknown>[] | undefined) ?? []).map((o) => ({
    id: o["id"],
    name: o["fullName"] ?? null,
    bot: !!o["isBot"],
    teams: o["teamIds"] ?? [],
    email: o["isBot"] ? null : (o["email"] ?? null),
  }));
  if (!ops.length) return; // never wipe links on an empty/odd answer
  await a.rpc("_wa_operator_emails" as never, { _ops: ops } as never);
}
async function verifyJob(a: Adm, id: string) {
  const jr = (await a.rpc("_wa_transfer_job" as never, { _id: id } as never)) as {
    data: unknown;
    error: unknown;
  };
  if (jr.error || !jr.data) throw new Error("تعذّر قراءة التحويل");
  const job = jr.data as unknown as Record<string, unknown>;
  let seen = null as { assignee_id: string | null; team_ids: string[] } | null;
  for (let i = 0; i < 3 && !seen; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500));
    seen = await readAssign(job);
  }
  const fin = (status: string, err: string | null) =>
    a.rpc(
      "_wa_transfer_finish" as never,
      { _id: id, _status: status, _error: err, _observed: seen } as never,
    );
  if (seen) {
    await fin("done", null);
    return { status: "done" };
  }
  // after 2 minutes WATI's current assignment is the settled answer: the transfer did not happen
  if (Date.now() - new Date(job["created_at"] as string).getTime() > 120_000) {
    await fin("failed", "لم يطبّق WATI التحويل؛ بقي الإسناد الفعلي كما هو");
    return {
      status: "failed",
      error: "لم يطبّق WATI التحويل؛ بقي الإسناد الفعلي كما هو",
    };
  }
  await fin("unknown", "لم يؤكد WATI الإسناد الجديد بعد");
  return { status: "unknown", error: "لم يؤكد WATI الإسناد الجديد بعد" };
}

export const waTransfer = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator(
    (d: {
      conv: string;
      school: string;
      kind: "operator" | "team";
      code: string;
      note?: string;
      key: string;
    }) => {
      if (
        !UUID.test(d.conv) ||
        !UUID.test(d.school) ||
        !/^[\w-]{8,64}$/.test(d.key) ||
        !/^[0-9a-f]{24}$/i.test(d.code) ||
        !["operator", "team"].includes(d.kind)
      )
        throw new Error("bad");
      if (d.note && d.note.length > 1000) throw new Error("الملاحظة طويلة");
      return d;
    },
  )
  .handler(async ({ data, context }) => {
    if (data.kind === "operator") {
      try {
        await syncOperatorEmails(await admin());
      } catch {
        /* keep stored emails */
      }
    }
    const b = await context.supabase.rpc(
      "wa_transfer_begin" as never,
      {
        _conv: data.conv,
        _school: data.school,
        _kind: data.kind,
        _code: data.code,
        _note: data.note ?? null,
        _key: data.key,
      } as never,
    );
    if (b.error) throw new Error((b.error as { message?: string }).message ?? "غير مصرح");
    const t = b.data as unknown as {
      id: string;
      repeat: boolean;
      status: string;
    };
    const a = await admin();
    if (t.repeat && t.status !== "pending") return { id: t.id, status: t.status };
    if (t.repeat) return { id: t.id, ...(await verifyJob(a, t.id)) };
    const job = (await a.rpc("_wa_transfer_job" as never, { _id: t.id } as never))
      .data as unknown as Record<string, unknown>;
    let reopened = false;
    try {
      const target = encodeURIComponent(job["wati_conv_id"] as string);
      const putOp = () =>
        wati(`/api/ext/v3/conversations/${target}/operator`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assignee_email: job["email"] }),
        });
      let res: Record<string, unknown>;
      if (data.kind === "operator") {
        try {
          res = await putOp();
        } catch (e) {
          // WATI refuses to assign a Solved ticket (code 5007): reopen it (a definite refusal, so one retry is safe), then assign.
          if (!/5007|ticket is Solved/i.test(e instanceof Error ? e.message : "")) throw e;
          try {
            await wati(`/api/ext/v3/conversations/${target}/status`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ new_status: "open" }),
            });
          } catch (e2) {
            throw new Error(
              `WATI 400: المحادثة مغلقة (محلولة) في WATI وتعذّر إعادة فتحها — ${(e2 instanceof Error ? e2.message : "").slice(0, 120)}`,
            );
          }
          reopened = true;
          res = await putOp();
        }
      } else
        res = await wati(`/api/ext/v3/contacts/teams`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target: job["wa_id"],
            teams: [job["team_name"]],
          }),
        });
      if (data.kind === "operator" && res["result"] === false) {
        await a.rpc(
          "_wa_transfer_finish" as never,
          {
            _id: t.id,
            _status: "failed",
            _error: "رفض WATI الإسناد",
            _observed: null,
          } as never,
        );
        return {
          id: t.id,
          status: "failed",
          error: "رفض WATI الإسناد (تحقّق من بريد الموظف في WATI)",
        };
      }
    } catch (e) {
      let msg = e instanceof Error ? e.message : String(e);
      if (/^WATI \d{3}/.test(msg)) {
        if (/5007|ticket is Solved/i.test(msg))
          msg = "المحادثة مغلقة (محلولة) في WATI، وWATI لا يسند المحادثات المغلقة";
        else if (reopened) msg = `أُعيد فتح المحادثة في WATI لكن رُفض الإسناد: ${msg}`;
        await a.rpc(
          "_wa_transfer_finish" as never,
          {
            _id: t.id,
            _status: "failed",
            _error: msg.slice(0, 300),
            _observed: null,
          } as never,
        );
        return { id: t.id, status: "failed", error: msg.slice(0, 300) };
      }
      // no answer: outcome unknown — verify, never resend
    }
    try {
      return { id: t.id, reopened, ...(await verifyJob(a, t.id)) };
    } catch {
      await a.rpc(
        "_wa_transfer_finish" as never,
        {
          _id: t.id,
          _status: "unknown",
          _error: "تعذّر التحقق من WATI",
          _observed: null,
        } as never,
      );
      return { id: t.id, status: "unknown", error: "تعذّر التحقق من WATI" };
    }
  });

/** Re-check an unresolved transfer against WATI (actor or anyone with access to the chat). */
export const waTransferVerify = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { id: string }) => {
    if (!UUID.test(d.id)) throw new Error("bad");
    return d;
  })
  .handler(async ({ data, context }) => {
    const g = await context.supabase.rpc("wa_transfer_get" as never, { _id: data.id } as never);
    if (g.error) throw new Error("غير مصرح");
    const st = (g.data as unknown as { status: string }).status;
    if (st === "done" || st === "failed") return { status: st };
    return await verifyJob(await admin(), data.id);
  });

/**
 * Approved templates and WATI chatbots (wa_actions). Rights: wa_act_caps / wa_act_begin (owner, or chat access + wa_inbox.send_template /
 * run_bot on the chat's branch). Templates are re-read from WATI at send time (approved, not authentication, exact variable names);
 * one WATI call per client key; a timeout or a missing recipient result is "unknown" and is never retried automatically.
 */
async function liveTemplates() {
  const out: WaTpl[] = [];
  for (let pn = 1; pn <= 5; pn++) {
    const j = await wati(`/api/ext/v3/messageTemplates?page_size=100&page_number=${pn}`);
    const list = (j["templates"] as Record<string, unknown>[] | undefined) ?? [];
    for (const r of list) {
      const t = waTplFromWati(r);
      if (t) out.push(t);
    }
    if (list.length < 100) break;
  }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}
async function caps(sb: unknown, conv: string) {
  const r = await (
    sb as {
      rpc: (f: never, a: never) => PromiseLike<{ data: unknown; error: unknown }>;
    }
  ).rpc("wa_act_caps" as never, { _conv: conv } as never);
  if (r.error) throw new Error("غير مصرح");
  return r.data as {
    template: boolean;
    bot: boolean;
    contact_name?: string | null;
    bot_branch?: string | null;
  };
}
async function begin(
  sb: unknown,
  a: {
    conv: string;
    kind: "template" | "bot";
    ref: string;
    label: string;
    params: unknown;
    key: string;
  },
) {
  const r = await (
    sb as {
      rpc: (
        f: never,
        a: never,
      ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
    }
  ).rpc(
    "wa_act_begin" as never,
    {
      _conv: a.conv,
      _kind: a.kind,
      _ref: a.ref,
      _label: a.label,
      _params: a.params,
      _key: a.key,
    } as never,
  );
  if (r.error) throw new Error(r.error.message ?? "غير مصرح");
  return r.data as {
    id: string;
    repeat: boolean;
    status: string;
    error?: string;
  };
}
/** Non-owners: re-read the WATI assignment first so a chat transferred away cannot be acted on. */
async function freshAccess(sb: unknown, conv: string): Promise<boolean> {
  const client = sb as {
    rpc: (f: never, a?: never) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  const pre = await client.rpc("wa_conv_ref" as never, { _conv: conv } as never);
  if (pre.error) throw new Error("غير مصرح");
  const owner = (pre.data as { access: string }).access === "owner";
  if (owner) return true;
  await pullAssign(await admin(), 10);
  const fresh = await client.rpc("wa_conv_ref" as never, { _conv: conv } as never);
  if (fresh.error) throw new Error("لم تعد هذه المحادثة مسندة إليك في WATI");
  return (fresh.data as { access: string }).access === "owner";
}

export const waTemplates = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { conv: string }) => {
    if (!UUID.test(d.conv)) throw new Error("bad");
    return d;
  })
  .handler(async ({ data, context }) => {
    if (!(await caps(context.supabase, data.conv)).template)
      throw new Error("لا تملك صلاحية «إرسال قوالب واتساب» لهذه المحادثة");
    try {
      return { ok: true as const, templates: await liveTemplates() };
    } catch (e) {
      return {
        ok: false as const,
        templates: [] as WaTpl[],
        error: e instanceof Error ? e.message.slice(0, 160) : "WATI",
      };
    }
  });

export const waSendTemplate = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator(
    (d: { conv: string; key: string; name: string; values?: Record<string, string> }) => {
      if (!UUID.test(d.conv) || !/^[\w-]{8,64}$/.test(d.key) || !/^[\w.-]{1,200}$/.test(d.name))
        throw new Error("bad");
      const values = d.values ?? {};
      if (typeof values !== "object" || !values || Object.keys(values).length > 40)
        throw new Error("bad");
      return { ...d, values };
    },
  )
  .handler(async ({ data, context }) => {
    const owner = await freshAccess(context.supabase, data.conv);
    const actionCaps = await caps(context.supabase, data.conv);
    const tpl = (await liveTemplates()).find((t) => t.name === data.name);
    if (!tpl) throw new Error("القالب غير متاح للإرسال (غير معتمد في WATI أو قالب مصادقة)");
    const vals = waTemplateValues(owner, tpl, data.values, {
      name: actionCaps.contact_name ?? null,
      branch: actionCaps.bot_branch ?? null,
    });
    const bad = waTplCheck(tpl, vals);
    if (bad) throw new Error(bad);
    const params = tpl.vars.map((v) => ({
      name: v.name,
      value: vals[v.name]!,
    }));
    const b = await begin(context.supabase, {
      conv: data.conv,
      kind: "template",
      ref: tpl.name,
      label: `${tpl.name}${tpl.language ? ` (${tpl.language})` : ""}`,
      params,
      key: data.key,
    });
    if (b.repeat)
      return {
        id: b.id,
        status: b.status,
        error: b.error ?? null,
        duplicate: true,
      };
    const a = await admin();
    const job = (await a.rpc("_wa_act_job" as never, { _id: b.id } as never)).data as unknown as {
      wa_id: string;
      key: string;
    };
    let status = "unknown",
      err: string | null = null,
      ref: string | null = null;
    try {
      const res = await wati("/api/ext/v3/messageTemplates/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_name: tpl.name,
          broadcast_name: `rikaz-inbox-${job.key.slice(0, 8)}`,
          recipients: [
            {
              target: job.wa_id,
              local_message_id: job.key,
              ...(params.length ? { custom_params: params } : {}),
            },
          ],
        }),
      });
      ref = (res["broadcast_id"] as string | undefined) ?? null;
      const rec = ((res["recipients"] as Record<string, unknown>[] | undefined) ?? []).find(
        (r) =>
          r["local_message_id"] === job.key ||
          r["target"] === job.wa_id ||
          r["phone_number"] === job.wa_id,
      );
      const errs = (rec?.["errors"] as string[] | undefined) ?? [];
      if (res["success"] === false) {
        status = "failed";
        err = `WATI: ${String(res["error"] ?? "رفض الإرسال").slice(0, 200)}`;
      } else if (!rec) {
        status = "unknown";
        err = "لم يُرجع WATI نتيجة لهذا الرقم";
      } else if (errs.length) {
        status = "failed";
        err = `WATI: ${errs.join("، ").slice(0, 200)}`;
      } else status = "accepted";
    } catch (e) {
      const m = e instanceof Error ? e.message : "network";
      if (/^WATI 4\d\d/.test(m)) {
        status = "failed";
        err = m.slice(0, 200);
      } else {
        status = "unknown";
        err = m.slice(0, 160);
      }
    }
    await a.rpc(
      "_wa_act_finish" as never,
      { _id: b.id, _status: status, _error: err, _wati_ref: ref } as never,
    );
    return { id: b.id, status, error: err, duplicate: false };
  });

export const waBots = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { conv: string }) => {
    if (!UUID.test(d.conv)) throw new Error("bad");
    return d;
  })
  .handler(async ({ data, context }) => {
    if (!(await caps(context.supabase, data.conv)).bot)
      throw new Error("لا تملك صلاحية «تشغيل بوت واتساب» لهذه المحادثة");
    try {
      const j = await wati("/api/ext/v3/chatbots?page_size=100&page_number=1");
      const bots = ((j["chatbot_list"] as Record<string, unknown>[] | undefined) ?? []).map(
        (b) => ({
          id: String(b["id"]),
          name: String(b["name"] ?? b["id"]),
        }),
      );
      return { ok: true as const, bots };
    } catch (e) {
      return {
        ok: false as const,
        bots: [] as { id: string; name: string }[],
        error: e instanceof Error ? e.message.slice(0, 160) : "WATI",
      };
    }
  });

export const waRunBot = createServerFn({ method: "POST" })
  .middleware([requireWatiInboxAuth])
  .inputValidator((d: { conv: string; key: string; bot: string }) => {
    if (!UUID.test(d.conv) || !/^[\w-]{8,64}$/.test(d.key) || !/^[0-9a-f]{24}$/i.test(d.bot))
      throw new Error("bad");
    return d;
  })
  .handler(async ({ data, context }) => {
    await freshAccess(context.supabase, data.conv);
    const list =
      ((await wati("/api/ext/v3/chatbots?page_size=100&page_number=1"))["chatbot_list"] as
        Record<string, unknown>[] | undefined) ?? [];
    const bot = list.find((b) => b["id"] === data.bot);
    if (!bot) throw new Error("البوت غير موجود في WATI");
    const b = await begin(context.supabase, {
      conv: data.conv,
      kind: "bot",
      ref: data.bot,
      label: String(bot["name"] ?? data.bot),
      params: [],
      key: data.key,
    });
    if (b.repeat)
      return {
        id: b.id,
        status: b.status,
        error: b.error ?? null,
        duplicate: true,
      };
    const a = await admin();
    const job = (await a.rpc("_wa_act_job" as never, { _id: b.id } as never)).data as unknown as {
      wa_id: string;
    };
    let status = "unknown",
      err: string | null = null;
    try {
      // v3 POST chatbots/start answers 6002 «Start Chatbot Failed» for every bot on this account; the legacy v1 route
      // (query params whatsappNumber + chatbotId) is the one that starts it (verified on the test chat, Nov 11 2026).
      const res = await wati(
        `/${tenant()}/api/v1/chatbots/start?whatsappNumber=${encodeURIComponent(job.wa_id)}&chatbotId=${encodeURIComponent(data.bot)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      if (res["result"] === true) status = "accepted";
      else {
        status = "failed";
        err = "رفض WATI تشغيل البوت";
      }
    } catch (e) {
      const m = e instanceof Error ? e.message : "network";
      if (/^WATI 4\d\d/.test(m)) {
        status = "failed";
        err = m.slice(0, 200);
      } else {
        status = "unknown";
        err = m.slice(0, 160);
      }
    }
    await a.rpc(
      "_wa_act_finish" as never,
      { _id: b.id, _status: status, _error: err, _wati_ref: null } as never,
    );
    // what WATI did right after the start (the bot's own steps may end, close or block the chat)
    const events: string[] = [];
    if (status === "accepted") {
      const since = Date.now() - 5_000;
      await new Promise((r) => setTimeout(r, 3_000));
      try {
        const conv = (job as unknown as { wati_conv_id: string }).wati_conv_id;
        const j = await wati(
          `/api/ext/v3/conversations/${encodeURIComponent(conv)}/messages?page_size=15&page_number=1`,
        );
        for (const m of (j["message_list"] as Record<string, unknown>[] | undefined) ?? []) {
          const at = Date.parse(String(m["created"] ?? ""));
          if (!(at >= since)) continue;
          const t = String(m["text"] ?? m["event_description"] ?? "");
          if (/blocked by/i.test(t)) events.push("blocked");
          else if (/Ended: Chatbot/i.test(t)) events.push("ended");
          else if (/closed by|status has been set as Solved/i.test(t)) events.push("closed");
          else if (m["event_type"] === "message" && m["owner"]) events.push("sent");
        }
      } catch {
        /* informational only */
      }
      try {
        await pullAssign(a, 0);
      } catch {
        /* shown on next sync */
      }
    }
    return {
      id: b.id,
      status,
      error: err,
      duplicate: false,
      events: [...new Set(events)],
    };
  });
