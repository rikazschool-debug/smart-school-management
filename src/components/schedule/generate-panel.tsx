import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Wand2, XCircle } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { ask } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { arabicError } from "@/lib/session";
import { readiness, verify, type TTInput } from "@/lib/timetable-model";
import type { SolveResult, Weights } from "@/lib/timetable-solver";
import { tr, useT } from "@/i18n";
import { lazyT } from "@/i18n/ws27";

const STATUS: Record<SolveResult["status"], { label: string; tone: string }> = lazyT(() => ({
  done: { label: tr("w27.1470"), tone: "bg-primary/10 text-primary" },
  partial: {
    label: tr("w27.1471"),
    tone: "bg-accent text-accent-foreground",
  },
  infeasible: {
    label: tr("w27.1472"),
    tone: "bg-destructive/10 text-destructive",
  },
  timeout: {
    label: tr("w27.1473"),
    tone: "bg-accent text-accent-foreground",
  },
}));
const PRIORITY: Record<string, { label: string; w: Partial<Weights> }> = lazyT(() => ({
  spread: { label: tr("w27.1474"), w: { spread: 10, soft: 6, dayPrefs: 3 } },
  teacher: { label: tr("w27.1475"), w: { soft: 14, spread: 5, dayPrefs: 4 } },
  balance: {
    label: tr("w27.1476"),
    w: { balance: 4, gaps: 6, spread: 5, soft: 6 },
  },
}));

/** Generation: readiness → worker run (cancel/timeout/progress) → preview → apply/regenerate/ignore.
 *  The server re-checks the input hash and every slot on apply; a result built on old input is refused. */
export function GeneratePanel({
  tt,
  open,
  onClose,
  onApplied,
}: {
  tt: Row;
  open: boolean;
  onClose: () => void;
  onApplied: () => void;
}) {
  useT();
  const [mode, setMode] = useState<"fill" | "redistribute">("fill");
  const [limit, setLimit] = useState(20);
  const [prio, setPrio] = useState("spread");
  const [run, setRun] = useState<{ id: string; input: TTInput } | null>(null);
  const [prog, setProg] = useState<{ placed: number; total: number } | null>(null);
  const [res, setRes] = useState<SolveResult | null>(null);
  const [busy, setBusy] = useState(false);
  const worker = useRef<Worker | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seed = useRef(7);
  const input = useQuery({
    queryKey: ["tt-input", tt["id"]],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await db.rpc("tt_input" as never, { _tt: tt["id"] } as never);
      if (error) throw error;
      return data as unknown as TTInput;
    },
  });
  useEffect(
    () => () => {
      worker.current?.terminate();
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (!open) {
      setRes(null);
      setProg(null);
    }
  }, [open]);

  const finish = async (runId: string, status: string, summary: unknown) => {
    await db.rpc(
      "tt_gen_finish" as never,
      { _run: runId, _status: status, _summary: summary } as never,
    );
  };
  const stopWorker = () => {
    worker.current?.terminate();
    worker.current = null;
    if (timer.current) clearTimeout(timer.current);
  };

  const start = async () => {
    if (mode === "redistribute" && !(await ask(tr("w27.1477")))) return;
    setBusy(true);
    setRes(null);
    setProg({ placed: 0, total: 0 });
    const { data, error } = await db.rpc(
      "tt_gen_start" as never,
      { _tt: tt["id"], _mode: mode } as never,
    );
    if (error) {
      setBusy(false);
      setProg(null);
      return void toast.error(arabicError(error));
    }
    const d = data as unknown as { run_id: string; input: TTInput };
    setRun({ id: d.run_id, input: d.input });
    const w = new Worker(new URL("../../lib/timetable.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.current = w;
    // hard stop slightly after the solver's own time limit (worker hang / crash)
    timer.current = setTimeout(
      async () => {
        stopWorker();
        setBusy(false);
        setProg(null);
        await finish(d.run_id, "failed", { reason: "worker timeout" });
        toast.error(tr("w27.1478"));
      },
      (limit + 15) * 1000,
    );
    w.onmessage = async (e) => {
      const m = e.data;
      if (m.type === "progress") setProg({ placed: m.placed, total: m.total });
      else if (m.type === "result") {
        stopWorker();
        setBusy(false);
        setProg(null);
        const r = m.res as SolveResult;
        setRes(r);
        await finish(d.run_id, r.status, {
          status: r.status,
          placed: r.slots.length,
          ms: r.ms,
          perCourse: r.perCourse.filter((p) => p.placed < p.required || !!p.reason),
          softMisses: r.softMisses.length,
        });
      } else if (m.type === "error") {
        stopWorker();
        setBusy(false);
        setProg(null);
        await finish(d.run_id, "failed", { reason: m.message });
        toast.error(tr("w27.1479"));
      }
    };
    w.onerror = async () => {
      stopWorker();
      setBusy(false);
      setProg(null);
      await finish(d.run_id, "failed", { reason: "worker error" });
      toast.error(tr("w27.1480"));
    };
    w.postMessage({
      input: d.input,
      opt: {
        mode,
        timeLimitMs: limit * 1000,
        seed: seed.current++,
        weights: PRIORITY[prio]!.w,
      },
    });
  };
  const cancel = async () => {
    stopWorker();
    setBusy(false);
    setProg(null);
    if (run) await db.rpc("tt_gen_ignore" as never, { _run: run.id } as never);
    toast(tr("w27.1481"));
  };
  const apply = async () => {
    if (!run || !res) return;
    setBusy(true);
    const { data, error } = await db.rpc(
      "tt_gen_apply" as never,
      { _run: run.id, _slots: res.slots } as never,
    );
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("w27.1482", { p0: String(data) }));
    setRes(null);
    setRun(null);
    onApplied();
    onClose();
  };
  const ignore = async () => {
    if (run) await db.rpc("tt_gen_ignore" as never, { _run: run.id } as never);
    setRes(null);
    setRun(null);
    toast(tr("w27.1483"));
  };

  const issues = input.data ? readiness(input.data, mode) : [];
  const blocks = issues.filter((i) => i.level === "block");
  const indep = res && run ? verify(run.input, [...res.kept, ...res.slots]) : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tr("w27.1484")}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">{tr("w27.1485")}</p>
        {!res && (
          <div className="grid gap-3 sm:grid-cols-3">
            <fieldset className="space-y-1 sm:col-span-3" disabled={busy}>
              <legend className="text-sm font-medium">{tr("w27.1486")}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="gm"
                  checked={mode === "fill"}
                  onChange={() => setMode("fill")}
                />{" "}
                {tr("w27.1487")}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="gm"
                  checked={mode === "redistribute"}
                  onChange={() => setMode("redistribute")}
                />{" "}
                {tr("w27.1488")}
              </label>
            </fieldset>
            <div className="space-y-1">
              <Label htmlFor="g-prio">{tr("w27.1489")}</Label>
              <select
                id="g-prio"
                disabled={busy}
                className={selectCls("w-full")}
                value={prio}
                onChange={(e) => setPrio(e.target.value)}
              >
                {Object.entries(PRIORITY).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="g-lim">{tr("w27.1490")}</Label>
              <select
                id="g-lim"
                disabled={busy}
                className={selectCls("w-full")}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
              >
                {[10, 20, 45, 90].map((s) => (
                  <option key={s} value={s}>
                    {s} {tr("w27.1491")}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {!res && (
          <section className="rounded-xl border p-3" aria-live="polite">
            <h3 className="mb-2 text-sm font-bold">{tr("w27.1492")}</h3>
            {input.isLoading ? (
              <LoadingState />
            ) : input.error ? (
              <ErrorState message={arabicError(input.error)} onRetry={() => input.refetch()} />
            ) : !issues.length ? (
              <p className="flex items-center gap-1 text-sm text-primary">
                <CheckCircle2 className="size-4" /> {tr("w27.1493")}
              </p>
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto text-sm" data-testid="readiness">
                {issues.map((i, k) => (
                  <li
                    key={k}
                    className={`flex gap-1 ${i.level === "block" ? "text-destructive" : "text-muted-foreground"}`}
                  >
                    {i.level === "block" ? (
                      <XCircle className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <span>
                      <b>{i.level === "block" ? tr("w27.1494") : tr("w27.1495")}</b>
                      {i.text}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {busy && prog && (
          <div className="rounded-xl border p-3 text-sm" role="status">
            <p className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" /> {tr("w27.1496")}{" "}
              {prog.total
                ? tr("w27.1497", {
                    p0: String(prog.placed),
                    p1: String(prog.total),
                  })
                : ""}
            </p>
            <Button className="mt-2" size="sm" variant="outline" onClick={cancel}>
              {tr("w27.0246")}
            </Button>
          </div>
        )}
        {!res && !busy && (
          <Button disabled={!input.data || blocks.length > 0} onClick={start}>
            <Wand2 className="me-1 size-4" /> {tr("w27.1498")}
          </Button>
        )}
        {res && (
          <section className="space-y-3" data-testid="gen-result">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-3 py-1 text-sm font-bold ${STATUS[res.status].tone}`}
              >
                {STATUS[res.status].label}
              </span>
              <span className="text-sm text-muted-foreground">
                {res.slots.length} {tr("w27.1499")} {(res.ms / 1000).toFixed(1)} {tr("w27.1500")}
              </span>
            </div>
            <p className="text-sm">{res.note}</p>
            <p
              className={`flex items-center gap-1 text-sm ${indep.length ? "text-destructive" : "text-primary"}`}
            >
              {indep.length ? <XCircle className="size-4" /> : <CheckCircle2 className="size-4" />}{" "}
              {tr("w27.1501")}{" "}
              {indep.length ? tr("w27.1502", { p0: String(indep.length) }) : tr("w27.1503")}
            </p>
            {indep.length > 0 && (
              <ul className="text-xs text-destructive">
                {indep.slice(0, 10).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            <details open className="rounded-xl border p-2">
              <summary className="cursor-pointer text-sm font-semibold">
                {tr("w27.1504")}
                {res.perCourse.filter((p) => p.placed < p.required || !!p.reason).length}{" "}
                {tr("w27.1505")}
              </summary>
              <table className="mt-2 w-full text-xs">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="text-start">{tr("w27.0048")}</th>
                    <th className="text-start">{tr("w27.1506")}</th>
                    <th className="text-start">{tr("w27.1507")}</th>
                    <th className="text-start">{tr("w27.1508")}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...res.perCourse]
                    .sort(
                      (a, b) => (a.placed >= a.required ? 1 : 0) - (b.placed >= b.required ? 1 : 0),
                    )
                    .map((p) => (
                      <tr key={p.course_id} className="border-t">
                        <td>
                          {p.subject} — {p.section}
                        </td>
                        <td>{p.required}</td>
                        <td className={p.placed < p.required ? "font-bold text-destructive" : ""}>
                          {p.placed}
                        </td>
                        <td>{p.reason ?? (p.placed >= p.required ? "✓" : "")}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </details>
            <details className="rounded-xl border p-2">
              <summary className="cursor-pointer text-sm font-semibold">{tr("w27.1509")}</summary>
              <table className="mt-2 w-full text-xs">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="text-start">{tr("w27.0050")}</th>
                    <th className="text-start">{tr("w27.1510")}</th>
                    <th className="text-start">{tr("w27.1511")}</th>
                    <th className="text-start">{tr("w27.1512")}</th>
                  </tr>
                </thead>
                <tbody>
                  {res.teacherLoads.map((t) => (
                    <tr key={t.teacher_id} className="border-t">
                      <td>{t.name}</td>
                      <td>{t.weekly_max ?? tr("w27.1513")}</td>
                      <td>{t.before}</td>
                      <td>{t.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
            <details className="rounded-xl border p-2">
              <summary className="cursor-pointer text-sm font-semibold">
                {tr("w27.1514")}
                {res.softMisses.length})
              </summary>
              <ul className="mt-2 space-y-0.5 text-xs">
                {res.softMisses.map((x) => (
                  <li key={x}>☆ {x}</li>
                ))}
                {!res.softMisses.length && <li>{tr("w27.0951")}</li>}
              </ul>
            </details>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || !res.slots.length || indep.length > 0} onClick={apply}>
                {tr("w27.1515")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  await ignore();
                  await start();
                }}
              >
                {tr("w27.1516")}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={ignore}>
                {tr("w27.1517")}
              </Button>
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
