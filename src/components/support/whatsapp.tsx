import { useWaScope } from "./use-wa-scope";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Link2, Paperclip, RefreshCw, Search, Send } from "lucide-react";
import { selectCls } from "@/components/ui/native-select";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ask } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { waMedia, waSend, waSync, waSyncAssign } from "@/lib/wa-inbox.functions";
import { Composer, ContactCard } from "@/components/support/whatsapp-extras";
import { ActionBar } from "@/components/support/whatsapp-actions";
import { waInboxRuntime } from "@/lib/wati-inbox-status.functions";
import { tr } from "@/i18n";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
const ST: Record<string, string> = {
  get sending() {
    return tr("ws24.whatsapp.1387");
  },
  get accepted() {
    return tr("ws24.whatsappacti.1242");
  },
  get sent() {
    return tr("ws24.whatsapp.1388");
  },
  get delivered() {
    return tr("ws24.whatsapp.1389");
  },
  get read() {
    return tr("ws24.whatsapp.1390");
  },
  get replied() {
    return tr("ws24.whatsapp.1391");
  },
  get failed() {
    return tr("ws24.calls.650");
  },
  get unknown() {
    return tr("ws24.whatsapp.1392");
  },
  received: "",
};
const KIND: Record<string, string> = {
  get image() {
    return tr("ws24.whatsappacti.1247");
  },
  get document() {
    return tr("ws24.whatsappacti.1249");
  },
  get video() {
    return tr("ws24.whatsappacti.1248");
  },
  get audio() {
    return tr("ws24.whatsapp.1393");
  },
  get voice() {
    return tr("ws24.whatsapp.1394");
  },
  get sticker() {
    return tr("ws24.whatsapp.1395");
  },
};
import { waWhen as when } from "@/lib/wa-time";

/** «واتساب» tab: conversations visible per WATI assignment (owner = all; «محادثاتي» / «محادثات الفرع» by permission). The server filters. */
export function WhatsAppInbox() {
  const waScope = useWaScope();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const sync = useServerFn(waSync);
  const syncAssign = useServerFn(waSyncAssign);
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ["wa-me", waScope],
    queryFn: async () => {
      const r = await supabase.rpc("wa_me" as never);
      if (r.error) throw r.error;
      return r.data as Row;
    },
    refetchInterval: 30_000,
  });
  const runtimeFn = useServerFn(waInboxRuntime);
  const runtime = useQuery({
    queryKey: ["wa-runtime", waScope],
    enabled: !!me.data,
    queryFn: () => runtimeFn({ data: { orgId: waScope.orgId } }),
  });
  const boxes: { k: string; l: string }[] = me.data
    ? [
        ...(me.data.owner ? [{ k: "", l: tr("ws24.whatsapp.1396") }] : []),
        ...(me.data.owner || me.data.mine ? [{ k: "mine", l: tr("ws24.whatsapp.1397") }] : []),
        ...(me.data.owner || me.data.branch ? [{ k: "branch", l: tr("ws24.whatsapp.1398") }] : []),
        ...(me.data.owner ? [{ k: "unmapped", l: tr("ws24.whatsapp.1399") }] : []),
      ]
    : [];
  const [box, setBox] = useState<string | null>(null);
  const b = box ?? boxes[0]?.k ?? "";
  const list = useQuery({
    queryKey: ["wa-convs", q, b, waScope],
    enabled: !!me.data && runtime.data?.enabled === true,
    queryFn: async () => {
      const r = await supabase.rpc(
        "wa_conversations_list" as never,
        { _q: q || null, _box: b || null } as never,
      );
      if (r.error) throw r.error;
      return (r.data ?? []) as Row[];
    },
    refetchInterval: 30_000,
  });
  const [busy, setBusy] = useState(false);
  const refreshAll = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["wa-convs"] }),
      qc.invalidateQueries({ queryKey: ["wa-me"] }),
    ]);
  const pull = async (force = false) => {
    setBusy(true);
    try {
      await sync({ data: {} });
      await syncAssign({ data: { force } });
      await refreshAll();
    } catch (e) {
      toast.error((e as Error).message);
      await refreshAll();
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!runtime.data?.enabled) return;
    void pull();
    const t = setInterval(() => {
      void syncAssign({ data: {} })
        .then(refreshAll)
        .catch(() => void refreshAll());
    }, 60_000);
    return () => clearInterval(t);
  }, [runtime.data?.enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  if (me.isLoading) return <LoadingState />;
  if (me.error) return <ErrorState message={tr("ws24.whatsapp.1400")} />;
  if (runtime.isLoading) return <LoadingState />;
  if (runtime.error)
    return <ErrorState message={tr("ws24.whatsapp.1401")} onRetry={() => void runtime.refetch()} />;
  if (!runtime.data?.enabled)
    return <EmptyState title={tr("ws24.whatsapp.1402")} hint={tr("ws24.whatsapp.1403")} />;
  return (
    <div className="space-y-2">
      {!runtime.data.history && (
        <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
          {tr("ws24.whatsapp.1440")} {when(runtime.data.notBefore)} {tr("ws24.whatsapp.1441")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" className="flex flex-wrap gap-1">
          {boxes.map((x) => (
            <button
              key={x.k}
              role="tab"
              aria-selected={b === x.k}
              onClick={() => {
                setBox(x.k);
                setOpen(null);
              }}
              className={`rounded-full border px-3 py-1 text-sm ${b === x.k ? "border-primary bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              {x.l}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            {tr("ws24.whatsapp.1442")}{" "}
            {me.data.synced_at ? when(me.data.synced_at) : tr("ws24.calls.664")}
          </span>
          {me.data.sync_error && (
            <span className="text-destructive">
              (
              {/abort|timeout/i.test(String(me.data.sync_error))
                ? tr("ws24.whatsapp.1404")
                : String(me.data.sync_error).slice(0, 60)}
              )
            </span>
          )}
          {me.data.owner && (
            <Button size="sm" variant="outline" asChild>
              <Link to="/app/integrations" search={{ tab: "services", svc: "wati" }}>
                <Link2 className="size-4" /> {tr("w31.manage")}
              </Link>
            </Button>
          )}
        </div>
      </div>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="rounded-lg border bg-card">
          <div className="flex items-center gap-2 border-b p-2">
            <div className="relative flex-1">
              <Search className="absolute start-2 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={tr("ws24.whatsapp.1405")}
                className="ps-8"
              />
            </div>
            <Button
              size="icon"
              variant="outline"
              onClick={() => pull(true)}
              disabled={busy}
              aria-label={tr("ws24.whatsapp.1406")}
            >
              <RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} />
            </Button>
          </div>
          {list.isLoading ? (
            <LoadingState />
          ) : list.error ? (
            <ErrorState message={tr("ws24.whatsapp.1407")} onRetry={() => void list.refetch()} />
          ) : !list.data?.length ? (
            <EmptyState title={tr("ws24.whatsapp.1408")} />
          ) : (
            <ul className="max-h-[70vh] divide-y overflow-y-auto">
              {list.data.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => setOpen(c.id)}
                    className={`w-full p-3 text-end hover:bg-muted ${open === c.id ? "bg-muted" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">
                        {c.contact_name || c.wa_id || tr("ws24.whatsappextr.1310")}
                      </span>
                      {c.unread > 0 && (
                        <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">
                          {c.unread}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {c.last_text ?? ""}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                      <span>{when(c.last_at)}</span>
                      {c.mine && (
                        <span className="rounded bg-primary/10 px-1 text-primary">
                          {tr("ws24.whatsapp.1444")}
                        </span>
                      )}
                      {!c.mine && c.assignee_name && (
                        <span className="rounded bg-muted px-1">{c.assignee_name}</span>
                      )}
                      {(c.branches ?? []).map((n: string) => (
                        <span key={n} className="rounded bg-muted px-1">
                          {n}
                        </span>
                      ))}
                      {c.bot_branch && (
                        <span
                          className="rounded bg-accent px-1 text-accent-foreground"
                          title={tr("ws24.whatsapp.1409")}
                        >
                          {tr("ws24.whatsapp.1445")} {c.bot_branch}
                        </span>
                      )}
                      {c.unmapped_op && (
                        <span
                          className="rounded bg-destructive/10 px-1 text-destructive"
                          title={tr("ws24.whatsapp.1410", {
                            v0: c.assignee_code ?? "",
                          })}
                        >
                          {tr("ws24.whatsapp.1446")}
                        </span>
                      )}
                      {c.unmapped_team && (
                        <span
                          className="rounded bg-destructive/10 px-1 text-destructive"
                          title={tr("ws24.whatsapp.1411")}
                        >
                          {tr("ws24.whatsapp.1447")}
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {open ? (
          <Thread key={open} id={open} owner={!!me.data.owner} />
        ) : (
          <div className="rounded-lg border bg-card p-8">
            <EmptyState title={tr("ws24.whatsapp.1412")} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Owner-only page: WATI operator code → Rikaz employee, WATI team code → branch, with sample chats to verify before saving. */
/** WATI identity needed for «تحويل المحادثة»: operator email (assign) / exact team name (contact teams). Owner-only, audited. */
function WatiId({
  kind,
  code,
  cur,
  guess,
  onSaved,
}: {
  kind: "op" | "team";
  code: string;
  cur: string;
  guess: string;
  onSaved: () => void;
}) {
  const [v, setV] = useState(cur || guess);
  const save = async () => {
    const r =
      kind === "op"
        ? await supabase.rpc("wa_link_operator_email" as never, { _code: code, _email: v } as never)
        : await supabase.rpc("wa_link_team_name" as never, { _code: code, _name: v } as never);
    if (r.error) toast.error(r.error.message);
    else {
      toast.success(tr("ws24.whatsapp.1413"));
      onSaved();
    }
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <Input
        dir={kind === "op" ? "ltr" : undefined}
        value={v}
        onChange={(e) => setV(e.target.value)}
        className="h-8 text-xs"
        placeholder={kind === "op" ? tr("ws24.whatsapp.1414") : tr("ws24.whatsapp.1415")}
      />
      <Button
        size="sm"
        variant="outline"
        className="shrink-0"
        disabled={v.trim() === cur}
        onClick={() => void save()}
      >
        {tr("ws24.panels.235")}
      </Button>
    </div>
  );
}

export function WaLinks({ onBack }: { onBack?: () => void }) {
  const waScope = useWaScope();
  const qc = useQueryClient();
  const d = useQuery({
    queryKey: ["wa-codes", waScope],
    queryFn: async () => {
      const r = await supabase.rpc("wa_codes" as never);
      if (r.error) throw r.error;
      return r.data as Row;
    },
  });
  const [pick, setPick] = useState<Record<string, string>>({});
  const save = async (kind: "op" | "team", code: string, value: string, label?: string) => {
    const v = value || null;
    if (!v && !(await ask(tr("ws24.whatsapp.1416")))) return;
    const r =
      kind === "op"
        ? await supabase.rpc("wa_link_operator" as never, { _code: code, _user: v } as never)
        : await supabase.rpc(
            "wa_link_team" as never,
            { _code: code, _school: v, _label: label ?? null } as never,
          );
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    toast.success(tr("ws24.whatsapp.1417"));
    void qc.invalidateQueries({ queryKey: ["wa-codes"] });
  };
  if (d.isLoading) return <LoadingState />;
  if (d.error)
    return <ErrorState message={tr("ws24.whatsapp.1418")} onRetry={() => void d.refetch()} />;
  const hint = (arr: { n: string; k: number }[] | null) =>
    (arr ?? []).map((x) => `${x.n} (${x.k})`).join(tr("ws24.panels.201"));
  const Card = ({ c, kind }: { c: Row; kind: "op" | "team" }) => {
    const cur = kind === "op" ? (c.user_id ?? "") : c.central ? d.data.org_id : (c.school_id ?? "");
    const key = kind + c.code;
    const val = pick[key] ?? cur;
    return (
      <div className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">
              {kind === "op"
                ? c.is_bot
                  ? tr("ws24.whatsapp.1419")
                  : (c.wati_name ?? tr("ws24.whatsapp.1420"))
                : (c.wati_name ?? c.handoff?.[0]?.n ?? c.names?.[0]?.n ?? tr("ws24.whatsapp.1421"))}
            </div>
            <code className="block truncate text-[11px] text-muted-foreground" dir="ltr">
              {c.code}
            </code>
          </div>
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            {c.count} {tr("ws24.whatsapp.1448")}
          </span>
        </div>
        {kind === "op" && c.in_wati === false && (
          <div className="rounded bg-destructive/10 px-2 py-1 text-xs text-destructive">
            {tr("ws24.whatsapp.1449")}
          </div>
        )}
        {kind === "op" && c.is_bot && cur && (
          <div className="rounded bg-destructive/10 px-2 py-1 text-xs text-destructive">
            {tr("ws24.whatsapp.1450")}
          </div>
        )}
        <dl className="space-y-1 text-xs text-muted-foreground">
          {(c.samples ?? []).length > 0 && (
            <div className="line-clamp-2">
              <span className="text-foreground">{tr("ws24.whatsapp.1451")} </span>
              {c.samples.join(tr("ws24.panels.201"))}
            </div>
          )}
          {kind === "op" && c.owners?.length > 0 && (
            <div className="line-clamp-2">
              <span className="text-foreground">{tr("ws24.whatsapp.1452")} </span>
              {hint(c.owners)}
            </div>
          )}
          {kind === "op" && c.operators?.length > 0 && (
            <div className="line-clamp-2">
              <span className="text-foreground">{tr("ws24.whatsapp.1453")} </span>
              {hint(c.operators)}
            </div>
          )}
          {kind === "team" && c.handoff?.length > 0 && (
            <div className="line-clamp-2">
              <span className="text-foreground">{tr("ws24.whatsapp.1454")} </span>
              {hint(c.handoff)}
            </div>
          )}
          {kind === "team" && c.members?.length > 0 && (
            <div className="line-clamp-2">
              <span className="text-foreground">{tr("ws24.whatsapp.1455")} </span>
              {c.members.join(tr("ws24.panels.201"))}
            </div>
          )}
          {kind === "team" && c.names?.length > 0 && (
            <div className="line-clamp-2">
              <span className="text-foreground">{tr("ws24.whatsapp.1456")} </span>
              {hint(c.names)}
            </div>
          )}
        </dl>
        <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t pt-2">
          <select
            aria-label={tr("ws24.whatsapp.1422")}
            className={`${selectCls()} min-w-0 w-full`}
            value={val}
            onChange={(e) => setPick((p) => ({ ...p, [key]: e.target.value }))}
          >
            <option value="">{tr("ws24.calls.825")}</option>
            {kind === "op"
              ? d.data.staff.map((s: Row) => (
                  <option key={s.user_id} value={s.user_id}>
                    {s.name} — {s.school}
                  </option>
                ))
              : [
                  <option key="central" value={d.data.org_id}>
                    {tr("ws24.keys.16")}
                  </option>,
                  ...d.data.schools.map((s: Row) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  )),
                ]}
          </select>
          <Button
            size="sm"
            className="shrink-0"
            disabled={val === cur}
            onClick={() => save(kind, c.code, val, kind === "team" ? c.names?.[0]?.n : undefined)}
          >
            {tr("ws24.panels.235")}
          </Button>
        </div>
        {cur && (
          <div className="text-xs text-primary">
            {tr("ws24.whatsapp.1457")} {kind === "op" ? c.user_name : c.school_name}
          </div>
        )}
        {cur && kind === "op" && !c.is_bot && (
          <div className="text-xs text-muted-foreground">
            {c.email ? tr("ws24.whatsapp.1423") : tr("ws24.whatsapp.1424")}
          </div>
        )}
        {cur && kind === "team" && (
          <WatiId
            kind={kind}
            code={c.code}
            cur={c.wati_name ?? ""}
            guess={c.names?.[0]?.n ?? ""}
            onSaved={() => void qc.invalidateQueries({ queryKey: ["wa-codes"] })}
          />
        )}
      </div>
    );
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">{tr("ws24.whatsapp.1443")}</h2>
          <p className="text-sm text-muted-foreground">{tr("ws24.whatsapp.1458")}</p>
        </div>
        {onBack && (
          <Button variant="outline" onClick={onBack}>
            {tr("ws24.whatsapp.1459")}
          </Button>
        )}
      </div>
      <section className="space-y-2">
        <h3 className="font-semibold">{tr("ws24.whatsapp.1460")}</h3>
        {d.data.operators.length ? (
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {d.data.operators.map((c: Row) => (
              <Card key={c.code} c={c} kind="op" />
            ))}
          </div>
        ) : (
          <EmptyState title={tr("ws24.whatsapp.1425")} />
        )}
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold">{tr("ws24.whatsapp.1461")}</h3>
        {d.data.teams.length ? (
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {d.data.teams.map((c: Row) => (
              <Card key={c.code} c={c} kind="team" />
            ))}
          </div>
        ) : (
          <EmptyState title={tr("ws24.whatsapp.1426")} />
        )}
      </section>
      <BotBranches />
    </div>
  );
}

function Thread({ id, owner }: { id: string; owner: boolean }) {
  const waScope = useWaScope();
  const qc = useQueryClient();
  const sync = useServerFn(waSync);
  const send = useServerFn(waSend);
  const media = useServerFn(waMedia);
  const t = useQuery({
    queryKey: ["wa-msgs", id, waScope],
    queryFn: async () => {
      const r = await supabase.rpc("wa_messages_list" as never, { _conv: id } as never);
      if (r.error) throw r.error;
      return r.data as Row;
    },
    refetchInterval: 30_000,
  });
  useEffect(() => {
    void sync({ data: { conv: id } })
      .then(() => qc.invalidateQueries({ queryKey: ["wa-msgs", id] }))
      .catch((e: Error) => toast.error(tr("ws24.whatsapp.1427", { message: e.message })));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [t.data?.messages?.length]);
  const [sending, setSending] = useState(false);
  const doSend = async (p: {
    text?: string;
    reply?: string;
    file?: {
      name: string;
      mime: string;
      b64: string;
      caption?: string;
      voice?: boolean;
    };
  }) => {
    if (!t.data?.conversation?.window_open && !(await ask(tr("ws24.whatsapp.1428")))) return false;
    setSending(true);
    try {
      const r = await send({
        data: { conv: id, key: crypto.randomUUID(), ...p },
      });
      if (r.status === "failed") {
        toast.error(tr("ws24.whatsapp.1429", { v0: r.error ?? "" }));
        return false;
      }
      if (r.status === "unknown") {
        toast.warning(tr("ws24.whatsapp.1430"));
        return false;
      }
      toast.success(p.file?.voice ? tr("ws24.whatsapp.1431") : tr("ws24.whatsapp.1432"));
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setSending(false);
      void qc.invalidateQueries({ queryKey: ["wa-msgs", id] });
      void qc.invalidateQueries({ queryKey: ["wa-convs"] });
    }
  };
  const openMedia = async (m: Row) => {
    try {
      const r = await media({ data: { msg: m.id } });
      const bin = Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bin], { type: r.mime }));
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (t.isLoading) return <LoadingState />;
  if (t.error)
    return <ErrorState message={tr("ws24.whatsapp.1433")} onRetry={() => void t.refetch()} />;
  const c = t.data.conversation;
  const msgs: Row[] = t.data.messages;
  return (
    <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
      <div className="flex min-h-[60vh] min-w-0 flex-col rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b p-3">
          <div>
            <div className="font-semibold">{c.contact_name || c.wa_id}</div>
            {c.wa_id && (
              <div className="text-xs text-muted-foreground" dir="ltr">
                +{c.wa_id}
              </div>
            )}
          </div>
          {c.bot_branch && (
            <span
              className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground"
              title={tr("ws24.whatsapp.1434")}
            >
              {tr("ws24.whatsapp.1462")} {c.bot_branch}
            </span>
          )}
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${c.window_open ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
          >
            {c.window_open ? tr("ws24.whatsapp.1435") : tr("ws24.whatsapp.1436")}
          </span>
        </div>
        <div className="max-h-[60vh] flex-1 space-y-2 overflow-y-auto p-3">
          {msgs.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.direction === "out" ? "justify-start" : "justify-end"}`}
            >
              <div
                className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${m.direction === "out" ? "bg-primary/10" : "bg-muted"}`}
              >
                {m.kind !== "text" &&
                  KIND[m.kind] &&
                  (m.has_media ? (
                    <button
                      onClick={() => openMedia(m)}
                      className="mb-1 flex items-center gap-1 text-primary underline"
                    >
                      <Paperclip className="size-3" /> {tr("ws24.permtree.526")} {KIND[m.kind]}
                      {m.file_name ? ` — ${m.file_name}` : ""}
                    </button>
                  ) : (
                    <div className="mb-1 text-xs text-muted-foreground">
                      [{KIND[m.kind]}
                      {m.file_name ? ` — ${m.file_name}` : ""}]
                    </div>
                  ))}
                {m.choice && (
                  <div className="mb-1 text-[11px] text-muted-foreground">
                    {tr("ws24.whatsapp.1463")}
                  </div>
                )}
                {m.body ? (
                  <div className={`whitespace-pre-wrap ${m.choice ? "font-semibold" : ""}`}>
                    {m.body}
                  </div>
                ) : (
                  m.kind === "interactive" && (
                    <div className="text-xs text-muted-foreground">{tr("ws24.whatsapp.1464")}</div>
                  )
                )}
                <div className="mt-1 flex gap-2 text-[11px] text-muted-foreground">
                  <span>{when(m.at)}</span>
                  {m.direction === "out" && <span>{ST[m.status] ?? m.status}</span>}
                  {m.direction === "out" && m.operator_name && <span>{m.operator_name}</span>}
                </div>
                {m.error && <div className="mt-1 text-[11px] text-destructive">{m.error}</div>}
              </div>
            </div>
          ))}
          <div ref={end} />
        </div>
        <ActionBar conv={id} windowOpen={!!c.window_open} owner={owner} />
        <Composer conv={id} sending={sending} owner={owner} onSend={doSend} />
      </div>
      <ContactCard conv={id} />
    </div>
  );
}

/** Server gate mirror (wa_org_ok): owner of the linked org, or a wa_inbox mine/branch holder there. */
export function useWaOrgOk(orgId: string | null | undefined) {
  const waScope = useWaScope();
  return useQuery({
    queryKey: ["wa-org-ok", orgId, waScope],
    enabled: !!orgId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("wa_org_ok" as never, { _org: orgId } as never);
      if (error) return false;
      return data === true;
    },
  });
}

/** Owner-only: bot list options (by WATI row id, title as fallback) → Rikaz branch. Informational; never grants access. */
function BotBranches() {
  const waScope = useWaScope();
  const qc = useQueryClient();
  const d = useQuery({
    queryKey: ["wa-bot", waScope],
    queryFn: async () => {
      const r = await supabase.rpc("wa_bot_choices" as never);
      if (r.error) throw r.error;
      return r.data as Row;
    },
  });
  const [pick, setPick] = useState<Record<string, string>>({});
  if (d.isLoading) return <LoadingState />;
  if (d.error)
    return <ErrorState message={tr("ws24.whatsapp.1437")} onRetry={() => void d.refetch()} />;
  const save = async (c: Row, v: string) => {
    const r = await supabase.rpc(
      "wa_bot_link" as never,
      { _id: c.id ?? null, _title: c.title, _school: v || null } as never,
    );
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    toast.success(tr("ws24.whatsapp.1438"));
    void qc.invalidateQueries({ queryKey: ["wa-bot"] });
    void qc.invalidateQueries({ queryKey: ["wa-convs"] });
  };
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{tr("ws24.whatsapp.1465")}</h3>
      <p className="text-xs text-muted-foreground">{tr("ws24.whatsapp.1466")}</p>
      {!d.data.choices.length ? (
        <EmptyState title={tr("ws24.whatsapp.1439")} />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {d.data.choices.map((c: Row) => {
            const cur = c.link?.school_id ?? "";
            const val = pick[c.key] ?? cur;
            return (
              <div key={c.key} className="space-y-2 rounded-lg border bg-card p-3">
                <div className="flex justify-between gap-2">
                  <b>{c.title}</b>
                  <span className="text-xs text-muted-foreground">
                    {c.count} {tr("ws24.whatsapp.1467")}
                  </span>
                </div>
                {c.id && (
                  <code className="text-[11px] text-muted-foreground" dir="ltr">
                    id: {c.id}
                  </code>
                )}
                <div className="flex items-center gap-2">
                  <select
                    className={selectCls()}
                    value={val}
                    onChange={(e) => setPick((p) => ({ ...p, [c.key]: e.target.value }))}
                  >
                    <option value="">{tr("ws24.calls.825")}</option>
                    {d.data.schools.map((s: Row) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <Button size="sm" disabled={val === cur} onClick={() => save(c, val)}>
                    {tr("ws24.panels.235")}
                  </Button>
                </div>
                {cur && (
                  <div className="text-xs text-primary">
                    {tr("ws24.whatsapp.1457")} {c.link.school}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
