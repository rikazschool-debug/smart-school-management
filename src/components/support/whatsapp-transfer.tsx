import { useWaScope } from "./use-wa-scope";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeftRight, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { waTransfer, waTransferVerify } from "@/lib/wa-inbox.functions";
import { tr } from "@/i18n";
import { arw, loc } from "@/i18n/ws24";

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (f: string, a: Record<string, unknown>) => {
  const r = await supabase.rpc(f as never, a as never);
  if (r.error) throw r.error;
  return r.data as Row;
};
const ST: Record<string, string> = {
  get done() {
    return tr("ws24.whatsapptran.1366");
  },
  get failed() {
    return tr("ws24.whatsappacti.1243");
  },
  get unknown() {
    return tr("ws24.whatsapptran.1367");
  },
  get pending() {
    return tr("ws24.whatsappacti.1241");
  },
};
const when = (s: string) =>
  new Date(s).toLocaleString(loc("ar-SA"), {
    timeZone: "Asia/Riyadh",
    dateStyle: "short",
    timeStyle: "short",
  });

/** «تحويل المحادثة»: options and scope come from wa_transfer_options; success is declared only after WATI re-reads the new assignment. */
export function TransferBox({ conv }: { conv: string }) {
  const waScope = useWaScope();
  const qc = useQueryClient();
  const opts = useQuery({
    queryKey: ["wa-card", conv, "transfer", waScope],
    queryFn: () => rpc("wa_transfer_options", { _conv: conv }),
  });
  const log = useQuery({
    queryKey: ["wa-card", conv, "tlog", waScope],
    queryFn: () => rpc("wa_transfer_log", { _conv: conv }),
  });
  const tf = useServerFn(waTransfer);
  const vf = useServerFn(waTransferVerify);
  const [open, setOpen] = useState(false);
  const [school, setSchool] = useState("");
  const [target, setTarget] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const o = opts.data;
  if (!o) return null;
  const br = (o.branches as Row[]).find((b) => b.id === school);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["wa-card", conv] });
    void qc.invalidateQueries({ queryKey: ["wa-convs"] });
    void qc.invalidateQueries({ queryKey: ["wa-msgs"] });
  };
  const report = (r: { status: string; error?: string }) => {
    if (r.status === "done") {
      toast.success(
        (r as { reopened?: boolean }).reopened
          ? tr("ws24.whatsapptran.1368")
          : tr("ws24.whatsapptran.1369"),
      );
      setOpen(false);
      setNote("");
      setTarget("");
    } else if (r.status === "unknown")
      toast.warning(tr("ws24.whatsapptran.1370", { v0: r.error ?? "" }));
    else toast.error(tr("ws24.whatsapptran.1371", { v0: r.error ?? "" }));
    setKey(crypto.randomUUID());
    refresh();
  };
  const go = async () => {
    const [kind, code = ""] = target.split(":");
    setBusy(true);
    try {
      report(
        await tf({
          data: {
            conv,
            school,
            kind: kind as "operator" | "team",
            code,
            ...(note.trim() ? { note: note.trim() } : {}),
            key,
          },
        }),
      );
    } catch (e) {
      toast.error((e as Error).message);
      setKey(crypto.randomUUID());
      refresh();
    } finally {
      setBusy(false);
    }
  };
  const verify = async (id: string) => {
    setBusy(true);
    try {
      report(await vf({ data: { id } }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const un = o.unresolved as Row | null;
  return (
    <section className="space-y-2 border-b p-3">
      <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
        {tr("ws24.whatsapptran.1380")}
        <span className="text-[10px] font-normal">{tr("ws24.whatsapptran.1381")}</span>
      </div>
      {un && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
          {tr("ws24.whatsapptran.1382")}
          {ST[un.status]}»{un.error ? ` — ${un.error}` : ""}.
          <Button
            size="sm"
            variant="outline"
            className="mt-1 h-7 w-full"
            disabled={busy}
            onClick={() => void verify(un.id)}
          >
            <RefreshCw className="size-3" /> {tr("ws24.whatsapptran.1383")}
          </Button>
        </div>
      )}
      {o.can &&
        !un &&
        (!open ? (
          <Button size="sm" variant="outline" className="w-full" onClick={() => setOpen(true)}>
            <ArrowLeftRight className="size-4" /> {tr("ws24.whatsapptran.1380")}
          </Button>
        ) : (
          <div className="space-y-2">
            <select
              aria-label={tr("ws24.calls.666")}
              className={selectCls()}
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                setTarget("");
              }}
            >
              <option value="">{tr("ws24.handling.922")}</option>
              {(o.branches as Row[]).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.current ? tr("ws24.whatsapptran.1372") : ""}
                </option>
              ))}
            </select>
            {br && (
              <select
                aria-label={tr("ws24.whatsapptran.1373")}
                className={selectCls()}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">{tr("ws24.whatsapptran.1384")}</option>
                {br.operators.length > 0 && (
                  <optgroup label={tr("ws24.whatsapptran.1374")}>
                    {br.operators.map((p: Row) => (
                      <option
                        key={p.code}
                        value={`operator:${p.code}`}
                        disabled={!p.ready || p.current}
                      >
                        {p.name}
                        {p.current
                          ? tr("ws24.whatsapptran.1372")
                          : !p.ready
                            ? tr("ws24.whatsapptran.1375")
                            : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
                {br.teams.length > 0 && (
                  <optgroup label={tr("ws24.whatsapptran.1376")}>
                    {br.teams.map((t: Row) => (
                      <option key={t.code} value={`team:${t.code}`} disabled={!t.ready}>
                        {t.name}
                        {!t.ready ? tr("ws24.whatsapptran.1377") : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}
            {br && !br.operators.length && !br.teams.length && (
              <p className="text-xs text-muted-foreground">{tr("ws24.whatsapptran.1385")}</p>
            )}
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={1000}
              rows={2}
              placeholder={tr("ws24.whatsapptran.1378")}
              className="border-warning/40 bg-warning/5"
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                className="flex-1"
                disabled={busy || !target}
                onClick={() => void go()}
              >
                {busy ? tr("ws24.whatsapptran.1379") : tr("ws24.handling.926")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                {tr("ws24.keys.31")}
              </Button>
            </div>
          </div>
        ))}
      {Array.isArray(log.data) && log.data.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            {tr("ws24.whatsapptran.1386")}
            {log.data.length})
          </summary>
          <ul className="mt-1 space-y-1.5">
            {(log.data as Row[]).map((t) => (
              <li key={t.id} className="rounded border p-1.5">
                <div className="font-medium">
                  {t.from_user ?? "—"} {arw()} {t.to_user ?? t.to_team ?? "—"}{" "}
                  <span className={t.status === "done" ? "text-primary" : "text-destructive"}>
                    · {ST[t.status]}
                  </span>
                </div>
                <div className="text-muted-foreground">
                  {(t.from_schools ?? []).join(tr("ws24.panels.201")) || "—"} {arw()} {t.to_school}{" "}
                  · {t.by} · {when(t.at)}
                </div>
                {t.note && (
                  <div className="text-muted-foreground">
                    {tr("ws24.resources.308")} {t.note}
                  </div>
                )}
                {t.error && t.status !== "done" && (
                  <div className="text-destructive">{t.error}</div>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
