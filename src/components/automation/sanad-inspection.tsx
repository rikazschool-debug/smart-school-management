import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpenText, FlaskConical, Loader2, ScrollText, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import {
  failureAdvice,
  inspectRule,
  inspectRuns,
  inspectSimulation,
  type Json,
} from "@/lib/sanad-automation-inspection";
import { can, JOB_ST, rpc, SCHED, useRegistry, type AuMe } from "./lib";
import { tr, useLang } from "@/i18n";

/** Existing scoped RPCs remain the authority; analysis never saves, activates, retries or sends. */
export function SanadInspection({ orgId, me }: { orgId: string; me: AuMe }) {
  useLang();
  const allowed = can(me, "au_view.rules") || can(me, "au_manage.designer");
  const registry = useRegistry(orgId);
  const [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [id, setId] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [explanation, setExplanation] = useState<ReturnType<typeof inspectRule> | null>(null);
  const [simulation, setSimulation] = useState<ReturnType<typeof inspectSimulation> | null>(null);
  const [runs, setRuns] = useState<ReturnType<typeof inspectRuns> | null>(null);
  const serial = useRef(0);
  const rules = useQuery({
    queryKey: ["au-rules", orgId, "sanad-inspection", query, page],
    enabled: allowed,
    queryFn: () =>
      rpc<{ rows: { id: string; name: string }[]; total: number }>("au_rules_list", {
        _org: orgId,
        _q: query || null,
        _limit: 20,
        _offset: page * 20,
      }),
  });
  useEffect(() => {
    serial.current++;
    setId("");
    setExplanation(null);
    setSimulation(null);
    setRuns(null);
    setError("");
    setBusy(false);
  }, [orgId]);
  function select(value: string) {
    serial.current++;
    setId(value);
    setExplanation(null);
    setSimulation(null);
    setRuns(null);
    setError("");
    setBusy(false);
  }
  async function inspect(mode: "explain" | "simulate" | "runs") {
    if (!id || !registry.data) return;
    const request = ++serial.current;
    setBusy(true);
    setError("");
    setExplanation(null);
    setSimulation(null);
    setRuns(null);
    try {
      const rule = await rpc<Json>("au_rule_get", { _id: id });
      if (rule["org"] !== orgId) throw new Error(tr("au.sanad_inspection.1"));
      const detail = inspectRule(rule, registry.data as Json);
      if (mode === "simulate") {
        const response = await rpc<Json>("au_simulate_def", {
          _org: orgId,
          _event: rule["event"],
          _schools: rule["schools"] ?? null,
          _def: rule["draft"],
        });
        if (serial.current !== request) return;
        setSimulation(inspectSimulation(response));
      } else if (mode === "runs") {
        const response = await rpc<Json>("au_jobs_list", {
          _org: orgId,
          _rule: id,
          _limit: 100,
          _offset: 0,
        });
        if (serial.current !== request) return;
        setRuns(inspectRuns(response));
      }
      if (serial.current === request) setExplanation(detail);
    } catch (e) {
      if (serial.current === request) setError(arabicError(e));
    } finally {
      if (serial.current === request) setBusy(false);
    }
  }
  if (!allowed) return null;
  const total = rules.data?.total ?? 0;
  return (
    <section
      className="space-y-3 border-t border-border pt-4"
      aria-label={tr("au.sanad_inspection.2")}
    >
      <h3 className="flex items-center gap-2 text-sm font-bold">
        <BookOpenText className="size-4 text-primary" />
        {tr("au.sanad_inspection.10")}
      </h3>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="relative">
          <span className="sr-only">{tr("au.sanad_inspection.11")}</span>
          <Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder={tr("au.sanad_inspection.3")}
            className="h-10 w-full rounded-lg border border-input bg-background pe-3 ps-9 text-sm"
          />
        </label>
        <select
          aria-label={tr("au.sanad_inspection.4")}
          className={selectCls("w-full")}
          value={id}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">{tr("au.sanad_inspection.12")}</option>
          {(rules.data?.rows ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      {rules.error && (
        <p role="alert" className="text-sm text-destructive">
          {arabicError(rules.error)}
        </p>
      )}
      {rules.isLoading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      {total > 20 && (
        <div className="flex items-center gap-2 text-xs">
          <span>{tr("au.sanad_inspection.13", { total })}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => {
              setPage(page - 1);
              select("");
            }}
          >
            {tr("au.rules.43")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={(page + 1) * 20 >= total}
            onClick={() => {
              setPage(page + 1);
              select("");
            }}
          >
            {tr("au.rules.44")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!id || busy || !registry.data}
          onClick={() => void inspect("explain")}
        >
          <BookOpenText className="size-4" />
          {tr("au.sanad_inspection.14")}
        </Button>
        {can(me, "au_manage.simulate") && (
          <Button
            size="sm"
            variant="outline"
            disabled={!id || busy || !registry.data}
            onClick={() => void inspect("simulate")}
          >
            <FlaskConical className="size-4" />
            {tr("au.sanad_inspection.15")}
          </Button>
        )}
        {can(me, "au_view.runs") && (
          <Button
            size="sm"
            variant="outline"
            disabled={!id || busy || !registry.data}
            onClick={() => void inspect("runs")}
          >
            <ScrollText className="size-4" />
            {tr("au.sanad_inspection.16")}
          </Button>
        )}
        {busy && <Loader2 className="size-4 animate-spin text-primary" />}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {explanation && (
        <div className="space-y-2 text-sm" aria-live="polite">
          <p>
            <b>{tr("au.templates.94")}</b> {explanation.source} · {explanation.mode} ·{" "}
            {explanation.active ? tr("au.sanad_inspection.5") : tr("au.sanad_inspection.6")}
          </p>
          <p>
            <b>{tr("au.templates.87")}</b>{" "}
            {SCHED[String(explanation.schedule["type"])] ??
              String(explanation.schedule["type"] ?? "—")}
            {explanation.schedule["at"] ? ` · ${String(explanation.schedule["at"])}` : ""}
          </p>
          {explanation.condition && (
            <p>
              <b>{tr("au.templates.88")}</b> {explanation.condition}
            </p>
          )}
          <ol className="list-decimal space-y-1 ps-5">
            {explanation.steps.map((s, i) => (
              <li key={i} className={s.depth > 0 ? "ms-4 text-muted-foreground" : ""}>
                {s.label}
              </li>
            ))}
          </ol>
        </div>
      )}
      {simulation && (
        <div className="space-y-2 border-t border-border pt-3 text-sm" aria-live="polite">
          {!simulation.ok ? (
            <p className="text-destructive">{simulation.error ?? tr("au.sanad_inspection.7")}</p>
          ) : (
            <>
              <p>
                {tr("au.sanad_inspection.17")} <b>{simulation.matched}</b>{" "}
                {tr("au.sanad_inspection.18")} <b>{simulation.excluded}</b>{" "}
                {tr("au.sanad_inspection.19")} <b>{simulation.previewed}</b>
              </p>
              <p className="text-xs text-muted-foreground">{tr("au.sanad_inspection.20")}</p>
              {simulation.partial && (
                <p className="text-xs text-warning-foreground">{tr("au.x.sanadPartial")}</p>
              )}
              <ul className="list-disc space-y-1 ps-5">
                {simulation.noRecipient > 0 && (
                  <li>
                    {tr("au.sanad_inspection.21", {
                      p1: simulation.noRecipient,
                      p2: failureAdvice("no_recipient"),
                    })}
                  </li>
                )}
                {simulation.conflicts > 0 && (
                  <li>
                    {tr("au.sanad_inspection.22", {
                      p1: simulation.conflicts,
                      p2: failureAdvice("conflict"),
                    })}
                  </li>
                )}
                {simulation.deferred > 0 && (
                  <li>
                    {tr("au.sanad_inspection.23", {
                      p1: simulation.deferred,
                      p2: failureAdvice("cap:deferred"),
                    })}
                  </li>
                )}
                {simulation.missingVariables > 0 && (
                  <li>
                    {tr("au.sanad_inspection.24", {
                      p1: simulation.missingVariables,
                    })}
                  </li>
                )}
                {simulation.matched === 0 && <li>{tr("au.sanad_inspection.25")}</li>}
              </ul>
            </>
          )}
        </div>
      )}
      {runs && (
        <div className="space-y-2 border-t border-border pt-3 text-sm" aria-live="polite">
          <p>
            {tr("au.sanad_inspection.26", {
              p1: runs.inspected,
              p2: runs.total,
              p3: runs.sampled ? tr("au.sanad_inspection.8") : "",
            })}
          </p>
          <p>
            {Object.entries(runs.counts)
              .map(([st, count]) => `${JOB_ST[st]?.[0] ?? st}: ${count}`)
              .join(" · ") || tr("au.sanad_inspection.9")}
          </p>
          <ul className="list-disc space-y-1 ps-5">
            {Object.entries(runs.reasons).map(([reason, count]) => (
              <li key={reason}>
                <b>{tr("au.sanad_inspection.27", { count })}</b> {failureAdvice(reason)}
                <span className="block break-words text-xs text-muted-foreground">{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
