import { useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  HeartPulse,
  Home,
  Pill,
  Search,
  Stethoscope,
} from "lucide-react";
import { toast } from "sonner";
import { rpc } from "@/components/hr/shared";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession } from "@/lib/session";
import { exportPdf, exportXlsx } from "@/lib/export";
import { EVENT_KINDS, HealthFile } from "@/components/health/health-file";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/ws26";

type Row = {
  id: string;
  name: string;
  national_id: string | null;
  section: string | null;
  blood: string | null;
  allergies: string | null;
  conditions: { name: string; severity: string }[];
  meds: number;
  school_meds: number;
  last_event: string | null;
  has_file: boolean;
};
type Today = {
  doses: {
    med_id: string;
    student_id: string;
    student: string;
    name: string;
    dose: string | null;
    time: string;
    given: boolean;
  }[];
  visits_today: number;
  sent_home_today: number;
  recent: {
    id: string;
    student_id: string;
    student: string;
    kind: string;
    summary: string;
    at: string;
  }[];
  can_record: boolean;
  can_manage: boolean;
  can_export: boolean;
};
const FLAGS: [string, string][] = lz(() => [
  ["", tr("ws26.health_health_desk.844")],
  ["conditions", tr("ws26.health_health_desk.845")],
  ["allergies", tr("ws26.health_health_desk.846")],
  ["meds", tr("ws26.health_health_desk.847")],
  ["school_meds", tr("ws26.health_health_desk.848")],
  ["nofile", tr("ws26.health_health_desk.849")],
]);

export function HealthDesk() {
  const ti = useT();
  const { active } = useSession();
  const school = active?.schoolId ?? null;
  const [q, setQ] = useState("");
  const [flag, setFlag] = useState("");
  const today = useQuery({
    queryKey: ["health-today", school],
    enabled: !!school,
    queryFn: () => rpc<Today>("health_today", { _school: school }),
  });
  const list = useQuery({
    queryKey: ["health-list", school, q, flag],
    enabled: !!school && !today.error,
    queryFn: () =>
      rpc<Row[]>("health_students", {
        _school: school,
        _q: q || null,
        _flag: flag || null,
      }),
  });
  if (!active) return null;
  if (!school) return <EmptyState title={ti("ws26.health_health_desk.850")} />;
  if (today.isLoading) return <LoadingState />;
  if (today.error)
    return /غير مصرح/.test(arabicError(today.error)) ? (
      <ForbiddenState />
    ) : (
      <ErrorState message={arabicError(today.error)} onRetry={() => today.refetch()} />
    );
  const t = today.data!;
  const rows = list.data ?? [];
  const pending = t.doses.filter((d) => !d.given).length;
  const doExport = (kind: "xlsx" | "pdf") => {
    const h = [
      ti("ws26.guidance_reports.329"),
      ti("ws26.guidance_referral_wizard.621"),
      ti("ws26.health_health_desk.851"),
      ti("ws26.health_health_desk.852"),
      ti("ws26.guidance_cases.519"),
      ti("ws26.health_health_desk.853"),
      ti("ws26.health_health_desk.854"),
    ];
    const r = rows.map((x) => [
      x.name,
      x.section,
      x.blood,
      x.allergies,
      x.conditions.map((c) => c.name).join(ti("ws26.classrooms_section_id.62")),
      x.meds,
      x.school_meds,
    ]);
    const meta = {
      title: ti("ws26.health_health_desk.855"),
      school: active.schoolName,
      filters: [FLAGS.find((f) => f[0] === flag)?.[1] ?? "", q].filter(Boolean),
    };
    if (kind === "xlsx") {
      exportXlsx(meta, h, r);
    } else {
      exportPdf(meta, h, r);
    }
  };
  return (
    <div>
      <PageHeader
        eyebrow={ti("ws26.health_health_desk.856")}
        title={ti("ws26.health_health_desk.857")}
        desc={ti("ws26.health_health_desk.858")}
        action={
          t.can_export ? (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => doExport("xlsx")}>
                <Download className="size-4" />
                Excel
              </Button>
              <Button variant="outline" size="sm" onClick={() => doExport("pdf")}>
                <Download className="size-4" />
                PDF
              </Button>
            </div>
          ) : undefined
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          icon={Pill}
          label={ti("ws26.health_health_desk.859")}
          value={pending}
          tone={pending ? "warn" : "ok"}
        />
        <Kpi icon={Stethoscope} label={ti("ws26.health_health_desk.860")} value={t.visits_today} />
        <Kpi icon={Home} label={ti("ws26.health_health_desk.861")} value={t.sent_home_today} />
        <Kpi
          icon={AlertTriangle}
          label={ti("ws26.health_health_desk.862")}
          value={rows.filter((r) => r.conditions.length).length}
        />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <section className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="absolute start-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                className="ps-9"
                placeholder={ti("ws26.health_health_desk.863")}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <select
              className={selectCls("w-auto")}
              value={flag}
              onChange={(e) => setFlag(e.target.value)}
            >
              {FLAGS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {list.isLoading ? (
            <LoadingState />
          ) : list.error ? (
            <ErrorState message={arabicError(list.error)} />
          ) : rows.length === 0 ? (
            <EmptyState title={ti("ws26.health_health_desk.864")} />
          ) : (
            <ul className="divide-y">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link
                    to="/app/health/$id"
                    params={{ id: r.id }}
                    className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-secondary/50"
                  >
                    <span
                      className={
                        "grid size-10 shrink-0 place-items-center rounded-full " +
                        (r.conditions.some((c) => c.severity === "high") || r.allergies
                          ? "bg-destructive/15 text-destructive"
                          : "bg-primary/10 text-primary")
                      }
                    >
                      <HeartPulse className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{r.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {r.section ?? ti("ws26.guidance_referral_wizard.626")}
                        {!r.has_file ? ti("ws26.health_health_desk.865") : ""}
                      </p>
                    </div>
                    <div className="hidden flex-wrap justify-end gap-1 sm:flex">
                      {r.blood && <Chip>{r.blood}</Chip>}
                      {r.allergies && <Chip danger>{ti("ws26.health_health_desk.866")}</Chip>}
                      {r.conditions.slice(0, 2).map((c) => (
                        <Chip key={c.name} danger={c.severity === "high"}>
                          {c.name}
                        </Chip>
                      ))}
                      {r.meds > 0 && (
                        <Chip>
                          {r.meds} {ti("ws26.health_health_desk.867")}
                        </Chip>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="space-y-5">
          <Doses t={t} school={school} />
          <section className="rounded-2xl border bg-card p-4">
            <h3 className="mb-3 font-bold">{ti("ws26.health_health_desk.868")}</h3>
            {t.recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">{ti("ws26.health_health_desk.869")}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {t.recent.map((e) => (
                  <li key={e.id}>
                    <Link
                      to="/app/health/$id"
                      params={{ id: e.student_id }}
                      className="block rounded-lg p-2 hover:bg-secondary/50"
                    >
                      <b>{e.student}</b> — {EVENT_KINDS[e.kind] ?? e.kind}
                      <p className="truncate text-xs text-muted-foreground">{e.summary}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function Doses({ t, school }: { t: Today; school: string }) {
  const ti = useT();
  const qc = useQueryClient();
  const give = useMutation({
    mutationFn: (d: Today["doses"][number]) =>
      rpc("health_event_add", {
        _student: d.student_id,
        _p: {
          kind: "med_given",
          med_id: d.med_id,
          summary: ti("ws26.health_health_desk.870", {
            p0: d.name,
            p1: d.dose ? ` (${d.dose})` : "",
          }),
          action_taken: d.time,
          shared: true,
        },
      }),
    onSuccess: () => {
      toast.success(ti("ws26.health_health_desk.871"));
      qc.invalidateQueries({ queryKey: ["health-today", school] });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  return (
    <section className="rounded-2xl border bg-card p-4">
      <h3 className="mb-3 flex items-center gap-2 font-bold">
        <Clock className="size-4 text-primary" />
        {ti("ws26.health_health_desk.872")}
      </h3>
      {t.doses.length === 0 ? (
        <p className="text-sm text-muted-foreground">{ti("ws26.health_health_desk.873")}</p>
      ) : (
        <ul className="space-y-2">
          {t.doses.map((d) => (
            <li
              key={d.med_id + d.time}
              className="flex items-center gap-2 rounded-xl border p-2 text-sm"
            >
              <span dir="ltr" className="w-12 font-mono text-xs">
                {d.time || "—"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{d.student}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {d.name} {d.dose ?? ""}
                </p>
              </div>
              {d.given ? (
                <span className="flex items-center gap-1 text-xs text-primary">
                  <CheckCircle2 className="size-4" />
                  {ti("ws26.health_health_desk.874")}
                </span>
              ) : (
                t.can_record && (
                  <Button size="sm" disabled={give.isPending} onClick={() => give.mutate(d)}>
                    {ti("ws26.health_health_desk.874")}
                  </Button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Pill;
  label: string;
  value: number;
  tone?: "warn" | "ok";
}) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <span
        className={
          "mb-2 grid size-9 place-items-center rounded-lg " +
          (tone === "warn" ? "bg-destructive/15 text-destructive" : "bg-primary/10 text-primary")
        }
      >
        <Icon className="size-5" />
      </span>
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
function Chip({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <span
      className={
        "rounded-full px-2 py-0.5 text-[11px] " +
        (danger ? "bg-destructive/15 text-destructive" : "bg-secondary text-secondary-foreground")
      }
    >
      {children}
    </span>
  );
}

export function HealthStudentPage() {
  const { id } = useParams({ from: "/_authenticated/app/health/$id" });
  return (
    <div>
      <HealthFile key={id} studentId={id} />
    </div>
  );
}
