import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  History,
  ListChecks,
  Plus,
  ShieldCheck,
  Star,
  Target,
  Trash2,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { arabicError, useSession } from "@/lib/session";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { exportPdf, exportXlsx } from "@/lib/export";
import { StarPicker, scoreOf, type FormItem } from "@/components/evaluation/stars";
import {
  ItemBars,
  ProcessFlow,
  ScoreRing,
  TrendChart,
  pctOf5,
} from "@/components/evaluation/charts";
import { VISIT_AXES, visitPercent } from "@/lib/visit-form";
import { useT, t as tr } from "@/i18n";
import { dateShort } from "@/i18n/ws25-fmt";

type Tab = "summary" | "guardians" | "visits" | "monthly" | "forms";
export const Route = createFileRoute("/_authenticated/app/evaluation")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab | undefined } => ({
    tab: (["summary", "guardians", "visits", "monthly", "forms"] as const).find(
      (t) => t === s["tab"],
    ),
  }),
  head: () => ({
    meta: [{ title: tr("ws25.eval.1") }, { name: "description", content: tr("ws25.eval.2") }],
  }),
  component: Page,
});

const rpc = async <T,>(fn: string, args: Record<string, unknown>) => {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw r.error;
  return r.data as unknown as T;
};
const thisMonth = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 7);
const ROLE_LABEL: Record<string, string> = {
  get vice() {
    return tr("ws25.eval.3");
  },
  get supervisor() {
    return tr("ws25.eval.4");
  },
  get admin() {
    return tr("ws25.eval.5");
  },
  get teacher() {
    return tr("ws25.eval.6");
  },
  get ""() {
    return tr("ws25.eval.7");
  },
};
const fmt = (n: unknown) => (n == null ? "—" : Number(n).toFixed(2));

/** What the signed-in person may do here (ev_me → permission tree); every RPC re-checks. */
type Me = {
  owner: boolean;
  org_read: boolean;
  due_day: number;
  caps: Record<string, boolean>;
};
const CapsCtx = createContext<(k: string) => boolean>(() => false);
const useCan = () => useContext(CapsCtx);

function Page() {
  const tx = useT();
  const { active } = useSession();
  const me = useQuery({
    queryKey: ["ev-me", active?.schoolId],
    enabled: !!active?.schoolId && active?.role !== "guardian",
    refetchOnWindowFocus: true,
    queryFn: () => rpc<Me>("ev_me", { _school: active!.schoolId }),
  });
  if (!active) return null;
  if (active.role === "guardian") return <GuardianView />;
  if (me.isLoading) return <LoadingState />;
  const ownerLike = active.role === "org_owner" || !!me.data?.owner || !!me.data?.org_read;
  const can = (k: string) =>
    active.role === "org_owner" || !!me.data?.owner
      ? true
      : !!me.data?.caps?.[k] || (!!me.data?.org_read && k.endsWith(".view"));
  const any = ownerLike || Object.values(me.data?.caps ?? {}).some(Boolean);
  if (!any) return <ForbiddenState />;
  const onlyVisits = ![
    "ev_summary.view",
    "ev_guardian.view",
    "ev_monthly.view",
    "ev_forms.view",
    "ev_forms.edit",
  ].some(can);
  if (onlyVisits)
    return (
      <>
        <PageHeader title={tx("ws25.eval.8")} />
        <p className="mb-3 text-sm">{tx("ws25.eval.9")}</p>
        <Button asChild>
          <Link to="/app/visits">{tx("ws25.eval.10")}</Link>
        </Button>
      </>
    );
  return (
    <CapsCtx.Provider value={can}>
      <StaffView dueDay={me.data?.due_day ?? 25} />
    </CapsCtx.Provider>
  );
}

/* ===================== guardian ===================== */
type GTeacher = {
  teacher_id: string;
  name: string;
  subjects: string;
  rating: {
    answers: Record<string, number | "na">;
    comment: string | null;
    form_version: number;
    updated_at: string;
    revision: number;
  } | null;
};
function GuardianView() {
  const tx = useT();
  const qc = useQueryClient();
  const kids = useQuery({
    queryKey: ["ev-kids"],
    queryFn: () => rpc<{ id: string; name: string }[]>("ev_g_children", {}),
  });
  const [kid, setKid] = useState<string>("");
  useEffect(() => {
    if (!kid && kids.data?.length) setKid(kids.data[0]!.id);
  }, [kids.data, kid]);
  const data = useQuery({
    queryKey: ["ev-gt", kid],
    enabled: !!kid,
    queryFn: () =>
      rpc<{
        form: { id: string; version: number; title: string; items: FormItem[] };
        teachers: GTeacher[];
      }>("ev_g_teachers", { _student: kid }),
  });
  const [open, setOpen] = useState<GTeacher | null>(null);
  const [ans, setAns] = useState<Record<string, number | "na">>({});
  const [comment, setComment] = useState("");
  if (kids.isLoading) return <LoadingState />;
  if (kids.error) return <ErrorState message={arabicError(kids.error as Error)} />;
  if (!kids.data?.length)
    return (
      <>
        <PageHeader title={tx("ws25.eval.11")} />
        <EmptyState title={tx("ws25.eval.12")} />
      </>
    );
  const form = data.data?.form;
  async function save() {
    if (!open || !form) return;
    const r = await supabase.rpc(
      "ev_g_save" as never,
      {
        _student: kid,
        _teacher: open.teacher_id,
        _answers: ans,
        _comment: comment,
      } as never,
    );
    if (r.error) {
      toast.error(arabicError(r.error));
      return;
    }
    toast.success(tx("ws25.eval.13"));
    setOpen(null);
    qc.invalidateQueries({ queryKey: ["ev-gt", kid] });
  }
  if (open && form) {
    const sc = scoreOf(form.items, ans);
    const changed = open.rating && open.rating.form_version !== form.version;
    return (
      <>
        <PageHeader title={tx("ws25.eval.14", { name: open.name })} desc={open.subjects} />
        <div className="mb-4 rounded-lg border bg-muted/40 p-3 text-sm leading-7">
          {tx("ws25.eval.15")}
          <br />
          <b>{tx("ws25.eval.16")}</b> {tx("ws25.eval.17")}
        </div>
        {changed && (
          <p className="mb-3 rounded-md border border-warning/60 bg-warning/10 p-3 text-sm">
            {tx("ws25.eval.18")}
          </p>
        )}
        {form.items.map((i, n) => (
          <fieldset key={i.code} className="mb-3 rounded-lg border bg-card p-3">
            <legend className="px-1 font-semibold">
              {n + 1}. {i.text}
            </legend>
            {i.desc && <p className="mb-2 text-sm text-muted-foreground">{i.desc}</p>}
            <StarPicker
              label={i.text}
              value={ans[i.code]}
              naLabel={i.na ? tx("ws25.eval.19") : undefined}
              onChange={(v) =>
                setAns((a) => {
                  const x = { ...a };
                  if (v === undefined) delete x[i.code];
                  else x[i.code] = v;
                  return x;
                })
              }
            />
          </fieldset>
        ))}
        <Label htmlFor="ev-c">{tx("ws25.eval.20")}</Label>
        <textarea
          id="ev-c"
          className="mb-3 min-h-20 w-full rounded-md border bg-background p-2 text-sm"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <p className="mb-3 text-sm">
          {tx("ws25.eval.21")} {sc.answered} {tx("ws25.eval.22")} {sc.total} (
          {Math.round((sc.answered / sc.total) * 100)}
          {tx("ws25.eval.23")}
          {sc.avg != null && tx("ws25.eval.24", { avg: sc.avg })}
        </p>
        <div className="flex gap-2">
          <Button onClick={save} disabled={!sc.answered}>
            {tx("ws25.eval.25")}
          </Button>
          <Button variant="ghost" onClick={() => setOpen(null)}>
            {tx("ws25.eval.26")}
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader title={tx("ws25.eval.11")} desc={tx("ws25.eval.27")} />
      <div className="mb-4 max-w-xs">
        <Label htmlFor="kid">{tx("ws25.eval.28")}</Label>
        <select
          id="kid"
          className={selectCls("w-full")}
          value={kid}
          onChange={(e) => setKid(e.target.value)}
        >
          {kids.data.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </div>
      {data.isLoading ? (
        <LoadingState />
      ) : data.error ? (
        <ErrorState message={arabicError(data.error as Error)} />
      ) : !data.data?.teachers.length ? (
        <EmptyState title={tx("ws25.eval.29")} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.data.teachers.map((t) => (
            <div key={t.teacher_id} className="rounded-lg border bg-card p-4">
              <div className="font-semibold">{t.name}</div>
              <div className="mb-2 text-sm text-muted-foreground">{t.subjects}</div>
              <div className="mb-3 text-sm">
                {t.rating
                  ? tx("ws25.eval.30", { p0: dateShort(t.rating.updated_at) })
                  : tx("ws25.eval.31")}
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setOpen(t);
                  setAns(t.rating?.answers ?? {});
                  setComment(t.rating?.comment ?? "");
                }}
              >
                {t.rating ? tx("ws25.eval.32") : tx("ws25.eval.33")}
              </Button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* ===================== staff (owner / principal / granted platform) ===================== */
type Summary = {
  month: string;
  teachers: {
    id: string;
    name: string;
    school: string;
    school_id: string;
    ratings: number;
    raters: number;
    students: number;
    g_avg: number | null;
    visits: number;
  }[];
  monthly: {
    school_id: string;
    school: string;
    required: number;
    done: number;
    drafts: number;
  }[];
};
function StaffView({ dueDay }: { dueDay: number }) {
  const tx = useT();
  const { active } = useSession();
  const can = useCan();
  const firstTab: Tab = can("ev_summary.view")
    ? "summary"
    : can("ev_guardian.view")
      ? "guardians"
      : can("ev_monthly.view")
        ? "monthly"
        : "forms";
  const tab = Route.useSearch().tab ?? firstTab;
  const orgId = active!.orgId!;
  const isOwner = active!.role === "org_owner" || active!.role === "platform_admin";
  const [school, setSchool] = useState<string>(isOwner ? "" : (active!.schoolId ?? ""));
  const [month, setMonth] = useState(thisMonth());
  const sum = useQuery({
    queryKey: ["ev-sum", orgId, school, month],
    queryFn: () =>
      rpc<Summary>("ev_summary", {
        _org: orgId,
        _school: school || null,
        _month: month + "-01",
      }),
  });
  const canForms = can("ev_forms.view") || can("ev_forms.edit");
  const allowed: Record<Tab, boolean> = {
    summary: can("ev_summary.view"),
    guardians: can("ev_guardian.view"),
    visits: can("ev_visits.view") || can("ev_visits.execute"),
    monthly: can("ev_monthly.view"),
    forms: canForms,
  };
  const tabs: [Tab, string][] = (
    [
      ["summary", tx("ws25.eval.34")],
      ["guardians", tx("ws25.eval.35")],
      ["visits", tx("ws25.eval.36")],
      ["monthly", tx("ws25.eval.37")],
      ["forms", tx("ws25.eval.38")],
    ] as [Tab, string][]
  ).filter(([k]) => allowed[k]);
  const schools = sum.data
    ? [...new Map(sum.data.monthly.map((m) => [m.school_id, m.school])).entries()]
    : [];
  return (
    <>
      <PageHeader
        title={tabs.find(([k]) => k === tab)?.[1] ?? tx("ws25.eval.8")}
        desc={tx("ws25.eval.39")}
      />
      {tab !== "forms" && tab !== "visits" && (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          {isOwner && (
            <div>
              <Label htmlFor="ev-s">{tx("ws25.eval.40")}</Label>
              <select
                id="ev-s"
                className={selectCls("min-w-48")}
                value={school}
                onChange={(e) => setSchool(e.target.value)}
              >
                <option value="">{tx("ws25.eval.41")}</option>
                {(sum.data?.monthly ?? []).map((m) => (
                  <option key={m.school_id} value={m.school_id}>
                    {m.school}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <Label htmlFor="ev-m">{tx("ws25.eval.42")}</Label>
            <Input
              id="ev-m"
              type="month"
              value={month}
              max={thisMonth()}
              onChange={(e) => setMonth(e.target.value || thisMonth())}
            />
          </div>
        </div>
      )}
      {!allowed[tab] ? (
        <ForbiddenState />
      ) : tab === "visits" ? (
        <div className="rounded-lg border bg-card p-4">
          <p className="mb-3 text-sm">{tx("ws25.eval.43")}</p>
          <Button asChild>
            <Link to="/app/visits">{tx("ws25.eval.10")}</Link>
          </Button>
        </div>
      ) : tab === "forms" ? (
        <FormsTab orgId={orgId} owner={active!.role === "org_owner"} />
      ) : sum.isLoading ? (
        <LoadingState />
      ) : sum.error ? (
        <ErrorState message={arabicError(sum.error as Error)} />
      ) : tab === "summary" ? (
        <SummaryTab s={sum.data!} orgId={orgId} />
      ) : tab === "guardians" ? (
        <GuardiansTab s={sum.data!} orgId={orgId} exportKey="ev_guardian.export" />
      ) : (
        <MonthlyTab
          schools={schools}
          school={school || active!.schoolId || schools[0]?.[0] || ""}
          month={month}
          dueDay={dueDay}
          orgId={orgId}
        />
      )}
    </>
  );
}

function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

function SummaryTab({ s, orgId }: { s: Summary; orgId: string }) {
  const tx = useT();
  const rated = s.teachers.filter((t) => t.ratings > 0);
  const ratings = s.teachers.reduce((a, t) => a + t.ratings, 0);
  const req = s.monthly.reduce((a, m) => a + m.required, 0),
    done = s.monthly.reduce((a, m) => a + m.done, 0),
    drafts = s.monthly.reduce((a, m) => a + m.drafts, 0);
  const past = s.month < thisMonth() + "-01";
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={tx("ws25.eval.44")} value={ratings} hint={tx("ws25.eval.45")} />
        <Kpi label={tx("ws25.eval.46")} value={`${rated.length} / ${s.teachers.length}`} />
        <Kpi label={tx("ws25.eval.47")} value={s.teachers.reduce((a, t) => a + t.visits, 0)} />
        <Kpi
          label={tx("ws25.eval.37")}
          value={`${done} / ${req}`}
          hint={tx("ws25.eval.49", {
            drafts,
            p1: past ? tx("ws25.eval.48", { p0: Math.max(req - done, 0) }) : "",
          })}
        />
      </div>
      <h3 className="mb-2 font-semibold">{tx("ws25.eval.50")}</h3>
      <div className="mb-4 overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th className="p-2 text-start">{tx("ws25.eval.40")}</th>
              <th className="p-2 text-start">{tx("ws25.eval.51")}</th>
              <th className="p-2 text-start">{tx("ws25.eval.52")}</th>
              <th className="p-2 text-start">{tx("ws25.eval.53")}</th>
            </tr>
          </thead>
          <tbody>
            {s.monthly.map((m) => (
              <tr key={m.school_id} className="border-b last:border-0">
                <td className="p-2">{m.school}</td>
                <td className="p-2">{m.required}</td>
                <td className="p-2">{m.done}</td>
                <td className="p-2">{m.drafts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {useCan()("ev_guardian.view") && (
        <GuardiansTab s={s} orgId={orgId} compact exportKey="ev_summary.export" />
      )}
    </>
  );
}

function GuardiansTab({
  s,
  orgId,
  compact,
  exportKey,
}: {
  s: Summary;
  orgId: string;
  compact?: boolean;
  exportKey: string;
}) {
  const tx = useT();
  const canExp = useCan()(exportKey);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const rows = s.teachers.filter((t) => !q || t.name.includes(q));
  const headers = [
    tx("ws25.eval.6"),
    tx("ws25.eval.40"),
    tx("ws25.eval.54"),
    tx("ws25.eval.55"),
    tx("ws25.eval.56"),
    tx("ws25.eval.57"),
    tx("ws25.eval.58"),
  ];
  const data = rows.map((t) => [
    t.name,
    t.school,
    t.ratings,
    t.raters,
    t.students,
    t.g_avg == null ? "—" : Number(t.g_avg).toFixed(2),
    t.visits,
  ]);
  const meta = {
    title: tx("ws25.eval.59"),
    filters: [
      tx("ws25.eval.60", { p0: s.month.slice(0, 7) }),
      q ? tx("ws25.eval.61", { q }) : tx("ws25.eval.62"),
    ],
    note: tx("ws25.eval.63"),
  };
  const exp = async (k: "x" | "p") => {
    const l = await supabase.rpc(
      "ev_export_log" as never,
      { _org: orgId, _what: (compact ? "summary-" : "teachers-") + k } as never,
    );
    if (l.error) {
      toast.error(arabicError(l.error));
      return;
    }
    if (k === "x") exportXlsx(meta, headers, data);
    else await exportPdf(meta, headers, data);
  };
  if (open) return <TeacherFile id={open} onBack={() => setOpen(null)} />;
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{compact ? tx("ws25.eval.64") : tx("ws25.eval.65")}</h3>
        <Input
          className="max-w-56"
          placeholder={tx("ws25.eval.66")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={tx("ws25.eval.66")}
        />
        {canExp && (
          <>
            <Button size="sm" variant="outline" onClick={() => exp("x")}>
              <FileSpreadsheet className="size-4" />
              Excel
            </Button>
            <Button size="sm" variant="outline" onClick={() => exp("p")}>
              <FileText className="size-4" />
              PDF
            </Button>
          </>
        )}
      </div>
      {!rows.length ? (
        <EmptyState title={tx("ws25.eval.67")} />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                {headers.map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="border-b last:border-0">
                  <td className="p-2">{t.name}</td>
                  <td className="p-2">{t.school}</td>
                  <td className="p-2">{t.ratings}</td>
                  <td className="p-2">{t.raters}</td>
                  <td className="p-2">{t.students}</td>
                  <td className="p-2">
                    {fmt(t.g_avg)}
                    {t.ratings > 0 && t.ratings < 5 && (
                      <span className="ms-1 text-xs text-muted-foreground">
                        {tx("ws25.eval.68")}
                      </span>
                    )}
                  </td>
                  <td className="p-2">{t.visits}</td>
                  <td className="p-2 text-end">
                    <Button size="sm" variant="outline" onClick={() => setOpen(t.id)}>
                      {tx("ws25.eval.69")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

type TFile = {
  teacher: { name: string };
  can?: { guardian: boolean; visits: boolean };
  guardian: {
    ratings: number;
    raters: number;
    students: number;
    comments: { comment: string; at: string }[];
    by_version: {
      version: number;
      title: string;
      n: number;
      avg: number | null;
      stars: Record<string, number>;
      items: {
        code: string;
        text: string;
        avg: number | null;
        n: number;
        na: number;
        weight: number;
      }[];
    }[];
  };
  visits: {
    id: string;
    date: string;
    evaluator: string;
    status: string;
    version: number;
    scores: Record<string, number>;
    summary: string | null;
    plan: string | null;
    follow_up: string | null;
    subject: string | null;
    type: string | null;
  }[];
};
function TeacherFile({ id, onBack }: { id: string; onBack: () => void }) {
  const tx = useT();
  const f = useQuery({
    queryKey: ["ev-tf", id],
    queryFn: () => rpc<TFile>("ev_teacher_file", { _teacher: id }),
  });
  const [t, setT] = useState<"g" | "v" | "p">("g");
  if (f.isLoading) return <LoadingState />;
  if (f.error) return <ErrorState message={arabicError(f.error as Error)} />;
  const d = f.data!;
  const pct = (sc: Record<string, number>) => {
    const v = Object.values(sc);
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / (v.length * 5)) * 100) : null;
  };
  return (
    <>
      <Button variant="ghost" size="sm" onClick={onBack} className="mb-2">
        {tx("ws25.eval.70")}
      </Button>
      <h3 className="mb-1 text-lg font-bold">
        {tx("ws25.eval.71")} {d.teacher.name}
      </h3>
      <p className="mb-3 text-sm text-muted-foreground">
        {d.guardian.ratings} {tx("ws25.eval.72")} {d.guardian.raters} {tx("ws25.eval.73")}{" "}
        {d.guardian.students} {tx("ws25.eval.74")}
      </p>
      <TeacherOverview d={d} />
      <div className="mb-3 flex gap-1 border-b">
        {(
          [
            ["g", tx("ws25.eval.75")],
            ["v", tx("ws25.eval.36")],
            ["p", tx("ws25.eval.76")],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setT(k)}
            className={
              "-mb-px border-b-2 px-3 py-2 text-sm " +
              (t === k
                ? "border-primary font-semibold"
                : "border-transparent text-muted-foreground")
            }
          >
            {l}
          </button>
        ))}
      </div>
      {t === "g" &&
        (!d.guardian.by_version.length ? (
          <EmptyState title={tx("ws25.eval.77")} />
        ) : (
          d.guardian.by_version.map((v) => (
            <section key={v.version} className="mb-4 rounded-lg border bg-card p-3">
              <h4 className="font-semibold">
                {v.title} {tx("ws25.eval.78")} {v.version}
              </h4>
              <p className="mb-2 text-sm">
                {tx("ws25.eval.79")} {fmt(v.avg)} {tx("ws25.eval.80")} {v.n}
                {v.n < 5 && tx("ws25.eval.81")}
              </p>
              <p className="mb-2 text-xs text-muted-foreground">
                {tx("ws25.eval.82")}{" "}
                {[5, 4, 3, 2, 1].map((s) => `${s}★ ${v.stars[String(s)] ?? 0}`).join(" · ")}
              </p>
              <table className="w-full text-sm">
                <tbody>
                  {v.items.map((i) => (
                    <tr key={i.code} className="border-t">
                      <td className="py-1.5">
                        {i.text}
                        {i.weight !== 1 && (
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            {tx("ws25.eval.83")} {i.weight})
                          </span>
                        )}
                      </td>
                      <td className="py-1.5">{fmt(i.avg)}</td>
                      <td className="py-1.5 text-xs text-muted-foreground">
                        {i.n} {tx("ws25.eval.84")} {i.na} {tx("ws25.eval.85")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))
        ))}
      {t === "g" && d.guardian.comments.length > 0 && (
        <section className="rounded-lg border bg-card p-3">
          <h4 className="mb-2 font-semibold">{tx("ws25.eval.86")}</h4>
          {d.guardian.comments.map((c, i) => (
            <p key={i} className="border-t py-1.5 text-sm">
              {c.comment}
            </p>
          ))}
        </section>
      )}
      {t === "v" &&
        (!d.visits.length ? (
          <EmptyState title={tx("ws25.eval.87")} />
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="p-2 text-start">{tx("ws25.eval.88")}</th>
                  <th className="p-2 text-start">{tx("ws25.eval.89")}</th>
                  <th className="p-2 text-start">{tx("ws25.eval.90")}</th>
                  <th className="p-2 text-start">{tx("ws25.eval.91")}</th>
                  <th className="p-2 text-start">{tx("ws25.eval.92")}</th>
                  <th className="p-2 text-start">{tx("ws25.eval.93")}</th>
                </tr>
              </thead>
              <tbody>
                {d.visits.map((v) => (
                  <tr key={v.id} className="border-b last:border-0">
                    <td className="p-2">
                      <bdi dir="ltr">{v.date}</bdi>
                    </td>
                    <td className="p-2">{v.evaluator}</td>
                    <td className="p-2">
                      {[v.subject, v.type].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td className="p-2">
                      {pct(v.scores) ?? "—"}
                      {tx("ws25.eval.94")}
                    </td>
                    <td className="p-2">
                      {v.status === "approved" ? tx("ws25.eval.95") : tx("ws25.eval.96")}
                    </td>
                    <td className="p-2">{v.version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      {t === "p" &&
        (d.visits.filter((v) => v.plan).length ? (
          d.visits
            .filter((v) => v.plan)
            .map((v) => (
              <div key={v.id} className="mb-2 rounded-lg border bg-card p-3 text-sm">
                <b>
                  {tx("ws25.eval.97")} <bdi dir="ltr">{v.date}</bdi>
                </b>
                <p className="whitespace-pre-wrap">{v.plan}</p>
                {v.follow_up && (
                  <p className="text-muted-foreground">
                    {tx("ws25.eval.98")} <bdi dir="ltr">{v.follow_up}</bdi>
                  </p>
                )}
              </div>
            ))
        ) : (
          <EmptyState title={tx("ws25.eval.99")} hint={tx("ws25.eval.100")} />
        ))}
    </>
  );
}

/* ---------- monthly ---------- */
type MStaff = {
  user_id: string;
  name: string;
  role_key: string;
  status: string | null;
  id: string | null;
  avg: number | null;
  pct: number | null;
  version: number | null;
};
function MonthlyTab({
  schools,
  school,
  month,
  dueDay,
  orgId,
}: {
  schools: [string, string][];
  school: string;
  month: string;
  dueDay: number;
  orgId: string;
}) {
  const tx = useT();
  const qc = useQueryClient();
  const can = useCan();
  const canEdit = can("ev_monthly.execute"),
    canApprove = can("ev_monthly.approve"),
    canFix = can("ev_monthly.edit");
  const overdue =
    month < thisMonth() ||
    (month === thisMonth() &&
      Number(new Date(Date.now() + 3 * 3600e3).toISOString().slice(8, 10)) > dueDay);
  const [sch, setSch] = useState(school);
  useEffect(() => setSch(school), [school]);
  const staff = useQuery({
    queryKey: ["ev-ms", sch, month],
    enabled: !!sch,
    queryFn: () => rpc<MStaff[]>("ev_m_staff", { _school: sch, _month: month + "-01" }),
  });
  const [ed, setEd] = useState<{
    p: MStaff;
    form: { items: FormItem[]; title: string; version: number };
    ans: Record<string, number | "na">;
    na: Record<string, string>;
    notes: string;
    approved: boolean;
    version: number;
    history: unknown[];
  } | null>(null);
  async function open(p: MStaff) {
    try {
      if (p.id) {
        const g = await rpc<{
          form_snapshot: { items: FormItem[]; title: string; version: number };
          answers: Record<string, number | "na">;
          na_reasons: Record<string, string>;
          notes: string | null;
          status: string;
          version: number;
          history: unknown[];
        }>("ev_m_get", { _id: p.id });
        setEd({
          p,
          form: g.form_snapshot,
          ans: g.answers,
          na: g.na_reasons,
          notes: g.notes ?? "",
          approved: g.status === "approved",
          version: g.version,
          history: g.history,
        });
      } else {
        const f = await rpc<{
          items: FormItem[];
          title: string;
          version: number;
        } | null>("ev_m_form", { _school: sch, _role: p.role_key });
        if (!f) {
          toast.error(tx("ws25.eval.101"));
          return;
        }
        setEd({
          p,
          form: f,
          ans: {},
          na: {},
          notes: "",
          approved: false,
          version: 1,
          history: [],
        });
      }
    } catch (e) {
      toast.error(arabicError(e as Error));
    }
  }
  async function mexp(k: "x" | "p") {
    const l = await supabase.rpc(
      "ev_export_log" as never,
      { _org: orgId, _what: "monthly-" + k } as never,
    );
    if (l.error) {
      toast.error(arabicError(l.error));
      return;
    }
    const headers = [
      tx("ws25.eval.102"),
      tx("ws25.eval.103"),
      tx("ws25.eval.92"),
      tx("ws25.eval.104"),
      tx("ws25.eval.105"),
    ];
    const rows = (staff.data ?? []).map((p) => [
      p.name || "—",
      ROLE_LABEL[p.role_key] ?? p.role_key,
      p.status === "approved"
        ? tx("ws25.eval.106")
        : p.status === "draft"
          ? tx("ws25.eval.107")
          : overdue
            ? tx("ws25.eval.108")
            : tx("ws25.eval.109"),
      p.status === "approved" && p.avg != null ? Number(p.avg).toFixed(2) : "—",
      p.status === "approved" && p.pct != null ? `${p.pct}%` : "—",
    ]);
    const meta = {
      title: tx("ws25.eval.37"),
      filters: [tx("ws25.eval.110", { month }), tx("ws25.eval.111", { dueDay })],
      note: tx("ws25.eval.112"),
    };
    if (k === "x") exportXlsx(meta, headers, rows);
    else await exportPdf(meta, headers, rows);
  }
  async function save(approve: boolean) {
    if (!ed) return;
    let reason: string | null = null;
    if (ed.approved) {
      reason = await askText(tx("ws25.eval.113"), { required: true });
      if (!reason) return;
    } else if (approve && !(await ask(tx("ws25.eval.114")))) return;
    const r = await supabase.rpc(
      "ev_m_save" as never,
      {
        _school: sch,
        _user: ed.p.user_id,
        _role: ed.p.role_key,
        _month: month + "-01",
        _answers: ed.ans,
        _na: ed.na,
        _notes: ed.notes || null,
        _approve: approve || ed.approved,
        _reason: reason,
      } as never,
    );
    if (r.error) {
      toast.error(arabicError(r.error));
      return;
    }
    toast.success(approve || ed.approved ? tx("ws25.eval.115") : tx("ws25.eval.116"));
    setEd(null);
    qc.invalidateQueries({ queryKey: ["ev-ms"] });
    qc.invalidateQueries({ queryKey: ["ev-sum"] });
  }
  if (ed) {
    const sc = scoreOf(ed.form.items, ed.ans);
    return (
      <>
        <h3 className="mb-1 text-lg font-bold">
          {ed.p.name} — {ROLE_LABEL[ed.p.role_key]} — {month}
        </h3>
        <p className="mb-3 text-sm text-muted-foreground">
          {ed.form.title} {tx("ws25.eval.117")} {ed.form.version})
          {ed.approved && tx("ws25.eval.118", { version: ed.version })}
          {tx("ws25.eval.119")}
        </p>
        <StaffFile
          sch={sch}
          p={ed.p}
          month={month}
          form={ed.form}
          ans={ed.ans}
          approved={ed.approved}
          version={ed.version}
          saved={!!ed.p.id}
          history={ed.history.length}
        />
        {ed.form.items.map((i) => (
          <fieldset key={i.code} className="mb-3 rounded-lg border bg-card p-3" disabled={!canEdit}>
            <legend className="px-1 font-semibold">{i.text}</legend>
            {i.desc && <p className="mb-2 text-sm text-muted-foreground">{i.desc}</p>}
            <StarPicker
              label={i.text}
              value={ed.ans[i.code]}
              naLabel={i.na ? tx("ws25.eval.120") : undefined}
              onChange={(v) =>
                setEd((e) => {
                  if (!e) return e;
                  const a = { ...e.ans };
                  if (v === undefined) delete a[i.code];
                  else a[i.code] = v;
                  return { ...e, ans: a };
                })
              }
            />
            {ed.ans[i.code] === "na" && (
              <Input
                className="mt-2"
                placeholder={tx("ws25.eval.121")}
                value={ed.na[i.code] ?? ""}
                onChange={(e) => setEd({ ...ed, na: { ...ed.na, [i.code]: e.target.value } })}
              />
            )}
          </fieldset>
        ))}
        <Label htmlFor="ev-n">{tx("ws25.eval.122")}</Label>
        <textarea
          id="ev-n"
          disabled={!canEdit}
          className="mb-3 min-h-20 w-full rounded-md border bg-background p-2 text-sm"
          value={ed.notes}
          onChange={(e) => setEd({ ...ed, notes: e.target.value })}
        />
        <p className="mb-3 text-sm">
          {tx("ws25.eval.21")} {sc.answered} {tx("ws25.eval.22")} {sc.total} {tx("ws25.eval.123")}{" "}
          {sc.avg ?? "—"} {tx("ws25.eval.124")}
          {sc.avg != null && tx("ws25.eval.125", { p0: pctOf5(sc.avg) ?? "" })}
          {ed.history.length > 0 && tx("ws25.eval.126", { length: ed.history.length })}
        </p>
        <div className="flex flex-wrap gap-2">
          {canEdit &&
            (ed.approved ? (
              canFix && <Button onClick={() => save(true)}>{tx("ws25.eval.127")}</Button>
            ) : (
              <>
                {canApprove && <Button onClick={() => save(true)}>{tx("ws25.eval.128")}</Button>}
                <Button variant="outline" onClick={() => save(false)}>
                  {tx("ws25.eval.129")}
                </Button>
              </>
            ))}
          <Button variant="ghost" onClick={() => setEd(null)}>
            {tx("ws25.eval.26")}
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      {schools.length > 1 && (
        <div className="mb-3 max-w-xs">
          <Label htmlFor="ev-ms">{tx("ws25.eval.130")}</Label>
          <select
            id="ev-ms"
            className={selectCls("w-full")}
            value={sch}
            onChange={(e) => setSch(e.target.value)}
          >
            {schools.map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-secondary px-3 py-1 text-xs">
          {tx("ws25.eval.131")} {dueDay} {tx("ws25.eval.132")}
        </span>
        {can("ev_monthly.export") && !!staff.data?.length && (
          <>
            <Button size="sm" variant="outline" onClick={() => mexp("x")}>
              <FileSpreadsheet className="size-4" />
              Excel
            </Button>
            <Button size="sm" variant="outline" onClick={() => mexp("p")}>
              <FileText className="size-4" />
              PDF
            </Button>
          </>
        )}
      </div>
      <p className="mb-3 text-sm text-muted-foreground">{tx("ws25.eval.133")}</p>
      {staff.isLoading ? (
        <LoadingState />
      ) : staff.error ? (
        <ErrorState message={arabicError(staff.error as Error)} />
      ) : !staff.data?.length ? (
        <EmptyState title={tx("ws25.eval.134")} />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="p-2 text-start">{tx("ws25.eval.102")}</th>
                <th className="p-2 text-start">{tx("ws25.eval.103")}</th>
                <th className="p-2 text-start">{tx("ws25.eval.92")}</th>
                <th className="p-2 text-start">{tx("ws25.eval.135")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {staff.data.map((p) => (
                <tr key={p.user_id + p.role_key} className="border-b last:border-0">
                  <td className="p-2">{p.name || "—"}</td>
                  <td className="p-2">{ROLE_LABEL[p.role_key]}</td>
                  <td className="p-2">
                    {p.status === "approved"
                      ? tx("ws25.eval.106")
                      : p.status === "draft"
                        ? tx("ws25.eval.107")
                        : overdue
                          ? tx("ws25.eval.108")
                          : tx("ws25.eval.109")}
                  </td>
                  <td className="p-2" data-score>
                    {p.status && p.avg != null ? (
                      <ScoreCell
                        avg={Number(p.avg)}
                        pct={Number(p.pct)}
                        draft={p.status !== "approved"}
                      />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="p-2 text-end">
                    <Button size="sm" variant="outline" onClick={() => open(p)}>
                      {p.status
                        ? canEdit
                          ? tx("ws25.eval.136")
                          : tx("ws25.eval.137")
                        : canEdit
                          ? tx("ws25.eval.33")
                          : "—"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------- forms editor ---------- */
type EvForm = {
  id: string;
  kind: string;
  role_key: string;
  version: number;
  title: string;
  description: string | null;
  items: FormItem[];
  status: string;
  published_at: string | null;
};
function FormsTab({ orgId, owner }: { orgId: string; owner: boolean }) {
  const tx = useT();
  const qc = useQueryClient();
  const can = useCan();
  const canEdit = can("ev_forms.edit"),
    canPub = can("ev_forms.publish");
  const forms = useQuery({
    queryKey: ["ev-forms", orgId],
    queryFn: () => rpc<EvForm[]>("ev_forms_list", { _org: orgId }),
  });
  const [ed, setEd] = useState<{
    kind: string;
    role_key: string;
    title: string;
    description: string;
    items: FormItem[];
    preview: boolean;
  } | null>(null);
  if (forms.isLoading) return <LoadingState />;
  if (forms.error) return <ErrorState message={arabicError(forms.error as Error)} />;
  const groups = [...new Map(forms.data!.map((f) => [f.kind + "|" + f.role_key, f])).keys()];
  async function save(publish: boolean) {
    if (!ed) return;
    if (publish && !(await ask(tx("ws25.eval.138")))) return;
    const r = await supabase.rpc(
      "ev_form_save" as never,
      {
        _org: orgId,
        _kind: ed.kind,
        _role: ed.role_key,
        _title: ed.title,
        _desc: ed.description || null,
        _items: ed.items,
        _publish: publish,
      } as never,
    );
    if (r.error) {
      toast.error(arabicError(r.error));
      return;
    }
    toast.success(publish ? tx("ws25.eval.139") : tx("ws25.eval.116"));
    setEd(null);
    qc.invalidateQueries({ queryKey: ["ev-forms"] });
  }
  if (ed) {
    const set = (i: number, p: Partial<FormItem>) =>
      setEd({
        ...ed,
        items: ed.items.map((x, k) => (k === i ? { ...x, ...p } : x)),
      });
    const mv = (i: number, d: number) => {
      const a = [...ed.items];
      const j = i + d;
      if (j < 0 || j >= a.length) return;
      [a[i], a[j]] = [a[j]!, a[i]!];
      setEd({ ...ed, items: a });
    };
    if (ed.preview)
      return (
        <>
          <h3 className="mb-3 text-lg font-bold">
            {tx("ws25.eval.140")} {ed.title}
          </h3>
          {ed.items.map((i, n) => (
            <fieldset key={i.code} className="mb-2 rounded-lg border bg-card p-3">
              <legend className="px-1 font-semibold">
                {n + 1}. {i.text}
                {(i.weight ?? 1) !== 1 && tx("ws25.eval.141", { weight: i.weight ?? "" })}
              </legend>
              {i.desc && <p className="mb-2 text-sm text-muted-foreground">{i.desc}</p>}
              <StarPicker
                label={i.text}
                value={undefined}
                onChange={() => {}}
                naLabel={i.na ? tx("ws25.eval.120") : undefined}
              />
            </fieldset>
          ))}
          <Button variant="outline" onClick={() => setEd({ ...ed, preview: false })}>
            {tx("ws25.eval.142")}
          </Button>
        </>
      );
    return (
      <>
        <h3 className="mb-2 text-lg font-bold">
          {tx("ws25.eval.143")}{" "}
          {ed.kind === "guardian"
            ? tx("ws25.eval.7")
            : tx("ws25.eval.144", { p0: ROLE_LABEL[ed.role_key] ?? "" })}
        </h3>
        <p className="mb-3 text-sm text-muted-foreground">{tx("ws25.eval.145")}</p>
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          <div>
            <Label>{tx("ws25.eval.146")}</Label>
            <Input value={ed.title} onChange={(e) => setEd({ ...ed, title: e.target.value })} />
          </div>
          <div>
            <Label>{tx("ws25.eval.147")}</Label>
            <Input
              value={ed.description}
              onChange={(e) => setEd({ ...ed, description: e.target.value })}
            />
          </div>
        </div>
        {ed.items.map((i, k) => (
          <div
            key={i.code}
            className="mb-2 grid gap-2 rounded-lg border bg-card p-3 md:grid-cols-[1fr_1.5fr_auto]"
          >
            <Input
              aria-label={tx("ws25.eval.148")}
              value={i.text}
              onChange={(e) => set(k, { text: e.target.value })}
            />
            <Input
              aria-label={tx("ws25.eval.149")}
              value={i.desc ?? ""}
              onChange={(e) => set(k, { desc: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={!!i.na}
                  onChange={(e) => set(k, { na: e.target.checked })}
                />
                {tx("ws25.eval.120")}
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={i.required !== false}
                  onChange={(e) => set(k, { required: e.target.checked })}
                />
                {tx("ws25.eval.150")}
              </label>
              <Input
                aria-label={tx("ws25.eval.151")}
                type="number"
                min={0.1}
                step={0.5}
                className="w-20"
                value={i.weight ?? 1}
                onChange={(e) => set(k, { weight: Number(e.target.value) || 1 })}
              />
              <Button
                size="icon"
                variant="ghost"
                aria-label={tx("ws25.eval.152")}
                onClick={() => mv(k, -1)}
              >
                <ArrowUp className="size-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={tx("ws25.eval.153")}
                onClick={() => mv(k, 1)}
              >
                <ArrowDown className="size-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={tx("ws25.eval.154")}
                onClick={() => setEd({ ...ed, items: ed.items.filter((_, j) => j !== k) })}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>
        ))}
        <Button
          variant="outline"
          className="mb-3"
          onClick={() =>
            setEd({
              ...ed,
              items: [...ed.items, { code: "q" + Date.now().toString(36), text: "", na: true }],
            })
          }
        >
          <Plus className="size-4" />
          {tx("ws25.eval.155")}
        </Button>
        <div className="flex flex-wrap gap-2">
          {canPub && <Button onClick={() => save(true)}>{tx("ws25.eval.156")}</Button>}
          <Button variant="outline" onClick={() => save(false)}>
            {tx("ws25.eval.129")}
          </Button>
          <Button variant="outline" onClick={() => setEd({ ...ed, preview: true })}>
            {tx("ws25.eval.157")}
          </Button>
          <Button variant="ghost" onClick={() => setEd(null)}>
            {tx("ws25.eval.158")}
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      <CycleSettings orgId={orgId} owner={owner} />
      {!canEdit && (
        <p className="mb-3 rounded-md border bg-muted/40 p-2 text-sm">{tx("ws25.eval.159")}</p>
      )}
      <p className="mb-3 text-sm text-muted-foreground">{tx("ws25.eval.160")}</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {canEdit &&
          [["monthly", "teacher"]]
            .filter(([k, r]) => !groups.includes(k + "|" + r))
            .map(([k, r]) => (
              <Button
                key={r}
                variant="outline"
                size="sm"
                onClick={() =>
                  setEd({
                    kind: k!,
                    role_key: r!,
                    title: tx("ws25.eval.161"),
                    description: "",
                    items: [],
                    preview: false,
                  })
                }
              >
                <Plus className="size-4" />
                {tx("ws25.eval.162")}
              </Button>
            ))}
      </div>
      {groups.map((g) => {
        const vs = forms.data!.filter((f) => f.kind + "|" + f.role_key === g);
        const cur =
          vs.find((f) => f.status === "draft") ??
          vs.find((f) => f.status === "published") ??
          vs[0]!;
        return (
          <section key={g} className="mb-3 rounded-lg border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">
                {cur.kind === "guardian"
                  ? tx("ws25.eval.163")
                  : tx("ws25.eval.164", { p0: ROLE_LABEL[cur.role_key] ?? "" })}
              </h3>
              {canEdit && (
                <Button
                  size="sm"
                  onClick={() =>
                    setEd({
                      kind: cur.kind,
                      role_key: cur.role_key,
                      title: cur.title,
                      description: cur.description ?? "",
                      items: cur.items,
                      preview: false,
                    })
                  }
                >
                  {cur.status === "draft" ? tx("ws25.eval.165") : tx("ws25.eval.166")}
                </Button>
              )}
            </div>
            <ul className="mt-2 text-sm">
              {vs.map((f) => (
                <li key={f.id}>
                  {tx("ws25.eval.93")} {f.version} · {f.items.length} {tx("ws25.eval.167")}{" "}
                  {f.status === "published"
                    ? tx("ws25.eval.168")
                    : f.status === "draft"
                      ? tx("ws25.eval.107")
                      : tx("ws25.eval.169")}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/* ---------- evaluation file visuals ---------- */
function ScoreCell({ avg, pct, draft }: { avg: number; pct: number; draft: boolean }) {
  const tx = useT();
  return (
    <div
      className={"flex min-w-36 items-center gap-2 " + (draft ? "opacity-60" : "")}
      title={draft ? tx("ws25.eval.170") : tx("ws25.eval.171")}
    >
      <span className="font-semibold tabular-nums">{avg.toFixed(2)} / 5</span>
      <span
        className={
          "rounded-full px-2 py-0.5 text-xs font-bold tabular-nums " +
          (pct >= 80
            ? "bg-success/15 text-success"
            : pct >= 60
              ? "bg-primary/10 text-primary"
              : "bg-warning/20 text-foreground")
        }
      >
        {pct}
        {tx("ws25.eval.94")}
      </span>
      {draft && <span className="text-[11px] text-muted-foreground">{tx("ws25.eval.107")}</span>}
    </div>
  );
}

function TeacherOverview({ d }: { d: TFile }) {
  const tx = useT();
  const latest = d.guardian.by_version[d.guardian.by_version.length - 1];
  const approved = d.visits.filter((v) => v.status === "approved");
  const base = approved.length ? approved : d.visits;
  const lastVisit = base[base.length - 1];
  let n = 0;
  const axes = VISIT_AXES.map((a) => {
    const codes = a.items.map(() => "c" + ++n);
    const vals = base.flatMap((v) =>
      codes
        .map((c) => v.scores[c])
        .filter((x): x is number => typeof x === "number" && x >= 1 && x <= 5),
    );
    return {
      label: a.title.replace(/^المحور [^:]+:\s*/, ""),
      value: vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null,
    };
  });
  const hasPlan = d.visits.some((v) => v.plan);
  return (
    <div className="mb-5 space-y-3">
      <section
        aria-label={tx("ws25.eval.172")}
        className="rounded-xl border bg-gradient-to-l from-secondary/70 via-card to-card p-4"
      >
        <h4 className="text-sm font-bold text-primary">{tx("ws25.eval.173")}</h4>
        <p className="mb-3 text-xs text-muted-foreground">{tx("ws25.eval.174")}</p>
        <div className="grid gap-3 md:grid-cols-3">
          <SourceCard
            icon={Users}
            title={tx("ws25.eval.175")}
            desc={tx("ws25.eval.176")}
            meta={
              d.can?.guardian === false
                ? tx("ws25.eval.177")
                : tx("ws25.eval.178", { ratings: d.guardian.ratings })
            }
            on={!!d.guardian.ratings}
          />
          <SourceCard
            icon={ClipboardCheck}
            title={tx("ws25.eval.36")}
            desc={tx("ws25.eval.179")}
            meta={
              d.can?.visits === false
                ? tx("ws25.eval.177")
                : tx("ws25.eval.181", {
                    length: d.visits.length,
                    length_: approved.length,
                    p2: hasPlan ? tx("ws25.eval.180") : "",
                  })
            }
            on={!!d.visits.length}
          />
          <SourceCard
            icon={Star}
            title={tx("ws25.eval.37")}
            desc={tx("ws25.eval.182")}
            meta={tx("ws25.eval.183")}
            on={false}
          />
        </div>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <ScoreRing
          label={tx("ws25.eval.184")}
          pct={pctOf5(latest?.avg ?? null)}
          sub={
            latest
              ? tx("ws25.eval.186", {
                  p0: fmt(latest.avg),
                  n: latest.n,
                  p2: latest.n < 5 ? tx("ws25.eval.185") : "",
                })
              : tx("ws25.eval.187")
          }
        />
        <ScoreRing
          label={approved.length ? tx("ws25.eval.188") : tx("ws25.eval.189")}
          pct={lastVisit ? visitPercent(lastVisit.scores) : null}
          sub={lastVisit ? lastVisit.date : tx("ws25.eval.87")}
        />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <ItemBars title={tx("ws25.eval.190")} items={axes} />
        <TrendChart
          title={tx("ws25.eval.191")}
          empty={tx("ws25.eval.192")}
          points={d.visits.map((v) => ({
            label: v.date.slice(5),
            pct: visitPercent(v.scores),
          }))}
        />
      </div>
      {latest && (
        <ItemBars
          title={tx("ws25.eval.193", {
            title: latest.title,
            version: latest.version,
          })}
          items={latest.items.map((i) => ({
            label: i.text,
            value: i.avg,
            note: `(${i.n})`,
          }))}
        />
      )}
    </div>
  );
}

function StaffFile({
  sch,
  p,
  month,
  form,
  ans,
  approved,
  version,
  saved,
  history,
}: {
  sch: string;
  p: MStaff;
  month: string;
  form: { items: FormItem[]; title: string; version: number };
  ans: Record<string, number | "na">;
  approved: boolean;
  version: number;
  saved: boolean;
  history: number;
}) {
  const tx = useT();
  const hist = useQuery({
    queryKey: ["ev-mp", sch, p.user_id, p.role_key],
    queryFn: () =>
      rpc<{ month: string; status: string; pct: number | null }[]>("ev_m_person", {
        _school: sch,
        _user: p.user_id,
        _role: p.role_key,
      }),
  });
  const sc = scoreOf(form.items, ans);
  return (
    <div className="mb-5 space-y-3">
      <ProcessFlow
        title={tx("ws25.eval.194")}
        steps={[
          {
            title: tx("ws25.eval.195"),
            desc: tx("ws25.eval.196"),
            icon: ListChecks,
            state: "done",
            meta: tx("ws25.eval.197", { version: form.version }),
          },
          {
            title: tx("ws25.eval.198"),
            desc: tx("ws25.eval.199"),
            icon: Star,
            state: saved ? "done" : "current",
            meta: tx("ws25.eval.200", {
              answered: sc.answered,
              total: sc.total,
            }),
          },
          {
            title: tx("ws25.eval.201"),
            desc: tx("ws25.eval.202"),
            icon: ShieldCheck,
            state: approved ? "done" : saved ? "current" : "todo",
            meta: approved
              ? tx("ws25.eval.106")
              : saved
                ? tx("ws25.eval.107")
                : tx("ws25.eval.203"),
          },
          {
            title: tx("ws25.eval.204"),
            desc: tx("ws25.eval.205"),
            icon: History,
            state: history ? "done" : "todo",
            meta: tx("ws25.eval.206", { version }),
          },
        ]}
      />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,16rem)_1fr]">
        <ScoreRing
          label={tx("ws25.eval.207", { month })}
          pct={pctOf5(sc.avg)}
          sub={
            sc.avg != null
              ? tx("ws25.eval.209", {
                  avg: sc.avg,
                  p1: approved ? "" : tx("ws25.eval.208"),
                })
              : tx("ws25.eval.210")
          }
        />
        <TrendChart
          title={tx("ws25.eval.211")}
          empty={hist.isLoading ? tx("ws25.eval.212") : tx("ws25.eval.213")}
          points={(hist.data ?? []).map((h) => ({
            label: h.month,
            pct: h.pct == null ? null : Number(h.pct),
          }))}
        />
      </div>
      <ItemBars
        title={tx("ws25.eval.214")}
        items={form.items
          .filter((i) => (i as { type?: string }).type !== "section")
          .map((i) => ({
            label: i.text,
            value: typeof ans[i.code] === "number" ? (ans[i.code] as number) : null,
            note: ans[i.code] === "na" ? tx("ws25.eval.120") : undefined,
          }))}
      />
    </div>
  );
}

function CycleSettings({ orgId, owner }: { orgId: string; owner: boolean }) {
  const tx = useT();
  const qc = useQueryClient();
  const st = useQuery({
    queryKey: ["ev-set", orgId],
    queryFn: () =>
      rpc<{ due_day: number; reminders: boolean } | null>("ev_settings_get", {
        _org: orgId,
      }),
  });
  const [d, setD] = useState<number | null>(null);
  const [rem, setRem] = useState<boolean | null>(null);
  if (!st.data) return null;
  const day = d ?? st.data.due_day,
    on = rem ?? st.data.reminders;
  async function save() {
    const r = await supabase.rpc(
      "ev_settings_save" as never,
      { _org: orgId, _due_day: day, _reminders: on } as never,
    );
    if (r.error) {
      toast.error(arabicError(r.error));
      return;
    }
    toast.success(tx("ws25.eval.215"));
    qc.invalidateQueries({ queryKey: ["ev-set"] });
    qc.invalidateQueries({ queryKey: ["ev-me"] });
  }
  return (
    <section className="mb-4 rounded-lg border bg-card p-3" aria-label={tx("ws25.eval.216")}>
      <h3 className="mb-2 font-semibold">{tx("ws25.eval.216")}</h3>
      <p className="mb-2 text-sm text-muted-foreground">{tx("ws25.eval.217")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="ev-due">{tx("ws25.eval.218")}</Label>
          <Input
            id="ev-due"
            type="number"
            min={1}
            max={28}
            className="w-24"
            disabled={!owner}
            value={day}
            onChange={(e) => setD(Number(e.target.value))}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            disabled={!owner}
            checked={on}
            onChange={(e) => setRem(e.target.checked)}
          />
          {tx("ws25.eval.219")}
        </label>
        {owner && (
          <Button size="sm" onClick={save}>
            {tx("ws25.eval.220")}
          </Button>
        )}
        {!owner && <span className="text-xs text-muted-foreground">{tx("ws25.eval.221")}</span>}
      </div>
    </section>
  );
}

function SourceCard({
  icon: I,
  title,
  desc,
  meta,
  on,
}: {
  icon: typeof Users;
  title: string;
  desc: string;
  meta: string;
  on: boolean;
}) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="mb-1 flex items-center gap-2">
        <span
          className={
            "grid size-8 place-items-center rounded-full " +
            (on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")
          }
        >
          <I className="size-4" />
        </span>
        <span className="text-sm font-semibold">{title}</span>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">{desc}</p>
      <p className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
        {meta}
      </p>
    </div>
  );
}
