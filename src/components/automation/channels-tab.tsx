// «القنوات والرسائل»: channel readiness, the approved WATI templates mirror (refreshed on demand through auWaSync, read-only on
// WATI) and the outgoing message log. Phone numbers are never returned by au_msgs_list; message text is shown to the system
// manager only. Real sending stays off until explicitly approved (au_platform.wa_live + RIKAZ_AU_WA_LIVE).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState, EmptyState } from "@/components/states";
import { auWaSync } from "@/lib/au-wa.functions";
import { fmt, rpc, type Any } from "./lib";
import { tr, useLang } from "@/i18n";
import { lazy } from "./lazy";

const ST = lazy<Record<string, [string, string]>>(() => ({
  simulated: [tr("au.channels_tab.1"), "bg-secondary text-secondary-foreground"],
  queued: [tr("au.channels_tab.2"), "bg-secondary text-secondary-foreground"],
  sending: [tr("au.channels_tab.3"), "bg-secondary text-secondary-foreground"],
  accepted: [tr("au.channels_tab.4"), "bg-primary/15 text-primary"],
  delivered: [tr("au.channels_tab.5"), "bg-primary/15 text-primary"],
  read: [tr("au.channels_tab.6"), "bg-primary/15 text-primary"],
  failed: [tr("au.channels_tab.7"), "bg-destructive/10 text-destructive"],
  unknown: [tr("au.channels_tab.8"), "bg-warning/15 text-warning-foreground"],
  cancelled: [tr("au.channels_tab.9"), "bg-muted text-muted-foreground"],
}));
const READY = lazy<Record<string, string>>(() => ({
  ready: tr("au.channels_tab.10"),
  simulation: tr("au.channels_tab.11"),
  not_ready: tr("au.channels_tab.12"),
}));
export function ChannelsTab({ orgId, canSync }: { orgId: string; canSync: boolean }) {
  useLang();
  const qc = useQueryClient();
  const sync = useServerFn(auWaSync);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const info = useQuery({
    queryKey: ["au-channels", orgId],
    queryFn: () => rpc<Any>("au_channels_info", { _org: orgId }),
  });
  const tpls = useQuery({
    queryKey: ["au-wa-tpls", orgId],
    queryFn: () => rpc<Any>("au_wa_templates_list", { _org: orgId, _q: null }),
  });
  const msgs = useQuery({
    queryKey: ["au-msgs", orgId, status],
    queryFn: () =>
      rpc<Any[]>("au_msgs_list", {
        _org: orgId,
        _status: status || null,
        _limit: 200,
      }),
  });
  const doSync = async () => {
    setBusy(true);
    try {
      const r = await sync({ data: { org: orgId } });
      toast.success(tr("au.channels_tab.13", { p1: r.usable, p2: r.total }));
      await qc.invalidateQueries({ queryKey: ["au-wa-tpls"] });
      await qc.invalidateQueries({ queryKey: ["au-channels"] });
    } catch (e) {
      toast.error((e as Error).message || tr("au.channels_tab.14"));
    } finally {
      setBusy(false);
    }
  };
  if (info.isLoading) return <LoadingState />;
  if (info.error) return <ErrorState message={(info.error as Error).message} />;
  const i = info.data ?? {};
  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-3">
        {((i.channels ?? []) as Any[]).map((c) => (
          <div key={c.code} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{c.label}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                {READY[c.readiness] ?? c.readiness}
              </span>
            </div>
            {c.note && <p className="mt-2 text-xs leading-5 text-muted-foreground">{c.note}</p>}
          </div>
        ))}
      </section>
      <p className="rounded-lg bg-muted/50 p-3 text-xs leading-6 text-muted-foreground">
        {tr("au.channels_tab.28")}{" "}
        <b>{i.wa_live ? tr("au.channels_tab.15") : tr("au.channels_tab.16")}</b>
        {tr("au.channels_tab.29", {
          p1: i.consent_mode === "explicit" ? tr("au.channels_tab.17") : tr("au.channels_tab.18"),
          p2: i.claim_gap_days ?? 3,
        })}{" "}
      </p>
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold">
            {tr("au.x.waTemplates")}{" "}
            {i.synced_at ? (
              <span className="text-xs font-normal text-muted-foreground">
                {tr("au.channels_tab.30", { p1: fmt(i.synced_at) })}
              </span>
            ) : null}
          </h3>
          {canSync && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void doSync()}>
              <RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} />
              {tr("au.channels_tab.31")}
            </Button>
          )}
        </div>
        {tpls.isLoading ? (
          <LoadingState />
        ) : !((tpls.data?.items ?? []) as Any[]).length ? (
          <EmptyState title={tr("au.channels_tab.19")} hint={tr("au.channels_tab.20")} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60">
                <tr>
                  <th className="px-3 py-2 text-start">{tr("au.templates.75")}</th>
                  <th className="px-3 py-2 text-start">{tr("au.channels_tab.32")}</th>
                  <th className="px-3 py-2 text-start">{tr("au.channels_tab.27")}</th>
                </tr>
              </thead>
              <tbody>
                {((tpls.data?.items ?? []) as Any[]).map((t) => (
                  <tr key={t.name} className="border-t border-border align-top">
                    <td className="px-3 py-2">
                      <div className="font-medium" dir="ltr">
                        {t.name}
                      </div>
                      <div className="line-clamp-2 max-w-md text-xs text-muted-foreground">
                        {t.body}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs" dir="ltr">
                      {((t.params ?? []) as string[]).map((p) => `{{${p}}}`).join(" ") || "—"}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {t.usable ? (
                        <span className="text-primary">{tr("au.channels_tab.33")}</span>
                      ) : (
                        <span className="text-muted-foreground">{t.reason}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold">{tr("au.channels_tab.34")}</h3>
          <select
            className={selectCls()}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label={tr("au.channels_tab.21")}
          >
            <option value="">{tr("au.channels_tab.35")}</option>
            {Object.entries(ST).map(([k, [l]]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        {msgs.isLoading ? (
          <LoadingState />
        ) : msgs.error ? (
          <ErrorState message={(msgs.error as Error).message} />
        ) : !msgs.data?.length ? (
          <EmptyState title={tr("au.channels_tab.22")} hint={tr("au.channels_tab.23")} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60">
                <tr>
                  {[
                    tr("au.channels_tab.24"),
                    tr("au.channels_tab.25"),
                    tr("au.channels_tab.26"),
                    tr("au.templates.75"),
                    tr("au.channels_tab.27"),
                  ].map((h) => (
                    <th key={h} className="px-3 py-2 text-start">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {msgs.data.map((m) => {
                  const s = ST[m.status] ?? [m.status, ""];
                  return (
                    <tr key={m.id} className="border-t border-border align-top">
                      <td className="px-3 py-2 text-xs">{fmt(m.at)}</td>
                      <td className="px-3 py-2">
                        {m.recipient}
                        <div className="text-xs text-muted-foreground">{m.school}</div>
                      </td>
                      <td className="px-3 py-2 text-xs">{m.rule}</td>
                      <td className="px-3 py-2 text-xs" dir="ltr">
                        {m.template}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs ${s[1]}`}>{s[0]}</span>
                        {m.preview && (
                          <details className="mt-1 text-xs">
                            <summary className="cursor-pointer text-muted-foreground">
                              {tr("au.channels_tab.36")}
                            </summary>
                            <p className="whitespace-pre-wrap pt-1">{m.preview}</p>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
