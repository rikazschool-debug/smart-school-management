import { useWaScope } from "./use-wa-scope";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bot, FileText, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadingState, ErrorState, EmptyState } from "@/components/states";
import { waBots, waRunBot, waSendTemplate, waSync, waTemplates } from "@/lib/wa-inbox.functions";
import { waTplAutofill, waTplFill, type WaTpl } from "@/lib/wa-template";
import { waWhen as when } from "@/lib/wa-time";
import { tr } from "@/i18n";
import { loc } from "@/i18n/ws24";

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const ST: Record<string, string> = {
  get pending() {
    return tr("ws24.whatsappacti.1241");
  },
  get accepted() {
    return tr("ws24.whatsappacti.1242");
  },
  get failed() {
    return tr("ws24.whatsappacti.1243");
  },
  get unknown() {
    return tr("ws24.whatsappacti.1244");
  },
};
const CAT: Record<string, string> = {
  get UTILITY() {
    return tr("ws24.whatsappacti.1245");
  },
  get MARKETING() {
    return tr("ws24.whatsappacti.1246");
  },
};
const HDR: Record<string, string> = {
  get image() {
    return tr("ws24.whatsappacti.1247");
  },
  get video() {
    return tr("ws24.whatsappacti.1248");
  },
  get document() {
    return tr("ws24.whatsappacti.1249");
  },
  get text() {
    return tr("ws24.whatsappacti.1250");
  },
};

/** «إرسال قالب» / «تشغيل بوت» above the composer; each button shows only when wa_act_caps allows it (the server re-checks). */
export function ActionBar({
  conv,
  windowOpen,
  owner,
}: {
  conv: string;
  windowOpen: boolean;
  owner: boolean;
}) {
  const waScope = useWaScope();
  const qc = useQueryClient();
  const c = useQuery({
    queryKey: ["wa-card", conv, "acts", waScope],
    queryFn: async () => {
      const r = await supabase.rpc("wa_act_caps" as never, { _conv: conv } as never);
      if (r.error) throw r.error;
      return r.data as Row;
    },
  });
  const log = useQuery({
    queryKey: ["wa-card", conv, "alog", waScope],
    queryFn: async () => {
      const r = await supabase.rpc("wa_act_log" as never, { _conv: conv } as never);
      if (r.error) throw r.error;
      return r.data as Row[];
    },
  });
  const [dlg, setDlg] = useState<"" | "tpl" | "bot">("");
  if (!c.data || (!c.data.template && !c.data.bot)) return null;
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["wa-card", conv] });
    void qc.invalidateQueries({ queryKey: ["wa-msgs", conv] });
    void qc.invalidateQueries({ queryKey: ["wa-convs"] });
  };
  const un = c.data.unresolved as Row | null;
  return (
    <div className="space-y-1 border-t px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        {c.data.template && (
          <Button
            size="sm"
            variant={windowOpen ? "outline" : "default"}
            onClick={() => setDlg("tpl")}
          >
            <FileText className="size-4" /> {tr("ws24.whatsappacti.1254")}
          </Button>
        )}
        {c.data.bot && (
          <Button size="sm" variant="outline" onClick={() => setDlg("bot")}>
            <Bot className="size-4" /> {tr("ws24.whatsappacti.1253")}
          </Button>
        )}
        {!windowOpen && c.data.template && (
          <span className="text-xs text-muted-foreground">{tr("ws24.whatsappacti.1286")}</span>
        )}
        {Array.isArray(log.data) && log.data.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">
              {tr("ws24.whatsappacti.1287")}
              {log.data.length})
            </summary>
            <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto">
              {log.data.map((x) => (
                <li key={x.id} className="rounded border p-1.5">
                  <span className="font-medium">
                    {x.kind === "bot" ? tr("ws24.whatsappacti.1251") : tr("ws24.whatsappacti.1252")}
                    : {x.label}
                  </span>{" "}
                  ·{" "}
                  <span className={x.status === "accepted" ? "text-primary" : "text-destructive"}>
                    {ST[x.status]}
                  </span>
                  <div className="text-muted-foreground">
                    {x.by} · {when(x.at)}
                  </div>
                  {x.error && x.status !== "accepted" && (
                    <div className="text-destructive">{x.error}</div>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {un && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
          {un.kind === "bot" ? tr("ws24.whatsappacti.1253") : tr("ws24.whatsappacti.1254")} «
          {un.ref_label}
          {tr("ws24.whatsappacti.1288")}
        </div>
      )}
      {dlg === "tpl" && (
        <TemplateDialog
          conv={conv}
          caps={c.data}
          owner={owner}
          onClose={() => setDlg("")}
          onDone={done}
        />
      )}
      {dlg === "bot" && (
        <BotDialog
          conv={conv}
          caps={c.data}
          windowOpen={windowOpen}
          onClose={() => setDlg("")}
          onDone={done}
        />
      )}
    </div>
  );
}

function TemplateDialog({
  conv,
  caps,
  owner,
  onClose,
  onDone,
}: {
  conv: string;
  caps: Row;
  owner: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const waScope = useWaScope();
  const list = useServerFn(waTemplates);
  const send = useServerFn(waSendTemplate);
  const sync = useServerFn(waSync);
  const q = useQuery({
    queryKey: ["wa-tpls", conv, waScope],
    queryFn: () => list({ data: { conv } }),
    staleTime: 60_000,
  });
  const [s, setS] = useState("");
  const [pick, setPick] = useState<WaTpl | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const shown = useMemo(
    () =>
      (q.data?.templates ?? []).filter(
        (t) => !s.trim() || `${t.name} ${t.body}`.toLowerCase().includes(s.trim().toLowerCase()),
      ),
    [q.data, s],
  );
  const choose = (t: WaTpl) => {
    setPick(t);
    setVals(waTplAutofill(t, { name: caps.contact_name, branch: caps.bot_branch }));
    setKey(crypto.randomUUID());
  };
  const missing = pick ? pick.vars.filter((v) => !(vals[v.name] ?? "").trim()) : [];
  const go = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      const r = await send({
        data: { conv, key, name: pick.name, values: vals },
      });
      if (r.status === "accepted") {
        toast.success(r.duplicate ? tr("ws24.whatsappacti.1255") : tr("ws24.whatsappacti.1256"));
        void sync({ data: { conv } }).finally(onDone);
        onClose();
        return;
      }
      if (r.status === "unknown")
        toast.warning(tr("ws24.whatsappacti.1257", { v0: r.error ?? "" }));
      else toast.error(tr("ws24.whatsappacti.1258", { v0: r.error ?? "" }));
      setKey(crypto.randomUUID());
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
      setKey(crypto.randomUUID());
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tr("ws24.whatsappacti.1289")}</DialogTitle>
          <DialogDescription>
            {tr("ws24.platformnoti.585")} {caps.contact_name || tr("ws24.whatsappacti.1259")}{" "}
            <span dir="ltr">+{caps.wa_id}</span> {tr("ws24.whatsappacti.1290")}
          </DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={(q.error as Error).message} onRetry={() => void q.refetch()} />
        ) : !q.data?.ok ? (
          <ErrorState
            message={tr("ws24.whatsappacti.1260", { v0: q.data?.error ?? "" })}
            onRetry={() => void q.refetch()}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-[240px_minmax(0,1fr)]">
            <div className="space-y-2">
              <div className="relative">
                <Search className="absolute start-2 top-2.5 size-4 text-muted-foreground" />
                <Input
                  value={s}
                  onChange={(e) => setS(e.target.value)}
                  placeholder={tr("ws24.whatsappacti.1261")}
                  className="ps-8"
                />
              </div>
              {!shown.length ? (
                <EmptyState title={tr("ws24.whatsappacti.1262")} />
              ) : (
                <ul className="max-h-[55vh] space-y-1 overflow-y-auto">
                  {shown.map((t) => (
                    <li key={t.id || t.name}>
                      <button
                        onClick={() => choose(t)}
                        className={`w-full rounded border p-2 text-end text-sm hover:bg-muted ${pick?.name === t.name ? "border-primary bg-primary/5" : ""}`}
                      >
                        <div className="truncate font-medium" dir="ltr">
                          {t.name}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {t.language || "—"} · {CAT[t.category] ?? t.category}
                          {t.vars.length
                            ? tr("ws24.whatsappacti.1263", {
                                length: t.vars.length,
                              })
                            : ""}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {!pick ? (
              <div className="rounded border p-6">
                <EmptyState title={tr("ws24.whatsappacti.1264")} />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                  <div className="mb-1 text-[11px] text-muted-foreground">
                    {tr("ws24.whatsappacti.1291")} {pick.language || "—"}
                  </div>
                  {pick.header && (
                    <div className="mb-2 rounded bg-card px-2 py-1 text-xs">
                      {pick.header.type === "text" ? (
                        <b>{waTplFill(pick.header.text ?? "", vals)}</b>
                      ) : (
                        <>
                          {tr("ws24.whatsappacti.1292")} {HDR[pick.header.type] ?? pick.header.type}
                          {pick.header.link && !/\{\{/.test(pick.header.link)
                            ? tr("ws24.whatsappacti.1265")
                            : tr("ws24.whatsappacti.1266")}
                        </>
                      )}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap">{waTplFill(pick.body, vals)}</div>
                  {pick.buttons.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {pick.buttons.map((b, i) => (
                        <span
                          key={i}
                          className="rounded-full border bg-card px-2 py-0.5 text-xs"
                          title={b.url ?? ""}
                        >
                          {b.text || b.type}
                          {b.type === "url" ? " ↗" : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {pick.vars.length > 0 ? (
                  <div className="space-y-2">
                    {pick.vars.map((v) => (
                      <label key={v.name} className="block text-xs">
                        <span className="mb-0.5 block font-medium">
                          <code dir="ltr">{`{{${v.name}}}`}</code>
                          {v.where === "header"
                            ? tr("ws24.whatsappacti.1267")
                            : v.where === "button"
                              ? tr("ws24.whatsappacti.1268")
                              : ""}
                        </span>
                        <Input
                          value={vals[v.name] ?? ""}
                          readOnly={!owner}
                          dir={v.where === "body" ? undefined : "ltr"}
                          maxLength={1000}
                          placeholder={
                            v.sample
                              ? tr("ws24.whatsappacti.1269", {
                                  sample: v.sample,
                                })
                              : ""
                          }
                          onChange={(e) => {
                            if (owner)
                              setVals((p) => ({
                                ...p,
                                [v.name]: e.target.value,
                              }));
                          }}
                        />
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">{tr("ws24.whatsappacti.1293")}</p>
                )}
                <p className="text-[11px] text-muted-foreground">
                  {owner
                    ? tr("ws24.whatsappacti.1294")
                    : "تُملأ المتغيرات من بيانات المحادثة المعتمدة فقط؛ القوالب ذات القيم اليدوية غير متاحة للموظف."}
                </p>
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    disabled={busy || missing.length > 0}
                    onClick={() => void go()}
                  >
                    {busy
                      ? tr("ws24.panels.156")
                      : missing.length
                        ? tr("ws24.whatsappacti.1270", {
                            length: missing.length,
                          })
                        : tr("ws24.whatsappacti.1271")}
                  </Button>
                  <Button variant="ghost" onClick={onClose}>
                    {tr("ws24.keys.31")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function BotDialog({
  conv,
  caps,
  windowOpen,
  onClose,
  onDone,
}: {
  conv: string;
  caps: Row;
  windowOpen: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const waScope = useWaScope();
  const list = useServerFn(waBots);
  const run = useServerFn(waRunBot);
  const q = useQuery({
    queryKey: ["wa-bots", conv, waScope],
    queryFn: () => list({ data: { conv } }),
    staleTime: 60_000,
  });
  const [pick, setPick] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const go = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      const r = await run({ data: { conv, key, bot: pick.id } });
      if (r.status === "accepted") {
        const ev = (r as { events?: string[] }).events ?? [];
        toast.success(tr("ws24.whatsappacti.1272", { name: pick.name }));
        if (ev.includes("blocked"))
          toast.warning(tr("ws24.whatsappacti.1273"), { duration: 12_000 });
        else if (ev.includes("ended") && !ev.includes("sent"))
          toast.warning(tr("ws24.whatsappacti.1274"), { duration: 12_000 });
        else if (ev.includes("closed"))
          toast.warning(tr("ws24.whatsappacti.1275"), { duration: 10_000 });
        onDone();
        onClose();
        return;
      }
      if (r.status === "unknown")
        toast.warning(tr("ws24.whatsappacti.1276", { v0: r.error ?? "" }));
      else toast.error(tr("ws24.whatsappacti.1277", { v0: r.error ?? "" }));
      setKey(crypto.randomUUID());
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
      setKey(crypto.randomUUID());
    } finally {
      setBusy(false);
    }
  };
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(t);
  }, []);
  const rb = caps.recent_bot as {
    label: string;
    at: string;
    until: string;
    by?: string;
  } | null;
  const lock = rb && new Date(rb.until).getTime() > now ? rb : null;
  const hm = (d: string) =>
    new Date(d).toLocaleTimeString(loc("ar-SA"), {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Riyadh",
    });
  const cur = caps.assignee
    ? `${caps.assignee}${caps.assignee_bot ? tr("ws24.whatsappacti.1278") : ""}`
    : tr("ws24.whatsappacti.1279");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{tr("ws24.whatsappacti.1295")}</DialogTitle>
          <DialogDescription>
            {tr("ws24.whatsappacti.1296")} {caps.contact_name || tr("ws24.whatsappacti.1259")}{" "}
            <span dir="ltr">+{caps.wa_id}</span>
          </DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={(q.error as Error).message} onRetry={() => void q.refetch()} />
        ) : !q.data?.ok ? (
          <ErrorState
            message={tr("ws24.whatsappacti.1280", { v0: q.data?.error ?? "" })}
            onRetry={() => void q.refetch()}
          />
        ) : !pick ? (
          !q.data.bots.length ? (
            <EmptyState title={tr("ws24.whatsappacti.1281")} />
          ) : (
            <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
              {q.data.bots.map((b) => (
                <li key={b.id}>
                  <button
                    onClick={() => setPick(b)}
                    className="w-full rounded border p-2 text-end text-sm hover:bg-muted"
                  >
                    {b.name}
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border p-3">
              <div>
                {tr("ws24.whatsappacti.1297")} <b>{pick.name}</b>
              </div>
              <div>
                {tr("ws24.whatsappacti.1298")} <b>{caps.contact_name || "—"}</b>{" "}
                <span dir="ltr">+{caps.wa_id}</span>
              </div>
              <div>
                {tr("ws24.whatsappacti.1299")} <b>{cur}</b>
                {(caps.teams ?? []).length
                  ? tr("ws24.whatsappacti.1282", {
                      v0: (caps.teams as string[]).join(tr("ws24.panels.201")),
                    })
                  : ""}
              </div>
            </div>
            <ul className="list-disc space-y-1 ps-5 text-xs text-muted-foreground">
              <li>{tr("ws24.whatsappacti.1300")}</li>
              <li>{tr("ws24.whatsappacti.1301")}</li>
              {!windowOpen && <li className="text-destructive">{tr("ws24.whatsappacti.1302")}</li>}
            </ul>
            {lock && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
                {tr("ws24.whatsappacti.1303")}
                {lock.label}
                {tr("ws24.whatsappacti.1304")} {hm(lock.at)}
                {lock.by ? tr("ws24.whatsappacti.1283", { by: lock.by }) : ""}
                {tr("ws24.whatsappacti.1305")} {hm(lock.until)} {tr("ws24.whatsappacti.1306")}
              </div>
            )}
            <div className="flex gap-2">
              <Button className="flex-1" disabled={busy || !!lock} onClick={() => void go()}>
                {busy
                  ? tr("ws24.whatsappacti.1284")
                  : tr("ws24.whatsappacti.1285", { name: pick.name })}
              </Button>
              <Button variant="ghost" onClick={() => setPick(null)}>
                {tr("ws24.support.1147")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
