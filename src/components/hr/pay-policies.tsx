// Dated pay policies (GOSI, end of service, overtime, proration, unpaid leave) + the owner's partial-month exception switch.
// Values are entered by the owner/authorised person only — nothing is pre-filled or guessed. Each save is a new version (server keeps history).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState, Section } from "@/components/states";
import { ask, askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { rpc } from "@/components/hr/shared";
import { Pill, mon, nextMonth } from "@/components/hr/money";
import { tr, useTr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";

export type Topic = "proration" | "gosi" | "overtime" | "eos" | "unpaid_leave";
export type Pol = {
  version: number;
  status: "set" | "not_applicable";
  params: Record<string, unknown>;
  effective_from: string;
  reason: string;
  by: string;
  at: string;
} | null;
type List = {
  current: Record<Topic, Pol>;
  history: (NonNullable<Pol> & { topic: Topic })[];
  can_edit: boolean;
  allow_partial_exception: boolean;
  exc_by: string | null;
  exc_at: string | null;
  exc_reason: string | null;
  is_owner: boolean;
  leave_types: { id: string; name: string }[];
};

type PolParams = {
  method?: string;
  divisor?: number;
  base?: string;
  employee_rate?: number;
  employer_rate?: number;
  cap?: number | null;
  nationalities?: string[];
  month_days?: number;
  day_hours?: number;
  multiplier?: number;
  basis?: string;
  types?: string[];
};
export const TOPIC_L: Record<Topic, string> = lz({
  proration: "pp.33",
  gosi: "pp.34",
  overtime: "pp.35",
  eos: "pp.36",
  unpaid_leave: "pp.37",
});
const HOLD_L: Record<Topic, string> = lz({
  proration: "pp.38",
  gosi: "pp.39",
  overtime: "pp.40",
  eos: "pp.41",
  unpaid_leave: "pp.42",
});

export function policySummary(t: Topic, p: Pol, leaveTypes: { id: string; name: string }[] = []) {
  if (!p) return tr("pp.43");
  if (p.status === "not_applicable") return tr("pp.44");
  const x = p.params as PolParams;
  if (t === "proration")
    return x.method === "calendar" ? tr("pp.12") : tr("pp.45", { divisor: x.divisor });
  if (t === "gosi")
    return tr("pp.51", {
      employee_rate: x.employee_rate,
      employer_rate: x.employer_rate,
      p: x.base === "basic" ? tr("pp.46") : tr("pp.47"),
      p2: x.cap ? tr("pp.48", { cap: x.cap }) : "",
      p3: x.nationalities?.length ? tr("pp.50", { p: x.nationalities.join(tr("pp.49")) }) : "",
    });
  if (t === "overtime")
    return tr("pp.53", {
      p: x.base === "basic" ? tr("pp.46") : tr("pp.52"),
      month_days: x.month_days,
      day_hours: x.day_hours,
      multiplier: x.multiplier,
    });
  if (t === "eos") return tr("pp.54", { basis: x.basis });
  return tr("pp.56", {
    p: (x.types ?? [])
      .map((id: string) => leaveTypes.find((l) => l.id === id)?.name ?? tr("pp.55"))
      .join(tr("pp.49")),
    divisor: x.divisor,
  });
}

export function PayPolicies({ org }: { org: string }) {
  const tr = useTr();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hr-pay-policies", org],
    queryFn: () => rpc<List>("hr_pay_policies_list", { _org: org }),
  });
  const [edit, setEdit] = useState<{
    topic: Topic;
    status: "set" | "not_applicable";
    effective_from: string;
    reason: string;
    params: Record<string, unknown>;
  } | null>(null);
  const done = () => {
    qc.invalidateQueries({ queryKey: ["hr-pay-policies"] });
    qc.invalidateQueries({ queryKey: ["hr-pay-run"] });
  };
  const save = useMutation({
    mutationFn: () =>
      rpc("hr_pay_policy_save", {
        _org: org,
        _topic: edit!.topic,
        _p: {
          status: edit!.status,
          effective_from: edit!.effective_from,
          reason: edit!.reason,
          params: edit!.params,
        },
      }),
    onSuccess: () => {
      toast.success(tr("pp.57"));
      setEdit(null);
      done();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const exc = useMutation({
    mutationFn: (a: { on: boolean; reason: string }) =>
      rpc("hr_pay_exception_set", { _org: org, _on: a.on, _reason: a.reason }),
    onSuccess: () => {
      toast.success(tr("pp.58"));
      done();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const P = (k: string) => String(edit?.params[k] ?? "");
  const listP = (k: "nationalities" | "types"): string[] => {
    const value = edit?.params[k];
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  };
  const setP = (k: string, v: unknown) =>
    setEdit((e) => (e ? { ...e, params: { ...e.params, [k]: v } } : e));
  const toggleExc = async () => {
    const on = !d.allow_partial_exception;
    if (on && !(await ask(tr("pp.59")))) return;
    const r = await askText(on ? tr("pp.60") : tr("pp.61"), { required: true });
    if (r) exc.mutate({ on, reason: r });
  };
  return (
    <Section title={tr("pp.62")} desc={tr("pp.63")}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(TOPIC_L) as Topic[]).map((t) => {
          const p = d.current[t];
          return (
            <li key={t} className="space-y-1 rounded-xl border bg-card p-3 text-sm">
              <div className="flex items-center gap-2">
                <p className="flex-1 font-bold">{TOPIC_L[t]}</p>
                <Pill tone={p ? "ok" : "wait"}>
                  {p ? tr("pp.64", { version: p.version }) : tr("pp.43")}
                </Pill>
              </div>
              <p>{policySummary(t, p, d.leave_types)}</p>
              {p ? (
                <p className="text-xs text-muted-foreground">
                  {tr("pp.1", {
                    p: mon(p.effective_from),
                    by: p.by,
                    reason: p.reason,
                  })}
                </p>
              ) : (
                <p className="text-xs text-warning">{tr("pp.2", { p: HOLD_L[t] })}</p>
              )}
              {d.can_edit && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setEdit({
                      topic: t,
                      status: "set",
                      effective_from: nextMonth(),
                      reason: "",
                      params: {},
                    })
                  }
                >
                  {tr("pp.3")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {edit && (
        <form
          className="mt-3 space-y-2 rounded-xl border bg-card p-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!save.isPending) save.mutate();
          }}
          aria-label={tr("pp.65", { p: TOPIC_L[edit.topic] })}
        >
          <p className="font-bold">{tr("pp.4", { p: TOPIC_L[edit.topic] })}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <div>
              <Label htmlFor="pol-st">{tr("pp.5")}</Label>
              <select
                id="pol-st"
                className={selectCls("w-full")}
                value={edit.status}
                onChange={(e) => setEdit({ ...edit, status: e.target.value as "set" })}
              >
                <option value="set">{tr("pp.6")}</option>
                <option value="not_applicable">{tr("pp.7")}</option>
              </select>
            </div>
            <div>
              <Label htmlFor="pol-ef">{tr("pp.8")}</Label>
              <Input
                id="pol-ef"
                type="month"
                dir="ltr"
                value={edit.effective_from}
                onChange={(e) => setEdit({ ...edit, effective_from: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pol-rs">{tr("pp.9")}</Label>
              <Input
                id="pol-rs"
                value={edit.reason}
                onChange={(e) => setEdit({ ...edit, reason: e.target.value })}
              />
            </div>
          </div>
          {edit.status === "set" && (
            <div className="grid gap-2 sm:grid-cols-3">
              {edit.topic === "proration" && (
                <>
                  <div>
                    <Label htmlFor="pp-m">{tr("pp.10")}</Label>
                    <select
                      id="pp-m"
                      className={selectCls("w-full")}
                      value={P("method")}
                      onChange={(e) => setP("method", e.target.value)}
                    >
                      <option value="">{tr("pp.11")}</option>
                      <option value="calendar">{tr("pp.12")}</option>
                      <option value="fixed">{tr("pp.13")}</option>
                    </select>
                  </div>
                  {P("method") === "fixed" && (
                    <div>
                      <Label htmlFor="pp-d">{tr("pp.14")}</Label>
                      <Input
                        id="pp-d"
                        inputMode="numeric"
                        dir="ltr"
                        value={P("divisor")}
                        onChange={(e) => setP("divisor", e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}
              {(edit.topic === "gosi" || edit.topic === "overtime") && (
                <div>
                  <Label htmlFor="pp-b">{edit.topic === "gosi" ? tr("pp.66") : tr("pp.67")}</Label>
                  <select
                    id="pp-b"
                    className={selectCls("w-full")}
                    value={P("base")}
                    onChange={(e) => setP("base", e.target.value)}
                  >
                    <option value="">{tr("pp.11")}</option>
                    <option value="basic">{tr("pp.15")}</option>
                    <option value="all_monthly">{tr("pp.16")}</option>
                  </select>
                </div>
              )}
              {edit.topic === "gosi" && (
                <>
                  <div>
                    <Label htmlFor="pp-er">{tr("pp.17")}</Label>
                    <Input
                      id="pp-er"
                      inputMode="decimal"
                      dir="ltr"
                      value={P("employee_rate")}
                      onChange={(e) => setP("employee_rate", e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="pp-yr">{tr("pp.18")}</Label>
                    <Input
                      id="pp-yr"
                      inputMode="decimal"
                      dir="ltr"
                      value={P("employer_rate")}
                      onChange={(e) => setP("employer_rate", e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="pp-cap">{tr("pp.19")}</Label>
                    <Input
                      id="pp-cap"
                      inputMode="decimal"
                      dir="ltr"
                      value={P("cap")}
                      onChange={(e) => setP("cap", e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="pp-nat">{tr("pp.20")}</Label>
                    <Input
                      id="pp-nat"
                      value={listP("nationalities").join(tr("pp.49"))}
                      onChange={(e) =>
                        setP(
                          "nationalities",
                          e.target.value
                            .split(/[،,]/)
                            .map((x) => x.trim())
                            .filter(Boolean),
                        )
                      }
                    />
                  </div>
                </>
              )}
              {edit.topic === "overtime" && (
                <>
                  <div>
                    <Label htmlFor="pp-md">{tr("pp.21")}</Label>
                    <Input
                      id="pp-md"
                      inputMode="numeric"
                      dir="ltr"
                      value={P("month_days")}
                      onChange={(e) => setP("month_days", e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="pp-dh">{tr("pp.22")}</Label>
                    <Input
                      id="pp-dh"
                      inputMode="decimal"
                      dir="ltr"
                      value={P("day_hours")}
                      onChange={(e) => setP("day_hours", e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="pp-mu">{tr("pp.23")}</Label>
                    <Input
                      id="pp-mu"
                      inputMode="decimal"
                      dir="ltr"
                      value={P("multiplier")}
                      onChange={(e) => setP("multiplier", e.target.value)}
                    />
                  </div>
                </>
              )}
              {edit.topic === "eos" && (
                <div className="sm:col-span-3">
                  <Label htmlFor="pp-bs">{tr("pp.24")}</Label>
                  <Input
                    id="pp-bs"
                    value={P("basis")}
                    onChange={(e) => setP("basis", e.target.value)}
                  />
                </div>
              )}
              {edit.topic === "unpaid_leave" && (
                <>
                  <fieldset className="sm:col-span-2">
                    <legend className="text-sm font-medium">{tr("pp.25")}</legend>
                    {d.leave_types.length === 0 ? (
                      <p className="text-xs text-muted-foreground">{tr("pp.26")}</p>
                    ) : (
                      d.leave_types.map((t) => (
                        <label key={t.id} className="me-3 inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={listP("types").includes(t.id)}
                            onChange={(e) =>
                              setP(
                                "types",
                                e.target.checked
                                  ? [...listP("types"), t.id]
                                  : listP("types").filter((x: string) => x !== t.id),
                              )
                            }
                          />
                          {t.name}
                        </label>
                      ))
                    )}
                  </fieldset>
                  <div>
                    <Label htmlFor="pp-ud">{tr("pp.73")}</Label>
                    <Input
                      id="pp-ud"
                      inputMode="numeric"
                      dir="ltr"
                      value={P("divisor")}
                      onChange={(e) => setP("divisor", e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={save.isPending || edit.reason.trim().length < 3}>
              {tr("pp.27")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEdit(null)}>
              {tr("pp.28")}
            </Button>
          </div>
        </form>
      )}
      <div className="mt-3 rounded-xl border bg-card p-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 font-bold">{tr("pp.29")}</p>
          <Pill tone={d.allow_partial_exception ? "ok" : "muted"}>
            {d.allow_partial_exception ? tr("pp.68") : tr("pp.69")}
          </Pill>
          {d.is_owner && (
            <Button
              size="sm"
              variant="outline"
              disabled={exc.isPending}
              onClick={() => void toggleExc()}
            >
              {d.allow_partial_exception ? tr("pp.70") : tr("pp.71")}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {tr("pp.32")}
          {d.exc_at ? tr("pp.72", { exc_by: d.exc_by, exc_reason: d.exc_reason }) : ""}
        </p>
      </div>
      {d.history.length > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer">{tr("pp.30", { length: d.history.length })}</summary>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {d.history.map((h, i) => (
              <li key={i}>
                {tr("pp.31", {
                  p: TOPIC_L[h.topic],
                  version: h.version,
                  p2: policySummary(h.topic, h, d.leave_types),
                  p3: mon(h.effective_from),
                  by: h.by,
                  reason: h.reason,
                })}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}
