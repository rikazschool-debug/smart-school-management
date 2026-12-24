import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { KeyRound, Plus, ShieldOff } from "lucide-react";
import { ask, askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { fmt, rpc, useOrgSchools, useRegistry, type Any } from "./lib";
import { serverMsg } from "./designer/meta";
import { tr, useLang } from "@/i18n";
import { lazy } from "./lazy";

const DST = lazy<Record<string, [string, string]>>(() => ({
  live: [tr("au.access.1"), "bg-primary/15 text-primary"],
  scheduled: [tr("au.access.2"), "bg-secondary text-secondary-foreground"],
  expired: [tr("au.access.3"), "bg-muted text-muted-foreground"],
  revoked: [tr("au.access.4"), "bg-destructive/10 text-destructive"],
}));
const ACTS = lazy<[string, string][]>(() => [
  ["notify", tr("au.d_nested.1")],
  ["reminder", tr("au.d_sim.2")],
  ["escalate", tr("au.d_sim.3")],
  ["task", tr("au.d_nested.2")],
  ["review", tr("au.d_sim.5")],
]);
const ROLE = lazy<Record<string, string>>(() => ({
  principal: tr("au.access.5"),
  vice_principal: tr("au.access.6"),
  teacher: tr("au.access.7"),
  dept_head: tr("au.access.8"),
  supervisor: tr("au.access.9"),
  student_affairs: tr("au.access.10"),
  counselor: tr("au.access.11"),
  nurse: tr("au.access.12"),
  security: tr("au.access.13"),
}));
/** System manager only: who holds automation permissions (from the permission tree) and their scoped, time-bounded delegations. */
export function AccessTab({ orgId }: { orgId: string }) {
  useLang();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["au-access", orgId],
    queryFn: () => rpc<Any>("au_access", { _org: orgId }),
  });
  const [form, setForm] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["au-access", orgId] });
    qc.invalidateQueries({ queryKey: ["au-me"] });
  };
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={serverMsg(arabicError(q.error))} />;
  const perms = (q.data.perms ?? []) as Any[],
    people = (q.data.people ?? []) as Any[],
    dels = (q.data.delegations ?? []) as Any[];
  const secs = [...new Map(perms.map((p) => [p.section, p.section_label])).entries()];
  const policy = async (on: boolean) => {
    try {
      await rpc("au_policy_save", { _org: orgId, _separate: on });
      toast.success(tr("au.access.14"));
      refresh();
    } catch (e) {
      toast.error(serverMsg(arabicError(e)));
    }
  };
  const revoke = async (d: Any) => {
    const r = await askText(tr("au.access.15", { p1: d.name }), {
      required: true,
      ok: tr("au.access.16"),
    });
    if (r === null) return;
    try {
      const x = await rpc<Any>("au_deleg_revoke", { _id: d.id, _reason: r });
      toast.success(
        tr("au.access.18", {
          p1: x.returned,
          p2: x.blocked_active ? tr("au.access.17", { p1: x.blocked_active }) : "",
        }),
      );
      refresh();
    } catch (e) {
      toast.error(serverMsg(arabicError(e)));
    }
  };
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border bg-card p-4 shadow-sm">
        <h3 className="mb-1 text-sm font-bold">{tr("au.access.35")}</h3>
        <ol className="list-decimal space-y-1 ps-5 text-xs text-muted-foreground">
          <li>
            {tr("au.access.36")}{" "}
            <Link to="/app/permissions" className="font-semibold text-primary underline">
              {tr("au.access.37")}
            </Link>{" "}
            {tr("au.access.38")}
          </li>
          <li>{tr("au.access.39")}</li>
          <li>{tr("au.access.40")}</li>
        </ol>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!q.data.separate_approver}
            onChange={(e) => void policy(e.target.checked)}
          />
          {tr("au.access.41")}
        </label>
      </section>

      <section className="rounded-2xl border bg-card p-3 shadow-sm">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-bold">
          <KeyRound className="size-4" />
          {tr("au.access.42", { p1: people.length })}
        </h3>
        {people.length === 0 ? (
          <p className="text-xs text-muted-foreground">{tr("au.access.43")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th className="p-2 text-start">{tr("au.access.33")}</th>
                  {secs.map(([k, l]) => (
                    <th key={k} className="p-2 text-start">
                      {String(l).replace(tr("au.access.19"), "")}
                    </th>
                  ))}
                  <th className="p-2 text-start">{tr("au.access.44")}</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.user_id} className="border-b align-top last:border-0">
                    <td className="p-2">
                      <div className="font-semibold">{p.name ?? "—"}</div>
                      <div className="text-muted-foreground">
                        {(p.roles as string[]).map((r) => ROLE[r] ?? r).join(tr("au.templates.42"))}
                      </div>
                    </td>
                    {secs.map(([k]) => {
                      const mine = perms.filter(
                        (x) => x.section === k && (p.perms as string[]).includes(x.key),
                      );
                      return (
                        <td key={k} className="p-2">
                          {mine.length ? (
                            <ul className="space-y-0.5">
                              {mine.map((x) => (
                                <li
                                  key={x.key}
                                  className={
                                    ["au_control.approve", "au_control.activate"].includes(x.key) &&
                                    !p.senior
                                      ? "text-muted-foreground line-through"
                                      : ""
                                  }
                                  title={
                                    ["au_control.approve", "au_control.activate"].includes(x.key) &&
                                    !p.senior
                                      ? tr("au.access.20")
                                      : undefined
                                  }
                                >
                                  {String(x.label).replace(/ \(.*\)$/, "")}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                    <td className="p-2">
                      {p.live ? (
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${DST["live"]![1]}`}
                        >
                          {tr("au.access.1")}
                        </span>
                      ) : (
                        <span className="text-destructive">{tr("au.access.45")}</span>
                      )}
                      {(p.denied as string[]).length > 0 && (
                        <div className="text-muted-foreground">
                          {tr("au.access.46", {
                            p1: (p.denied as string[]).length,
                          })}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border bg-card p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold">{tr("au.access.47", { p1: dels.length })}</h3>
          <button
            onClick={() => setForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground"
          >
            <Plus className="size-4" />
            {tr("au.access.48")}
          </button>
        </div>
        {form && (
          <DelegationForm
            orgId={orgId}
            people={people}
            onDone={() => {
              setForm(false);
              refresh();
            }}
          />
        )}
        {dels.length === 0 ? (
          <p className="text-xs text-muted-foreground">{tr("au.access.49")}</p>
        ) : (
          <ul className="divide-y text-xs">
            {dels.map((d) => (
              <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <b className="text-sm">{d.name}</b>
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${DST[d.status]?.[1]}`}
                    >
                      {DST[d.status]?.[0]}
                    </span>
                  </div>
                  <div>
                    {tr("au.access.50", {
                      p1: d.all_schools
                        ? tr("au.access.21")
                        : (d.schools as string[]).join(tr("au.templates.42")),
                      p2: d.central ? tr("au.access.22") : "",
                      p3: d.sections?.length ? d.sections.length : tr("au.rules.37"),
                      p4: d.events?.length ?? tr("au.access.23"),
                      p5: d.actions
                        ? (d.actions as string[])
                            .map((a) => ACTS.find((x) => x[0] === a)?.[1] ?? a)
                            .join(tr("au.templates.42"))
                        : tr("au.access.24"),
                      p6: d.recipients?.length ?? tr("au.access.25"),
                    })}
                  </div>
                  <div className="text-muted-foreground">
                    {tr("au.x.deleg", {
                      from: fmt(d.starts_at),
                      to: d.ends_at ? fmt(d.ends_at) : tr("au.access.26"),
                      reason: d.reason,
                      by: d.created_by,
                    })}
                    {d.revoked_at
                      ? tr("au.access.27", {
                          p1: fmt(d.revoked_at),
                          p2: d.revoke_reason,
                        })
                      : ""}
                  </div>
                </div>
                {(d.status === "live" || d.status === "scheduled") && (
                  <button
                    onClick={() => void revoke(d)}
                    className="inline-flex items-center gap-1 rounded-lg border border-destructive/40 px-2.5 py-1.5 font-semibold text-destructive"
                  >
                    <ShieldOff className="size-3.5" />
                    {tr("au.access.51")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function DelegationForm({
  orgId,
  people,
  onDone,
}: {
  orgId: string;
  people: Any[];
  onDone: () => void;
}) {
  useLang();
  const reg = useRegistry(orgId);
  const schools = useOrgSchools(orgId);
  const [user, setUser] = useState("");
  const [all, setAll] = useState(false);
  const [sch, setSch] = useState<string[]>([]);
  const [central, setCentral] = useState(false);
  const [secs, setSecs] = useState<string[]>([]);
  const [acts, setActs] = useState<string[]>(["notify"]);
  const [rcs, setRcs] = useState<string[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const tog = (arr: string[], set: (v: string[]) => void, k: string) =>
    set(arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]);
  const sections = ((reg.data?.sections ?? []) as Any[]).filter(
    (s) =>
      !String(s.key).startsWith("_") &&
      ((reg.data?.events ?? []) as Any[]).some(
        (e) => e.section === s.key && ["wired", "tested"].includes(e.status),
      ),
  );
  const recips = (reg.data?.recipients ?? []) as Any[];
  const save = async () => {
    if (!user) {
      toast.error(tr("au.access.28"));
      return;
    }
    if (!all && sch.length === 0) {
      toast.error(tr("au.access.29"));
      return;
    }
    if (!(await ask(tr("au.access.30"), { ok: tr("au.access.31") }))) return;
    setBusy(true);
    try {
      await rpc("au_deleg_save", {
        _org: orgId,
        _user: user,
        _schools: all ? null : sch,
        _central: central,
        _sections: secs.length ? secs : null,
        _events: null,
        _actions: acts.length ? acts : null,
        _recipients: rcs.length ? rcs : null,
        _starts: from ? new Date(from).toISOString() : null,
        _ends: to ? new Date(to).toISOString() : null,
        _reason: reason,
      });
      toast.success(tr("au.access.32"));
      onDone();
    } catch (e) {
      toast.error(serverMsg(arabicError(e)));
    } finally {
      setBusy(false);
    }
  };
  const box = "flex flex-wrap gap-x-3 gap-y-1 rounded-lg border bg-background p-2";
  return (
    <div className="mb-3 space-y-3 rounded-xl border bg-muted/30 p-3 text-sm">
      <label className="block">
        <span className="text-xs font-semibold">{tr("au.access.52")}</span>
        <select
          aria-label={tr("au.access.33")}
          className={selectCls("mt-1 w-full", true)}
          value={user}
          onChange={(e) => setUser(e.target.value)}
        >
          <option value="">{tr("au.access.53")}</option>
          {people.map((p) => (
            <option key={p.user_id} value={p.user_id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {people.length === 0 && <p className="text-xs text-destructive">{tr("au.x.grantFirst")}</p>}
      <div>
        <span className="text-xs font-semibold">{tr("au.page.136")}</span>
        <div className={box}>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            {tr("au.access.21")}
          </label>
          {!all &&
            (schools.data ?? [])
              .filter((s) => s.is_active)
              .map((s) => (
                <label key={s.id} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={sch.includes(s.id)}
                    onChange={() => tog(sch, setSch, s.id)}
                  />
                  {s.name}
                </label>
              ))}
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={central}
              onChange={(e) => setCentral(e.target.checked)}
            />
            {tr("au.access.54")}
          </label>
        </div>
      </div>
      <div>
        <span className="text-xs font-semibold">{tr("au.access.55")}</span>
        <div className={`${box} max-h-36 overflow-auto`}>
          {sections.map((s) => (
            <label key={s.key} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={secs.includes(s.key)}
                onChange={() => tog(secs, setSecs, s.key)}
              />
              {s.label}
            </label>
          ))}
        </div>
      </div>
      <div>
        <span className="text-xs font-semibold">{tr("au.access.56")}</span>
        <div className={box}>
          {ACTS.map(([k, l]) => (
            <label key={k} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={acts.includes(k)}
                onChange={() => tog(acts, setActs, k)}
              />
              {l}
            </label>
          ))}
        </div>
      </div>
      <div>
        <span className="text-xs font-semibold">{tr("au.access.57")}</span>
        <div className={`${box} max-h-36 overflow-auto`}>
          {recips.map((r) => (
            <label key={r.code} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={rcs.includes(r.code)}
                onChange={() => tog(rcs, setRcs, r.code)}
              />
              {r.label}
            </label>
          ))}
        </div>
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        <label className="block">
          <span className="text-xs font-semibold">{tr("au.access.58")}</span>
          <input
            type="datetime-local"
            className="mt-1 w-full rounded-lg border bg-background px-3 py-2"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold">{tr("au.access.59")}</span>
          <input
            type="datetime-local"
            className="mt-1 w-full rounded-lg border bg-background px-3 py-2"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <label className="block">
        <span className="text-xs font-semibold">{tr("au.runs.11")}</span>
        <input
          className="mt-1 w-full rounded-lg border bg-background px-3 py-2"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={tr("au.access.34")}
        />
      </label>
      <button
        disabled={busy}
        onClick={() => void save()}
        className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {tr("au.access.31")}
      </button>
    </div>
  );
}
