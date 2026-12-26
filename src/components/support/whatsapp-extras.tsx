import { useWaScope } from "./use-wa-scope";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TransferBox } from "./whatsapp-transfer";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Copy,
  Lock,
  Mic,
  MessageSquareText,
  Paperclip,
  Plus,
  Send,
  Square,
  StickyNote,
  Tag,
  X,
  Zap,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { waContactAttrs, waTag } from "@/lib/wa-inbox.functions";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { fillOperator } from "@/lib/wa-placeholders";
import { tr } from "@/i18n";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
import { waWhen as when } from "@/lib/wa-time";
const rpc = async (fn: string, args?: Record<string, unknown>) => {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw r.error;
  return r.data as Row;
};
const RikazOnly = () => (
  <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 text-[10px] text-muted-foreground">
    <Lock className="size-3" />
    {tr("ws24.whatsappextr.1345")}
  </span>
);

/** Side card: WATI contact data + Rikaz links, all filtered server-side (wa_contact_card / waContactAttrs re-check access). */
export function ContactCard({ conv }: { conv: string }) {
  const waScope = useWaScope();
  const qc = useQueryClient();
  const card = useQuery({
    queryKey: ["wa-card", conv, waScope],
    queryFn: () => rpc("wa_contact_card", { _conv: conv }),
  });
  const attrsFn = useServerFn(waContactAttrs);
  const tagFn = useServerFn(waTag);
  const attrs = useQuery({
    queryKey: ["wa-attrs", conv, waScope],
    queryFn: () => attrsFn({ data: { conv } }),
    staleTime: 300_000,
  });
  const [tag, setTag] = useState("");
  const defs = useQuery({
    queryKey: ["wa-tagdefs", conv, waScope],
    queryFn: () => rpc("wa_tag_defs_for", { _conv: conv }) as Promise<Row[]>,
  });
  const own = useQuery({
    queryKey: ["wa-tagorg", conv, waScope],
    queryFn: () => rpc("wa_tag_org", { _conv: conv }) as Promise<string>,
  });
  const [newDef, setNewDef] = useState("");
  const manage = async (fn: string, args: Record<string, unknown>) => {
    try {
      await rpc(fn, { _org: own.data, ...args });
      setNewDef("");
      void defs.refetch();
      void qc.invalidateQueries({ queryKey: ["wa-card", conv] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const toggle = async (name: string, on: boolean) => {
    try {
      const r = await tagFn({ data: { conv, name, on } });
      if (on && !r.ok) toast.warning(tr("ws24.whatsappextr.1307"));
      setTag("");
    } catch (e) {
      toast.error((e as Error).message);
    }
    void qc.invalidateQueries({ queryKey: ["wa-card", conv] });
  };
  if (card.isLoading)
    return <aside className="rounded-lg border bg-card p-3 text-sm text-muted-foreground">…</aside>;
  if (card.error) return null;
  const c = card.data;
  const a = attrs.data as Row;
  const Sec = ({
    t,
    children,
    extra,
  }: {
    t: string;
    children: React.ReactNode;
    extra?: React.ReactNode;
  }) => (
    <section className="space-y-1.5 border-b p-3 last:border-0">
      <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
        {t}
        {extra}
      </div>
      {children}
    </section>
  );
  const Line = ({ k, v }: { k: string; v: React.ReactNode }) => (
    <div className="flex justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className="text-start font-medium">{v || "—"}</span>
    </div>
  );
  return (
    <aside
      className="max-h-[78vh] overflow-y-auto rounded-lg border bg-card"
      aria-label={tr("ws24.whatsappextr.1308")}
    >
      <Sec
        t={tr("ws24.whatsappextr.1309")}
        extra={<span className="text-[10px] font-normal">{tr("ws24.whatsappextr.1346")}</span>}
      >
        <p className="font-semibold">{c.name || tr("ws24.whatsappextr.1310")}</p>
        <div className="flex items-center justify-between text-sm">
          <span dir="ltr">+{c.phone}</span>
          <button
            className="text-muted-foreground hover:text-primary"
            aria-label={tr("ws24.whatsappextr.1311")}
            onClick={() => {
              void navigator.clipboard.writeText(`+${c.phone}`);
              toast.success(tr("ws24.whatsappextr.1312"));
            }}
          >
            <Copy className="size-4" />
          </button>
        </div>
        {a?.ok && a.source && <Line k={tr("ws24.panels.216")} v={a.source} />}
      </Sec>
      <Sec
        t={tr("ws24.whatsappextr.1313")}
        extra={<span className="text-[10px] font-normal">{tr("ws24.whatsappextr.1346")}</span>}
      >
        <Line
          k={tr("ws24.calls.667")}
          v={
            c.assignee?.name ??
            (c.assignee_code ? tr("ws24.whatsappextr.1314") : tr("ws24.whatsappacti.1279"))
          }
        />
        <Line k={tr("ws24.whatsappextr.1315")} v={c.contact_owner} />
        <Line k={tr("ws24.calls.666")} v={(c.branches ?? []).join(tr("ws24.panels.201"))} />
        <Line
          k={tr("ws24.whatsappextr.1316")}
          v={(a?.ok ? a.teams : (c.contact_teams ?? [])).join(tr("ws24.panels.201"))}
        />
      </Sec>
      <TransferBox conv={conv} />
      {c.students?.length > 0 && (
        <Sec t={tr("ws24.whatsappextr.1317")}>
          <ul className="space-y-1 text-sm">
            {c.students.map((s: Row) => (
              <li key={s.id}>
                {s.name}
                <span className="block text-xs text-muted-foreground">
                  {s.school}
                  {s.relationship ? ` · ${s.relationship}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Sec>
      )}
      {Array.isArray(c.tickets) && (
        <Sec t={tr("ws24.whatsappextr.1318")}>
          {!c.tickets.length ? (
            <p className="text-xs text-muted-foreground">{tr("ws24.whatsappextr.1347")}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {c.tickets.map((t: Row) => (
                <li key={t.id}>
                  <bdi dir="ltr" className="text-xs">
                    {t.ref}
                  </bdi>{" "}
                  {t.title}
                </li>
              ))}
            </ul>
          )}
        </Sec>
      )}
      {a?.ok && a.params?.length > 0 && (
        <Sec
          t={tr("ws24.whatsappextr.1319")}
          extra={<span className="text-[10px] font-normal">{tr("ws24.whatsappextr.1348")}</span>}
        >
          {a.params.map((p: Row) => (
            <Line key={p.name} k={p.name} v={p.value} />
          ))}
        </Sec>
      )}
      <Sec
        t={tr("ws24.whatsappextr.1320")}
        extra={<span className="text-[10px] font-normal">{tr("ws24.whatsappextr.1349")}</span>}
      >
        <div className="flex flex-wrap gap-1">
          {(c.tags ?? []).map((t: Row) => (
            <span
              key={t.name}
              title={
                t.sync === "ok"
                  ? tr("ws24.whatsappextr.1321")
                  : t.sync === "failed"
                    ? tr("ws24.whatsappextr.1322", { v0: t.error ?? "" })
                    : tr("ws24.whatsappextr.1323")
              }
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${t.sync === "ok" ? "border-primary/40 bg-primary/10" : "border-dashed"}`}
            >
              <Tag className="size-3" />
              {t.name}
              {t.sync !== "ok" && <Lock className="size-3 text-muted-foreground" />}
              <button
                aria-label={tr("ws24.whatsappextr.1324", { name: t.name })}
                onClick={() => void toggle(t.name, false)}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
        <form
          className="flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (tag) void toggle(tag, true);
          }}
        >
          <select
            aria-label={tr("ws24.whatsappextr.1325")}
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            className={`${selectCls} h-8 flex-1`}
          >
            <option value="">{tr("ws24.whatsappextr.1350")}</option>
            {(defs.data ?? [])
              .filter((d: Row) => !(c.tags ?? []).some((t: Row) => t.name === d.name))
              .map((d: Row) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
          </select>
          <Button size="sm" type="submit" variant="outline" disabled={!tag}>
            <Plus className="size-4" />
          </Button>
        </form>
        {defs.data?.length === 0 && (
          <p className="text-[10px] text-muted-foreground">{tr("ws24.whatsappextr.1351")}</p>
        )}
        <ManageDefs
          conv={conv}
          defs={defs.data ?? []}
          manage={manage}
          newDef={newDef}
          setNewDef={setNewDef}
        />
        <p className="text-[10px] text-muted-foreground">{tr("ws24.whatsappextr.1352")}</p>
      </Sec>
      <Sec t={tr("ws24.whatsappextr.1326")} extra={<RikazOnly />}>
        {!c.notes?.length ? (
          <p className="text-xs text-muted-foreground">{tr("ws24.whatsappextr.1353")}</p>
        ) : (
          <ul className="space-y-2">
            {c.notes.map((n: Row) => (
              <li
                key={n.id}
                className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm"
              >
                <p className="whitespace-pre-wrap">{n.body}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {n.by} · {when(n.at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Sec>
    </aside>
  );
}

type SendFile = {
  name: string;
  mime: string;
  b64: string;
  caption?: string;
  voice?: boolean;
};
const toB64 = async (b: Blob) => {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000)
    s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
};
const VOICE_MIME = () =>
  typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.("audio/ogg;codecs=opus")
    ? "audio/ogg;codecs=opus"
    : null;

/** Composer with two clearly separate modes: «رد واتساب» (goes to the customer) and «ملاحظة داخلية» (Rikaz only, never sent). */
export function Composer({
  conv,
  sending,
  onSend,
  owner,
}: {
  conv: string;
  sending: boolean;
  owner: boolean;
  onSend: (p: { text?: string; reply?: string; file?: SendFile }) => Promise<boolean>;
}) {
  const waScope = useWaScope();
  const qc = useQueryClient();
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [text, setText] = useState("");
  const [selectedReply, setSelectedReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(false);
  const [manage, setManage] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const quick = useQuery({
    queryKey: ["wa-quick", waScope],
    queryFn: () => rpc("wa_quick_list0"),
  });
  const me = useQuery({ queryKey: ["wa-me", waScope], queryFn: () => rpc("wa_me") });
  const myName = (me.data?.name as string | undefined) ?? null;
  const rec = useRef<{ r: MediaRecorder; chunks: Blob[]; t0: number } | null>(null);
  const [recSec, setRecSec] = useState<number | null>(null);
  useEffect(() => {
    if (recSec === null) return;
    const i = setInterval(
      () => setRecSec(Math.round((Date.now() - (rec.current?.t0 ?? Date.now())) / 1000)),
      500,
    );
    return () => clearInterval(i);
  }, [recSec !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const sendText = async () => {
    const body = text.trim();
    if (!body) return;
    if (mode === "note") {
      setBusy(true);
      try {
        await rpc("wa_note_add", { _conv: conv, _body: body });
        setText("");
        toast.success(tr("ws24.whatsappextr.1327"));
        void qc.invalidateQueries({ queryKey: ["wa-card", conv] });
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (await onSend(owner ? { text: fillOperator(body, myName) } : { reply: selectedReply })) {
      setText("");
      setSelectedReply("");
    }
  };
  const sendFile = async (f: File) => {
    if (f.size > 5 * 1024 * 1024) {
      toast.error(tr("ws24.whatsappextr.1328"));
      return;
    }
    const body = text.trim();
    if (
      await onSend({
        file: {
          name: f.name,
          mime: f.type || "application/octet-stream",
          b64: await toB64(f),
          ...(body ? { caption: body } : {}),
        },
      })
    )
      setText("");
  };
  const startRec = async () => {
    const mime = VOICE_MIME();
    if (!mime) {
      toast.error(tr("ws24.whatsappextr.1329"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream, { mimeType: mime });
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.start();
      rec.current = { r, chunks, t0: Date.now() };
      setRecSec(0);
    } catch {
      toast.error(tr("ws24.whatsappextr.1330"));
    }
  };
  const stopRec = (send: boolean) => {
    const cur = rec.current;
    if (!cur) return;
    cur.r.onstop = async () => {
      cur.r.stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      setRecSec(null);
      if (!send) return;
      const blob = new Blob(cur.chunks, { type: "audio/ogg" });
      if (blob.size > 5 * 1024 * 1024) {
        toast.error(tr("ws24.whatsappextr.1331"));
        return;
      }
      await onSend({
        file: {
          name: `voice-${Date.now()}.ogg`,
          mime: "audio/ogg",
          b64: await toB64(blob),
          voice: true,
        },
      });
    };
    cur.r.stop();
  };
  const note = mode === "note";
  const list: Row[] = (quick.data ?? []).filter((q: Row) => q.is_active);
  return (
    <div className={`border-t p-2 ${note ? "bg-warning/10" : ""}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          className="inline-flex shrink-0 whitespace-nowrap rounded-md border bg-background p-0.5 text-sm"
        >
          <button
            role="tab"
            aria-selected={!note}
            onClick={() => setMode("reply")}
            className={`flex items-center gap-1 rounded px-3 py-1 ${!note ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
          >
            <MessageSquareText className="size-4" />
            {tr("ws24.whatsappextr.1354")}
          </button>
          <button
            role="tab"
            aria-selected={note}
            onClick={() => setMode("note")}
            className={`flex items-center gap-1 rounded px-3 py-1 ${note ? "bg-warning text-warning-foreground" : "text-muted-foreground"}`}
          >
            <StickyNote className="size-4" />
            {tr("ws24.whatsappextr.1355")}
          </button>
        </div>
        <span className="text-xs text-muted-foreground">
          {note
            ? tr("ws24.whatsappextr.1332")
            : owner
              ? tr("ws24.whatsappextr.1333")
              : "يرسل الموظف ردودًا نصية اعتمدها مدير النظام فقط"}
        </span>
      </div>
      {qr && !note && (
        <div className="mb-2 max-h-48 overflow-y-auto rounded-md border bg-background">
          <div className="flex items-center justify-between border-b px-2 py-1 text-xs">
            <span className="flex items-center gap-1 font-bold">
              {tr("ws24.whatsappextr.1336")} <RikazOnly />
            </span>
            {owner && (
              <button className="text-primary" onClick={() => setManage(true)}>
                {tr("ws24.whatsappextr.1356")}
              </button>
            )}
          </div>
          {!list.length ? (
            <p className="p-2 text-xs text-muted-foreground">
              {tr("ws24.whatsappextr.1357")}
              {owner ? tr("ws24.whatsappextr.1334") : "."}
            </p>
          ) : (
            list.map((q) => (
              <button
                key={q.id}
                onClick={() => {
                  setText(fillOperator(q.body, myName));
                  setSelectedReply(owner ? "" : q.id);
                  setQr(false);
                }}
                className="block w-full border-b p-2 text-end text-sm last:border-0 hover:bg-muted"
              >
                <b>{q.title}</b>
                <span className="block truncate text-xs text-muted-foreground">{q.body}</span>
              </button>
            ))
          )}
        </div>
      )}
      {manage && (
        <QuickManage
          list={quick.data ?? []}
          onClose={() => {
            setManage(false);
            void qc.invalidateQueries({ queryKey: ["wa-quick"] });
          }}
        />
      )}
      {recSec !== null ? (
        <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm">
          <span className="size-2 animate-pulse rounded-full bg-destructive" />
          {tr("ws24.whatsappextr.1358")} {recSec} {tr("ws24.whatsappextr.1359")}
          <Button size="sm" variant="ghost" className="ms-auto" onClick={() => stopRec(false)}>
            {tr("ws24.keys.31")}
          </Button>
          <Button size="sm" onClick={() => stopRec(true)}>
            <Square className="size-4" />
            {tr("ws24.whatsappextr.1360")}
          </Button>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          {!note && (
            <>
              {owner && (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void sendFile(f);
                    }}
                  />
                  <Button
                    size="icon"
                    variant="outline"
                    disabled={sending}
                    onClick={() => fileRef.current?.click()}
                    aria-label={tr("ws24.support.1040")}
                  >
                    <Paperclip className="size-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    disabled={sending}
                    onClick={() => void startRec()}
                    aria-label={tr("ws24.whatsappextr.1335")}
                  >
                    <Mic className="size-4" />
                  </Button>
                </>
              )}
              <Button
                size="icon"
                variant={qr ? "secondary" : "outline"}
                onClick={() => setQr((x) => !x)}
                aria-label={tr("ws24.whatsappextr.1336")}
              >
                <Zap className="size-4" />
              </Button>
            </>
          )}
          <Textarea
            rows={2}
            value={text}
            readOnly={!owner && !note}
            onChange={(e) => {
              if (!owner && !note) return;
              setText(e.target.value);
              if (!note && e.target.value === "/") setQr(true);
            }}
            placeholder={
              note
                ? tr("ws24.whatsappextr.1337")
                : owner
                  ? tr("ws24.whatsappextr.1338")
                  : "اختر ردًا معتمدًا من قائمة الردود السريعة"
            }
            className={`flex-1 ${note ? "border-warning" : ""}`}
          />
          <Button
            disabled={sending || busy || !text.trim() || (!note && !owner && !selectedReply)}
            variant={note ? "secondary" : "default"}
            onClick={() => void sendText()}
          >
            {note ? (
              <>
                <StickyNote className="size-4" />
                {tr("ws24.handling.946")}
              </>
            ) : (
              <>
                <Send className="size-4" />
                {tr("ws24.whatsappextr.1361")}
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

function QuickManage({ list, onClose }: { list: Row[]; onClose: () => void }) {
  const [ed, setEd] = useState<Row | null>(null);
  const save = async () => {
    try {
      await rpc("wa_quick_save0", {
        _id: ed.id ?? null,
        _title: ed.title ?? "",
        _body: ed.body ?? "",
        _active: ed.is_active ?? true,
      });
      toast.success(tr("ws24.whatsappextr.1339"));
      setEd(null);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <div className="mb-2 space-y-2 rounded-md border bg-background p-2 text-sm">
      <div className="flex items-center justify-between">
        <b>{tr("ws24.whatsappextr.1362")}</b> <RikazOnly />
        <Button size="sm" variant="ghost" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>
      {ed ? (
        <div className="space-y-2">
          <Input
            placeholder={tr("ws24.platformnoti.583")}
            value={ed.title ?? ""}
            onChange={(e) => setEd({ ...ed, title: e.target.value })}
            maxLength={60}
          />
          <Textarea
            rows={3}
            placeholder={tr("ws24.whatsappextr.1340")}
            value={ed.body ?? ""}
            onChange={(e) => setEd({ ...ed, body: e.target.value })}
          />
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={ed.is_active ?? true}
              onChange={(e) => setEd({ ...ed, is_active: e.target.checked })}
            />
            {tr("ws24.whatsappextr.1363")}
          </label>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void save()}>
              {tr("ws24.panels.235")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEd(null)}>
              {tr("ws24.keys.31")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {list.map((q) => (
            <button
              key={q.id}
              onClick={() => setEd(q)}
              className="block w-full rounded border p-2 text-end hover:bg-muted"
            >
              <b>{q.title}</b>
              {!q.is_active && tr("ws24.whatsappextr.1341")}
              <span className="block truncate text-xs text-muted-foreground">{q.body}</span>
            </button>
          ))}
          <Button size="sm" variant="outline" onClick={() => setEd({ is_active: true })}>
            <Plus className="size-4" />
            {tr("ws24.whatsappextr.1364")}
          </Button>
        </>
      )}
    </div>
  );
}

/** Group-wide tag catalog editor: rendered only for the org owner (server re-checks in wa_tag_def_save/delete). */
function ManageDefs({
  conv,
  defs,
  manage,
  newDef,
  setNewDef,
}: {
  conv: string;
  defs: Row[];
  manage: (fn: string, a: Record<string, unknown>) => Promise<void>;
  newDef: string;
  setNewDef: (v: string) => void;
}) {
  const waScope = useWaScope();
  const caps = useQuery({
    queryKey: ["wa-tagcap", conv, waScope],
    queryFn: () => rpc("wa_tag_can_manage", { _conv: conv }) as Promise<boolean>,
  });
  if (!caps.data) return null;
  return (
    <details className="rounded-md border p-2 text-xs">
      <summary className="cursor-pointer font-medium">{tr("ws24.whatsappextr.1365")}</summary>
      <ul className="mt-2 space-y-1">
        {defs.map((d) => (
          <li key={d.id} className="flex items-center gap-1">
            <span className="flex-1">{d.name}</span>
            <button
              className="text-muted-foreground hover:text-primary"
              onClick={() => {
                void (async () => {
                  const nm = (
                    await askText(tr("ws24.whatsappextr.1342"), {
                      required: true,
                      initial: d.name,
                    })
                  )?.trim();
                  if (nm && nm !== d.name)
                    await manage("wa_tag_def_save", { _id: d.id, _name: nm });
                })();
              }}
            >
              {tr("ws24.keys.27")}
            </button>
            <button
              className="text-destructive"
              onClick={() =>
                void (async () => {
                  if (
                    await ask(tr("ws24.whatsappextr.1343", { name: d.name }), {
                      destructive: true,
                    })
                  )
                    await manage("wa_tag_def_delete", { _id: d.id });
                })()
              }
            >
              {tr("ws24.hours.959")}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (newDef.trim()) void manage("wa_tag_def_save", { _id: null, _name: newDef.trim() });
        }}
      >
        <Input
          value={newDef}
          onChange={(e) => setNewDef(e.target.value)}
          maxLength={40}
          placeholder={tr("ws24.whatsappextr.1344")}
          className="h-8"
        />
        <Button size="sm" type="submit" variant="outline">
          {tr("ws24.panels.199")}
        </Button>
      </form>
    </details>
  );
}
