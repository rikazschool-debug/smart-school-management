import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { HrPageTop } from "@/components/hr/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Download, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
  Section,
} from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession } from "@/lib/session";
import { exportXlsx } from "@/lib/export";
import { rpc } from "@/components/hr/shared";
import { Pill, sar } from "@/components/hr/money";
import { Extensions, today, useExt, usePeople, type Ext } from "@/components/hr/extensions";
import {
  INSURANCE_STATUS,
  INSURANCE_RELATIONSHIP,
  type InsuranceMember,
} from "@/components/hr/insurance";
import { tr, useTr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";

export const Route = createFileRoute("/_authenticated/app/hr_/insurance")({
  head: () => ({
    meta: [
      { title: "التأمين الطبي — الموارد البشرية — ركاز" },
      {
        name: "description",
        content:
          "شركات التأمين والوثائق والفئات والتغطيات للموظفين والتابعين، بتواريخ السريان والانتهاء والتجديد.",
      },
      { property: "og:title", content: "التأمين الطبي — ركاز" },
      {
        property: "og:description",
        content: "متابعة تغطيات التأمين الطبي في ركاز.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

type Cls = {
  id: string;
  name: string;
  coverage: string | null;
  annual_limit: number | null;
};
type Pol = {
  id: string;
  policy_no: string;
  company_id: string;
  company: string;
  start_date: string;
  end_date: string;
  alert_days: number;
  renewal_of: string | null;
  renewed: boolean;
  state: string;
  classes: Cls[];
  members: number;
};
type Ov = {
  can_org: boolean;
  integration: string;
  companies: {
    id: string;
    name: string;
    contact: string | null;
    active: boolean;
  }[];
  policies: Pol[];
};
type Member = InsuranceMember;
const IN_ST = INSURANCE_STATUS;
const REL = INSURANCE_RELATIONSHIP;
const tone = (s: string) =>
  (s === "active" ? "ok" : s === "expiring" || s === "pending" ? "wait" : "muted") as
    "ok" | "wait" | "muted";

function Page() {
  const tr = useTr();
  const { active } = useSession();
  const org = active?.orgId ?? null;
  const q = useExt(org);
  if (!active) return null;
  const d = q.data;
  const on = d?.items.find((i) => i.ext === "insurance")?.enabled;
  return (
    <>
      <HrPageTop title={tr("ins.52")} desc={tr("ins.53")} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !d!.hr ? (
        <SectionLocked />
      ) : (
        <div className="space-y-4">
          {d!.owner && <Extensions org={org!} d={d!} />}
          {!on ? (
            <EmptyState title={tr("ins.54")} hint={d!.owner ? tr("ins.55") : tr("ins.56")} />
          ) : !d!.insurance.view ? (
            <ForbiddenState />
          ) : (
            <Workspace org={org!} d={d!} />
          )}
        </div>
      )}
    </>
  );
}

function Workspace({ org, d }: { org: string; d: Ext }) {
  const tr = useTr();
  const qc = useQueryClient();
  const ov = useQuery({
    queryKey: ["hr-in-ov", org],
    queryFn: () => rpc<Ov>("hr_in_overview", { _org: org }),
  });
  const [pol, setPol] = useState<string>("");
  const [nc, setNc] = useState<{ name: string; contact: string } | null>(null);
  const [np, setNp] = useState<{
    company_id: string;
    policy_no: string;
    start_date: string;
    end_date: string;
    alert_days: string;
    classes: { name: string; coverage: string; annual_limit: string }[];
  } | null>(null);
  const [rn, setRn] = useState<{
    policy: string;
    policy_no: string;
    start_date: string;
    end_date: string;
    carry: boolean;
  } | null>(null);
  const done = (m: string) => {
    toast.success(m);
    qc.invalidateQueries({ queryKey: ["hr-in-ov"] });
    qc.invalidateQueries({ queryKey: ["hr-in-mem"] });
  };
  const saveC = useMutation({
    mutationFn: () => rpc("hr_in_company_save", { _org: org, _id: null, _p: nc }),
    onSuccess: () => {
      setNc(null);
      done(tr("ins.57"));
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const saveP = useMutation({
    mutationFn: () => rpc<string>("hr_in_policy_save", { _org: org, _id: null, _p: np }),
    onSuccess: (id) => {
      setNp(null);
      setPol(id);
      done(tr("ins.58"));
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const renew = useMutation({
    mutationFn: () =>
      rpc<string>("hr_in_policy_renew", {
        _policy: rn!.policy,
        _p: {
          policy_no: rn!.policy_no,
          start_date: rn!.start_date,
          end_date: rn!.end_date,
        },
        _carry: rn!.carry,
      }),
    onSuccess: (id) => {
      setRn(null);
      setPol(id);
      done(tr("ins.59"));
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  if (ov.isLoading) return <LoadingState />;
  if (ov.error) return <ErrorState message={arabicError(ov.error)} onRetry={() => ov.refetch()} />;
  const o = ov.data!;
  const cur = o.policies.find((p) => p.id === pol);
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-secondary/40 p-2 text-xs">
        {tr("ins.1")} <b>{tr("ins.2")}</b>
        {tr("ins.3")}
      </p>
      <Section
        title={tr("ins.60")}
        desc={tr("ins.61")}
        action={
          o.can_org ? (
            <div className="flex gap-2">
              {!nc && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setNc({ name: "", contact: "" })}
                >
                  <Plus className="size-4" />
                  {tr("ins.4")}
                </Button>
              )}
              {!np && o.companies.length > 0 && (
                <Button
                  size="sm"
                  onClick={() =>
                    setNp({
                      company_id: o.companies[0]!.id,
                      policy_no: "",
                      start_date: today(),
                      end_date: "",
                      alert_days: "30",
                      classes: [{ name: "", coverage: "", annual_limit: "" }],
                    })
                  }
                >
                  <Plus className="size-4" />
                  {tr("ins.5")}
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {nc && (
          <form
            aria-label={tr("ins.62")}
            className="mb-3 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!saveC.isPending) saveC.mutate();
            }}
          >
            <div>
              <Label htmlFor="c-n">{tr("ins.6")}</Label>
              <Input
                id="c-n"
                value={nc.name}
                onChange={(e) => setNc({ ...nc, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="c-c">{tr("ins.7")}</Label>
              <Input
                id="c-c"
                dir="ltr"
                value={nc.contact}
                onChange={(e) => setNc({ ...nc, contact: e.target.value })}
              />
            </div>
            <Button type="submit" disabled={saveC.isPending}>
              {tr("ins.8")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setNc(null)}>
              {tr("ins.9")}
            </Button>
          </form>
        )}
        {np && (
          <form
            aria-label={tr("ins.63")}
            className="mb-3 space-y-2 rounded-xl border bg-card p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!saveP.isPending) saveP.mutate();
            }}
          >
            <div className="grid gap-2 sm:grid-cols-5">
              <div>
                <Label htmlFor="p-c">{tr("ins.10")}</Label>
                <select
                  id="p-c"
                  className={selectCls("w-full")}
                  value={np.company_id}
                  onChange={(e) => setNp({ ...np, company_id: e.target.value })}
                >
                  {o.companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="p-n">{tr("ins.11")}</Label>
                <Input
                  id="p-n"
                  dir="ltr"
                  value={np.policy_no}
                  onChange={(e) => setNp({ ...np, policy_no: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="p-s">{tr("ins.12")}</Label>
                <Input
                  id="p-s"
                  type="date"
                  value={np.start_date}
                  onChange={(e) => setNp({ ...np, start_date: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="p-e">{tr("ins.13")}</Label>
                <Input
                  id="p-e"
                  type="date"
                  value={np.end_date}
                  onChange={(e) => setNp({ ...np, end_date: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="p-a">{tr("ins.14")}</Label>
                <Input
                  id="p-a"
                  dir="ltr"
                  inputMode="numeric"
                  value={np.alert_days}
                  onChange={(e) => setNp({ ...np, alert_days: e.target.value })}
                />
              </div>
            </div>
            <p className="text-xs font-semibold">{tr("ins.15")}</p>
            {np.classes.map((c, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-3">
                <Input
                  aria-label={tr("ins.64", { p: i + 1 })}
                  placeholder={tr("ins.65")}
                  value={c.name}
                  onChange={(e) =>
                    setNp({
                      ...np,
                      classes: np.classes.map((x, j) =>
                        j === i ? { ...x, name: e.target.value } : x,
                      ),
                    })
                  }
                />
                <Input
                  aria-label={tr("ins.66", { p: i + 1 })}
                  placeholder={tr("ins.67")}
                  value={c.coverage}
                  onChange={(e) =>
                    setNp({
                      ...np,
                      classes: np.classes.map((x, j) =>
                        j === i ? { ...x, coverage: e.target.value } : x,
                      ),
                    })
                  }
                />
                <Input
                  aria-label={tr("ins.68", { p: i + 1 })}
                  placeholder={tr("ins.69")}
                  dir="ltr"
                  inputMode="decimal"
                  value={c.annual_limit}
                  onChange={(e) =>
                    setNp({
                      ...np,
                      classes: np.classes.map((x, j) =>
                        j === i ? { ...x, annual_limit: e.target.value } : x,
                      ),
                    })
                  }
                />
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setNp({
                    ...np,
                    classes: [...np.classes, { name: "", coverage: "", annual_limit: "" }],
                  })
                }
              >
                <Plus className="size-4" />
                {tr("ins.16")}
              </Button>
              <Button type="submit" disabled={saveP.isPending}>
                {tr("ins.17")}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setNp(null)}>
                {tr("ins.9")}
              </Button>
            </div>
          </form>
        )}
        {o.policies.length === 0 ? (
          <EmptyState title={tr("ins.70")} hint={o.can_org ? tr("ins.71") : tr("ins.72")} />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {o.policies.map((p) => (
              <li
                key={p.id}
                className={
                  "space-y-1 rounded-xl border bg-card p-3 text-sm " +
                  (pol === p.id ? "border-primary" : "")
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="flex-1 text-start font-bold"
                    aria-expanded={pol === p.id}
                    onClick={() => setPol(pol === p.id ? "" : p.id)}
                  >
                    {p.company} — <bdi dir="ltr">{p.policy_no}</bdi>
                  </button>
                  <Pill tone={tone(p.state)}>{IN_ST[p.state] ?? p.state}</Pill>
                </div>
                <p className="text-xs text-muted-foreground">
                  {p.start_date} {tr("w18.arrow")} {p.end_date} · {p.members} {tr("ins.40")}{" "}
                  {p.classes.map((c) => c.name).join(tr("ins.73"))}
                  {p.renewal_of ? tr("ins.74", { renewal_of: p.renewal_of }) : ""}
                  {p.renewed ? tr("ins.75") : ""}
                </p>
                {o.can_org && !p.renewed && p.state !== "pending" && rn?.policy !== p.id && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setRn({
                        policy: p.id,
                        policy_no: "",
                        start_date: p.end_date,
                        end_date: "",
                        carry: true,
                      })
                    }
                  >
                    {tr("ins.18")}
                  </Button>
                )}
                {rn?.policy === p.id && (
                  <form
                    aria-label={tr("ins.76")}
                    className="grid gap-2 sm:grid-cols-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!renew.isPending) renew.mutate();
                    }}
                  >
                    <Input
                      aria-label={tr("ins.77")}
                      placeholder={tr("ins.77")}
                      dir="ltr"
                      value={rn.policy_no}
                      onChange={(e) => setRn({ ...rn, policy_no: e.target.value })}
                    />
                    <Input
                      aria-label={tr("ins.78")}
                      type="date"
                      value={rn.start_date}
                      onChange={(e) => setRn({ ...rn, start_date: e.target.value })}
                    />
                    <Input
                      aria-label={tr("ins.79")}
                      type="date"
                      value={rn.end_date}
                      onChange={(e) => setRn({ ...rn, end_date: e.target.value })}
                    />
                    <label className="flex items-center gap-2 text-xs sm:col-span-3">
                      <input
                        type="checkbox"
                        checked={rn.carry}
                        onChange={(e) => setRn({ ...rn, carry: e.target.checked })}
                      />
                      {tr("ins.19")}
                    </label>
                    <div className="flex gap-2 sm:col-span-3">
                      <Button size="sm" type="submit" disabled={renew.isPending}>
                        {tr("ins.18")}
                      </Button>
                      <Button size="sm" type="button" variant="ghost" onClick={() => setRn(null)}>
                        {tr("ins.9")}
                      </Button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Members org={org} d={d} policy={cur ?? null} policies={o.policies} />
    </div>
  );
}

function Members({
  org,
  d,
  policy,
  policies,
}: {
  org: string;
  d: Ext;
  policy: Pol | null;
  policies: Pol[];
}) {
  const tr = useTr();
  const qc = useQueryClient();
  const [st, setSt] = useState("");
  const q = useQuery({
    queryKey: ["hr-in-mem", org, policy?.id ?? "", st],
    queryFn: () =>
      rpc<Member[]>("hr_in_members", {
        _org: org,
        _f: { policy: policy?.id ?? "", status: st },
      }),
  });
  const [school, setSchool] = useState(d.insurance_schools[0]?.id ?? "");
  const people = usePeople(policy ? school : "", "insurance");
  const [add, setAdd] = useState<{
    kind: "employee" | "dependent";
    emp: string;
    class: string;
    start_date: string;
    member_no: string;
    dep_name: string;
    dep_relation: string;
    dep_national_id: string;
  } | null>(null);
  const [end, setEnd] = useState<{
    id: string;
    date: string;
    reason: string;
  } | null>(null);
  const done = (m: string) => {
    toast.success(m);
    qc.invalidateQueries({ queryKey: ["hr-in-mem"] });
    qc.invalidateQueries({ queryKey: ["hr-in-ov"] });
  };
  const save = useMutation({
    mutationFn: () =>
      rpc("hr_in_member_add", {
        _class: add!.class,
        _emp: add!.emp,
        _p: {
          kind: add!.kind,
          start_date: add!.start_date,
          member_no: add!.member_no,
          dep_name: add!.dep_name,
          dep_relation: add!.dep_relation,
          dep_national_id: add!.dep_national_id,
        },
      }),
    onSuccess: () => {
      setAdd(null);
      done(tr("ins.80"));
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const close = useMutation({
    mutationFn: () =>
      rpc<number>("hr_in_member_end", {
        _id: end!.id,
        _date: end!.date,
        _reason: end!.reason,
      }),
    onSuccess: (n) => {
      setEnd(null);
      done(n > 1 ? tr("ins.81", { p: n - 1 }) : tr("ins.82"));
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const rows = q.data ?? [];
  const covered = rows.filter((r) => r.kind === "employee" && !["ended"].includes(r.status));
  const exp = () =>
    exportXlsx(
      {
        title: tr("ins.83"),
        filters: [
          policy ? tr("ins.84", { policy_no: policy.policy_no }) : tr("ins.85"),
          st ? IN_ST[st]! : tr("ins.20"),
        ],
        note: tr("ins.86", { length: rows.length }),
      },
      [
        tr("ins.27"),
        tr("ins.23"),
        tr("ins.87"),
        tr("ins.31"),
        tr("ins.88"),
        tr("ins.89"),
        tr("ins.90"),
        tr("ins.33"),
        tr("ins.91"),
        tr("ins.92"),
        tr("ins.93"),
      ],
      rows.map((r) => [
        r.employee,
        r.kind === "employee" ? tr("ins.24") : tr("ins.94"),
        r.dep_name ?? "",
        r.dep_relation ? REL[r.dep_relation]! : "",
        r.dep_national_id ?? "",
        r.member_no ?? "",
        r.policy_no,
        r.class,
        r.start_date,
        r.end_date,
        IN_ST[r.status] ?? r.status,
      ]),
    );
  return (
    <Section
      title={policy ? tr("ins.95", { policy_no: policy.policy_no }) : tr("ins.96")}
      desc={tr("ins.97")}
      action={
        <div className="flex flex-wrap gap-2">
          <select
            aria-label={tr("ins.98")}
            className={selectCls("w-40")}
            value={st}
            onChange={(e) => setSt(e.target.value)}
          >
            <option value="">{tr("ins.20")}</option>
            {Object.entries(IN_ST).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {d.insurance.export && (
            <Button size="sm" variant="ghost" disabled={!rows.length} onClick={exp}>
              <Download className="size-4" />
              Excel
            </Button>
          )}
          {policy && d.insurance.manage && !add && policy.classes.length > 0 && (
            <Button
              size="sm"
              onClick={() =>
                setAdd({
                  kind: "employee",
                  emp: "",
                  class: policy.classes[0]!.id,
                  start_date: policy.start_date > today() ? policy.start_date : today(),
                  member_no: "",
                  dep_name: "",
                  dep_relation: "spouse",
                  dep_national_id: "",
                })
              }
            >
              <Plus className="size-4" />
              {tr("ins.21")}
            </Button>
          )}
        </div>
      }
    >
      {!policy && policies.length > 0 && (
        <p className="mb-2 text-xs text-muted-foreground">{tr("ins.22")}</p>
      )}
      {add && policy && (
        <form
          aria-label={tr("ins.21")}
          className="mb-3 grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!save.isPending) save.mutate();
          }}
        >
          <div>
            <Label htmlFor="m-k">{tr("ins.23")}</Label>
            <select
              id="m-k"
              className={selectCls("w-full")}
              value={add.kind}
              onChange={(e) =>
                setAdd({
                  ...add,
                  kind: e.target.value as "employee" | "dependent",
                  emp: "",
                })
              }
            >
              <option value="employee">{tr("ins.24")}</option>
              <option value="dependent">{tr("ins.25")}</option>
            </select>
          </div>
          {add.kind === "employee" ? (
            <>
              <div>
                <Label htmlFor="m-s">{tr("ins.26")}</Label>
                <select
                  id="m-s"
                  className={selectCls("w-full")}
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                >
                  {d.insurance_schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="m-e">{tr("ins.27")}</Label>
                <select
                  id="m-e"
                  className={selectCls("w-full")}
                  value={add.emp}
                  onChange={(e) => setAdd({ ...add, emp: e.target.value })}
                >
                  <option value="">{tr("ins.28")}</option>
                  {(people.data ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.employee_no}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <>
              <div>
                <Label htmlFor="m-e2">{tr("ins.29")}</Label>
                <select
                  id="m-e2"
                  className={selectCls("w-full")}
                  value={add.emp}
                  onChange={(e) => setAdd({ ...add, emp: e.target.value })}
                >
                  <option value="">{tr("ins.28")}</option>
                  {covered.map((m) => (
                    <option key={m.id} value={m.employee_id}>
                      {m.employee}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="m-dn">{tr("ins.30")}</Label>
                <Input
                  id="m-dn"
                  value={add.dep_name}
                  onChange={(e) => setAdd({ ...add, dep_name: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="m-dr">{tr("ins.31")}</Label>
                <select
                  id="m-dr"
                  className={selectCls("w-full")}
                  value={add.dep_relation}
                  onChange={(e) => setAdd({ ...add, dep_relation: e.target.value })}
                >
                  {Object.entries(REL).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              {d.insurance.sensitive && (
                <div>
                  <Label htmlFor="m-di">{tr("ins.32")}</Label>
                  <Input
                    id="m-di"
                    dir="ltr"
                    inputMode="numeric"
                    value={add.dep_national_id}
                    onChange={(e) => setAdd({ ...add, dep_national_id: e.target.value })}
                  />
                </div>
              )}
            </>
          )}
          <div>
            <Label htmlFor="m-c">{tr("ins.33")}</Label>
            <select
              id="m-c"
              className={selectCls("w-full")}
              value={add.class}
              onChange={(e) => setAdd({ ...add, class: e.target.value })}
            >
              {policy.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.annual_limit ? ` — ${sar(c.annual_limit)}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="m-d">{tr("ins.12")}</Label>
            <Input
              id="m-d"
              type="date"
              value={add.start_date}
              onChange={(e) => setAdd({ ...add, start_date: e.target.value })}
            />
          </div>
          {d.insurance.sensitive && (
            <div>
              <Label htmlFor="m-n">{tr("ins.34")}</Label>
              <Input
                id="m-n"
                dir="ltr"
                value={add.member_no}
                onChange={(e) => setAdd({ ...add, member_no: e.target.value })}
              />
            </div>
          )}
          <div className="flex gap-2 sm:col-span-4">
            <Button type="submit" disabled={!add.emp || save.isPending}>
              {tr("ins.8")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAdd(null)}>
              {tr("ins.9")}
            </Button>
          </div>
        </form>
      )}
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title={tr("ins.99")} />
      ) : (
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.id} className="rounded-lg border bg-card p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1">
                  <b>
                    {r.kind === "employee"
                      ? r.employee
                      : `${r.dep_name} (${REL[r.dep_relation ?? ""] ?? ""} — ${r.employee})`}
                  </b>{" "}
                  <span className="text-xs text-muted-foreground">
                    · {r.class} · {r.start_date} {tr("w18.arrow")} {r.end_date}
                    {r.member_no ? (
                      <>
                        {" "}
                        {tr("ins.35")} <bdi dir="ltr">{r.member_no}</bdi>
                      </>
                    ) : null}
                    {r.dep_national_id ? (
                      <>
                        {" "}
                        {tr("ins.36")} <bdi dir="ltr">{r.dep_national_id}</bdi>
                      </>
                    ) : null}
                    {r.end_reason ? ` · ${r.end_reason}` : ""}
                  </span>
                </span>
                <Pill tone={tone(r.status)}>{IN_ST[r.status] ?? r.status}</Pill>
                {d.insurance.manage &&
                  r.status !== "ended" &&
                  !r.end_reason &&
                  end?.id !== r.id && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEnd({ id: r.id, date: today(), reason: "" })}
                    >
                      {tr("ins.37")}
                    </Button>
                  )}
              </div>
              {end?.id === r.id && (
                <form
                  aria-label={tr("ins.100")}
                  className="mt-2 flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!close.isPending) close.mutate();
                  }}
                >
                  <Input
                    aria-label={tr("ins.101")}
                    type="date"
                    className="w-40"
                    value={end.date}
                    onChange={(e) => setEnd({ ...end, date: e.target.value })}
                  />
                  <Input
                    aria-label={tr("ins.102")}
                    placeholder={tr("ins.103")}
                    className="min-w-40 flex-1"
                    value={end.reason}
                    onChange={(e) => setEnd({ ...end, reason: e.target.value })}
                  />
                  <Button size="sm" type="submit" disabled={close.isPending}>
                    {tr("ins.38")}
                  </Button>
                  <Button size="sm" type="button" variant="ghost" onClick={() => setEnd(null)}>
                    {tr("ins.9")}
                  </Button>
                  {r.kind === "employee" && (
                    <span className="w-full text-xs text-muted-foreground">{tr("ins.39")}</span>
                  )}
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
