import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  GraduationCap,
  Layers,
  MessagesSquare,
  PartyPopper,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Bars, Donut, Kpi, KpiGrid, Meter, Panel, lastDays } from "@/components/dashboard/kit";
import { FollowUpCenter } from "@/components/dashboard/follow-up";
import { WeekCalendar } from "@/components/dashboard/week-calendar";
import { WorkPanel } from "@/components/dashboard/work-panel";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { ChildOverview } from "@/components/family/child-overview";
import {
  FamilyFinance,
  familyDue,
  useFamilyFinance,
} from "@/components/student-finance/family-finance";
import { money } from "@/lib/student-finance/labels";
import { HomeFinance } from "@/components/student-finance/home-finance";
import { NAV_BY_ROLE, ROLE_LABELS, canManage, type NavKey } from "@/lib/roles";
import { arabicError, useSession, type AppContext } from "@/lib/session";
import { OwnerPortal } from "@/components/owner-portal";
import { PlatformHome } from "@/components/platform/platform-home";
import { WorkToday } from "@/components/work-today";
import { OpsHome } from "@/components/maintenance/ops-home";
import { useOpsStaff } from "@/lib/ops-staff";
import { CentralHrHome } from "@/components/dashboard/central-hr";
import { useT, t, localeOf } from "@/i18n";
import { lo } from "@/i18n/ws28";
import { useWorkspaceYear } from "@/lib/workspace-year";

async function count(
  table: string,
  schoolId: string,
  extra?: (q: ReturnType<typeof db.from>) => unknown,
) {
  let q = db.from(table).select("id", { count: "exact", head: true }).eq("school_id", schoolId);
  if (extra) q = extra(q);
  const { count: c, error } = await q;
  if (error) throw error;
  return c ?? 0;
}

const today = () =>
  new Intl.DateTimeFormat(lo("ar-SA"), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Riyadh",
  }).format(new Date());

const QUICK: Partial<
  Record<NavKey, { label: string; hint: string; to: string; icon: LucideIcon }>
> = {
  students: {
    get label() {
      return t("w28.576");
    },
    get hint() {
      return t("w28.577");
    },
    to: "/app/students",
    icon: GraduationCap,
  },
  teachers: {
    get label() {
      return t("w28.578");
    },
    get hint() {
      return t("w28.579");
    },
    to: "/app/teachers",
    icon: UsersRound,
  },
  courses: {
    get label() {
      return t("w28.580");
    },
    get hint() {
      return t("w28.581");
    },
    to: "/app/courses",
    icon: BookOpen,
  },
  schedule: {
    get label() {
      return t("w28.582");
    },
    get hint() {
      return t("w28.583");
    },
    to: "/app/schedule",
    icon: CalendarDays,
  },
  communication: {
    get label() {
      return t("w28.584");
    },
    get hint() {
      return t("w28.585");
    },
    to: "/app/communication",
    icon: MessagesSquare,
  },
  homework: {
    get label() {
      return t("w28.586");
    },
    get hint() {
      return t("w28.587");
    },
    to: "/app/homework",
    icon: ClipboardList,
  },
};

/** Role home dashboard for /app (kept outside the route file so the route stays code-split). */
export function Home() {
  const t = useT();
  const { active, user } = useSession();
  const ops = useOpsStaff(active ?? null, user?.id);
  const opsOnly = ops.opsOnly;

  if (!active) return null;
  if (active.role === "student" && active.schoolId)
    return <StudentHome schoolId={active.schoolId} />;
  return (
    <>
      <PageHeader
        eyebrow={today()}
        title={t("w28.588")}
        desc={`${ops.title ?? ROLE_LABELS[active.role]} · ${active.schoolName}`}
      />
      {!active.schoolId && ops.central ? (
        <CentralHrHome orgId={active.orgId ?? ""} />
      ) : active.role === "platform_admin" && !active.schoolId ? (
        <PlatformHome />
      ) : !active.schoolId ? (
        <EmptyState
          title={t("w28.589")}
          hint={active.role === "platform_admin" ? t("w28.590") : t("w28.591")}
        />
      ) : active.role === "org_owner" ? (
        <OwnerPortal orgId={active.orgId} />
      ) : (
        <div className="space-y-8">
          {active.role !== "platform_admin" && <WorkToday schoolId={active.schoolId} />}
          {canManage(active.role) ||
          active.role === "student_affairs" ||
          active.role === "dept_head" ||
          active.role === "supervisor" ? (
            <StaffHome ctx={active as AppContext & { schoolId: string }} />
          ) : ops.loading ? (
            <LoadingState />
          ) : opsOnly ? (
            <OpsHome orgId={active.orgId} me={ops.me} jobs={ops.jobs} pc={ops.hasPc} />
          ) : active.role === "teacher" ? (
            <TeacherHome schoolId={active.schoolId} />
          ) : active.role === "guardian" ? (
            <GuardianHome />
          ) : (
            <EmptyState title={t("w28.592")} hint={t("w28.593")} />
          )}
        </div>
      )}
    </>
  );
}

const HW_STATUS: Record<string, string> = {
  get draft() {
    return t("w28.202");
  },
  get scheduled() {
    return t("w28.296");
  },
  get published() {
    return t("w28.523");
  },
  get closed() {
    return t("w28.491");
  },
  get cancelled() {
    return t("w28.201");
  },
};

function tally<T>(rows: T[], key: (r: T) => string | null | undefined) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r) ?? "—";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

export function StaffHome({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const t = useT();
  const s = ctx.schoolId;
  const scope = useWorkspaceYear(s);
  const year = scope?.year?.id ?? "00000000-0000-0000-0000-000000000000";
  const nav = NAV_BY_ROLE[ctx.role];
  const has = (k: NavKey) => nav.includes(k);
  const go = (k: NavKey, to: string) => (has(k) ? to : undefined);
  const q = useQuery({
    queryKey: ["stats", s, year],
    queryFn: async () => {
      const ids = new Set<string>();
      for (const table of ["enrollments", "promo_items"]) {
        for (let offset = 0; ; offset += 1000) {
          let query = db
            .from(table)
            .select("student_id")
            .eq("school_id", s)
            .eq(table === "promo_items" ? "to_year_id" : "year_id", year)
            .order("id");
          if (table === "promo_items") query = query.in("action", ["promote", "repeat"]);
          const { data, error } = await query.range(offset, offset + 999);
          if (error) throw error;
          for (const row of (data ?? []) as Row[]) ids.add(String(row["student_id"]));
          if ((data ?? []).length < 1000) break;
        }
      }
      const [students, teachers, sections, courses, pending, classrooms, enrolled] =
        await Promise.all([
          ids.size,
          count("teachers", s, (q) => q.eq("status", "active")),
          count("sections", s, (q) => q.eq("year_id", year)),
          count("courses", s, (q) => q.eq("year_id", year)),
          (async () => {
            const result = await db
              .from("teacher_assignments")
              .select("id,courses!inner(year_id)", { count: "exact", head: true })
              .eq("school_id", s)
              .eq("status", "pending")
              .eq("courses.year_id", year);
            if (result.error) throw result.error;
            return result.count ?? 0;
          })(),
          (async () => {
            const result = await db
              .from("classrooms")
              .select("id,courses!inner(year_id)", { count: "exact", head: true })
              .eq("school_id", s)
              .eq("courses.year_id", year);
            if (result.error) throw result.error;
            return result.count ?? 0;
          })(),
          count("enrollments", s, (q) => q.eq("year_id", year).eq("status", "active")),
        ]);
      const overview =
        ctx.role === "org_owner" ? await db.rpc("org_schools_overview", { _org: ctx.orgId }) : null;
      const staff = ((overview?.data ?? []) as Row[]).find((row) => row["id"] === s)?.[
        "staff_total"
      ];
      return {
        students,
        teachers: staff ?? teachers,
        sections,
        courses,
        pending,
        classrooms,
        unplaced: Math.max(0, students - enrolled),
      };
    },
  });
  const todayIso = lastDays(1)[0]?.iso ?? "";
  const charts = useQuery({
    queryKey: ["dash-charts", s, todayIso, year],
    queryFn: async () => {
      const safe = async <T,>(p: PromiseLike<{ data: T | null; error: unknown }>) => {
        const r = await p;
        return r.error ? ([] as unknown as T) : ((r.data ?? []) as T);
      };
      const [secs, enr, studs, att, hw, tch] = await Promise.all([
        safe<Row[]>(
          db
            .from("sections")
            .select("id,name,capacity,grades(name)")
            .eq("school_id", s)
            .eq("year_id", year)
            .limit(200),
        ),
        safe<Row[]>(
          db
            .from("enrollments")
            .select("section_id")
            .eq("school_id", s)
            .eq("year_id", year)
            .eq("status", "active")
            .limit(5000),
        ),
        safe<Row[]>(
          db
            .from("students")
            .select("gender,enrollments!inner(year_id)")
            .eq("school_id", s)
            .eq("enrollments.year_id", year)
            .limit(5000),
        ),
        safe<Row[]>(
          db
            .from("attendance_days")
            .select("date,status")
            .eq("school_id", s)
            .eq("date", todayIso)
            .gte("date", scope?.year?.start_date ?? "9999-01-01")
            .lte("date", scope?.year?.end_date ?? "9999-01-01")
            .limit(10000),
        ),
        safe<Row[]>(
          db
            .from("homework")
            .select("status,kind,due_at")
            .eq("school_id", s)
            .eq("year_id", year)
            .limit(3000),
        ),
        safe<Row[]>(
          db
            .from("teachers")
            .select("specialization")
            .eq("school_id", s)
            .eq("status", "active")
            .limit(1000),
        ),
      ]);
      const per = tally(enr, (r) => r["section_id"]);
      const sections = secs
        .map((x) => ({
          name: `${x["grades"]?.name ? x["grades"].name + " / " : ""}${x["name"]}`,
          value: per.get(x["id"]) ?? 0,
          max: x["capacity"] ?? 0,
        }))
        .sort((a, b) => b.value - a.value);
      const g = tally(studs, (r) => r["gender"]);
      const gender = [
        { name: t("w28.594"), value: g.get("male") ?? 0 },
        { name: t("w28.595"), value: g.get("female") ?? 0 },
        { name: t("w28.340"), value: g.get("—") ?? 0 },
      ].filter((x) => x.value);
      const r = att.filter((a) => a["date"] === todayIso);
      const today = {
        present: r.filter((a) => a["status"] === "present").length,
        late: r.filter((a) => a["status"] === "late").length,
        absent: r.filter((a) => a["status"] === "absent" || a["status"] === "in_school_absent")
          .length,
      };
      const now = Date.now();
      const dueSoon = hw.filter(
        (h) =>
          h["status"] === "published" &&
          h["due_at"] &&
          new Date(h["due_at"]).getTime() > now &&
          new Date(h["due_at"]).getTime() < now + 7 * 86400000,
      ).length;
      const spec = [...tally(tch, (r) => (r["specialization"] || t("w28.340")) as string)]
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 8);
      const genderKeys = [...g.keys()].filter((k) => k === "male" || k === "female");
      return { sections, gender, genderKeys, today, dueSoon, spec, hw };
    },
  });
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data,
    c = charts.data;
  const quick = nav.map((k) => QUICK[k]).filter(Boolean) as NonNullable<(typeof QUICK)[NavKey]>[];
  const rate =
    c && c.today.present + c.today.late + c.today.absent
      ? Math.round(
          ((c.today.present + c.today.late) / (c.today.present + c.today.late + c.today.absent)) *
            100,
        )
      : null;
  const manager = canManage(ctx.role);
  return (
    <div className="space-y-6">
      <KpiGrid>
        <Kpi
          tone={0}
          label={t("w28.596")}
          value={d?.students}
          icon={GraduationCap}
          to={go("students", "/app/students")}
          hint={d ? t("w28.597", { p0: d.students - d.unplaced }) : undefined}
        />
        <Kpi
          tone={1}
          label={t("w28.598")}
          value={d?.teachers}
          icon={UsersRound}
          to={go("teachers", "/app/teachers")}
          hint={
            d && d.teachers ? t("w28.599", { p0: (d.students / d.teachers).toFixed(1) }) : undefined
          }
        />
        <Kpi
          tone={2}
          label={t("w28.600")}
          value={d?.sections}
          icon={Layers}
          to={go("academic", "/app/academic")}
        />
        <Kpi
          tone={3}
          label={t("w28.601")}
          value={d?.courses}
          icon={BookOpen}
          to={go("courses", "/app/courses")}
          hint={d?.pending ? t("w28.602", { pending: d.pending }) : undefined}
        />
        <Kpi
          tone={4}
          label={t("w28.603")}
          value={rate == null ? "—" : `${rate}%`}
          icon={CalendarCheck}
          to={go("attendance", "/app/attendance")}
          hint={
            c
              ? t("w28.604", {
                  p0: c.today.present + c.today.late,
                  absent: c.today.absent,
                })
              : undefined
          }
        />
        <Kpi
          tone={0}
          label={t("w28.605")}
          value={c?.dueSoon}
          icon={ClipboardList}
          to={go("homework", "/app/homework")}
        />
      </KpiGrid>
      <HomeFinance schoolId={s} />
      <div className="grid gap-4 lg:grid-cols-3">
        <FollowUpCenter
          school={s}
          className="lg:col-span-2"
          staffEnabled={manager}
          studentsEnabled={has("attendance") || has("students")}
          genders={c?.genderKeys ?? []}
          hrAttendance={ctx.role === "org_owner"}
          org={ctx.orgId}
          adminEnabled={has("admin")}
          eventsEnabled={has("events")}
          items={
            d
              ? [
                  ...(has("students")
                    ? [
                        {
                          text: t("w28.606"),
                          to: "/app/students",
                          cta: t("w28.607"),
                          level: 2 as const,
                          count: d.unplaced,
                        },
                      ]
                    : []),
                  ...(has("courses")
                    ? [
                        {
                          text: t("w28.608"),
                          to: "/app/courses",
                          cta: t("w28.609"),
                          level: 2 as const,
                          count: d.pending,
                        },
                      ]
                    : []),
                ]
              : []
          }
        />
        <Panel title={t("w28.610")}>
          <div className="grid gap-2">
            {quick.slice(0, 6).map((x) => (
              <Link
                key={x.to}
                to={x.to}
                className="group flex items-center gap-3 rounded-xl border p-2.5 transition-colors hover:border-primary/40 hover:bg-secondary/40"
              >
                <x.icon className="size-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{x.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{x.hint}</span>
                </span>
                <ArrowLeft className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5" />
              </Link>
            ))}
          </div>
        </Panel>
      </div>
      <WeekCalendar org={ctx.orgId} school={s} />
      <div className="grid gap-4 lg:grid-cols-3">
        <WorkPanel rows={c?.hw} homework={has("homework")} tests={has("tests")} />
        <Panel title={t("w28.611")} to={go("students", "/app/students")} className="lg:col-span-2">
          {!c ? <LoadingState rows={3} /> : <Meter rows={c.sections.slice(0, 8)} />}
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={t("w28.612")} to={go("students", "/app/students")}>
          {!c ? <LoadingState rows={3} /> : <Donut data={c.gender} center={t("w28.515")} />}
        </Panel>
        <Panel title={t("w28.613")} to={go("teachers", "/app/teachers")} className="lg:col-span-2">
          {!c ? <LoadingState rows={3} /> : <Bars data={c.spec} color={1} />}
        </Panel>
      </div>
    </div>
  );
}

function TeacherHome({ schoolId }: { schoolId: string }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["my-assignments", schoolId],
    queryFn: async () => {
      const { data: auth } = await db.auth.getUser();
      const { data, error } = await db
        .from("teacher_assignments")
        .select(
          "id, status, start_date, end_date, teachers!inner(user_id), courses(section_id, subjects(name), sections(name, grades(name)), classrooms(id))",
        )
        .eq("school_id", schoolId)
        .eq("teachers.user_id", auth.user.id)
        .in("status", ["approved", "pending"]);
      if (error) throw error;
      return data as Row[];
    },
  });
  const hw = useQuery({
    queryKey: ["teacher-dash-hw", schoolId],
    queryFn: async () => {
      const { data: auth } = await db.auth.getUser();
      const { data } = await db
        .from("homework")
        .select("id,status,kind,due_at")
        .eq("school_id", schoolId)
        .eq("created_by", auth.user!.id)
        .limit(1000);
      const rows = (data ?? []) as Row[];
      const ids = rows.filter((r) => r["status"] === "published").map((r) => r["id"]);
      let toGrade = 0,
        graded = 0;
      if (ids.length) {
        const sub = await db
          .from("homework_submissions")
          .select("homework_id", { count: "exact", head: true })
          .in("homework_id", ids);
        const gr = await db
          .from("homework_grades")
          .select("homework_id", { count: "exact", head: true })
          .in("homework_id", ids);
        graded = gr.count ?? 0;
        toGrade = Math.max(0, (sub.count ?? 0) - graded);
      }
      const now = Date.now();
      const due = rows.filter(
        (r) => r["status"] === "published" && r["due_at"] && new Date(r["due_at"]).getTime() > now,
      ).length;
      const byStatus = [...tally(rows, (r) => r["status"])].map(([k, v]) => ({
        name: HW_STATUS[k] ?? k,
        value: v,
      }));
      const byKind = [
        ...tally(rows, (r) => (r["kind"] === "test" ? t("w28.614") : t("w28.615"))),
      ].map(([name, value]) => ({ name, value }));
      return { total: rows.length, due, toGrade, graded, byStatus, byKind };
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const approved = (q.data ?? []).filter((a) => a["status"] === "approved");
  const sections = new Set(approved.map((a) => a["courses"]?.section_id)).size;
  const h = hw.data;
  return (
    <div className="space-y-6">
      <KpiGrid>
        <Kpi
          tone={0}
          label={t("w28.616")}
          value={approved.length}
          icon={BookOpen}
          to="/app/classrooms"
        />
        <Kpi tone={1} label={t("w28.617")} value={sections} icon={Layers} to="/app/classrooms" />
        <Kpi
          tone={2}
          label={t("w28.618")}
          value={h?.total}
          icon={ClipboardList}
          to="/app/homework"
        />
        <Kpi tone={3} label={t("w28.619")} value={h?.due} icon={CalendarDays} to="/app/homework" />
        <Kpi
          tone={4}
          label={t("w28.620")}
          value={h?.toGrade}
          icon={ClipboardList}
          to="/app/homework"
        />
        <Kpi
          tone={0}
          label={t("w28.584")}
          value="←"
          icon={MessagesSquare}
          to="/app/communication"
          hint={t("w28.621")}
        />
      </KpiGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t("w28.622")} to="/app/homework">
          {!h ? <LoadingState rows={3} /> : <Donut data={h.byStatus} center={t("w28.623")} />}
        </Panel>
        <Panel title={t("w28.624")} to="/app/homework">
          {!h ? <LoadingState rows={3} /> : <Bars data={h.byKind} color={2} height={160} />}
        </Panel>
      </div>
      <Panel title={t("w28.625")} to="/app/classrooms" cta={t("w28.626")}>
        {!q.data?.length ? (
          <EmptyState title={t("w28.627")} hint={t("w28.628")} />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {q.data.map((a) => {
              const c = a["courses"];
              const room = Array.isArray(c?.classrooms) ? c.classrooms[0] : c?.classrooms;
              const ok = a["status"] === "approved";
              return (
                <div key={a["id"]} className="flex flex-col rounded-xl border bg-background p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold">{c?.subjects?.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {c?.sections?.grades?.name} {t("w28.629")} {c?.sections?.name}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${ok ? "bg-success/15 text-success" : "bg-warning/20 text-warning-foreground"}`}
                    >
                      {ok ? t("w28.522") : t("w28.630")}
                    </span>
                  </div>
                  {room && (
                    <Link
                      to="/app/classrooms/$id"
                      params={{ id: room.id }}
                      className="mt-4 inline-flex min-h-9 items-center gap-1 self-start rounded-lg bg-secondary px-3 text-sm font-semibold text-secondary-foreground hover:bg-secondary/70"
                    >
                      {t("w28.631")} <ArrowLeft className="size-4" />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}

function GuardianHome() {
  const t = useT();
  // first screen: every child linked to this account in all schools of the group (server: family_children)
  const kids = useQuery({
    queryKey: ["family-children"],
    queryFn: async () => {
      const { data, error } = await db.rpc("family_children");
      if (error) throw error;
      return data as Row[];
    },
  });
  const open = (kids.data ?? []).filter((k) => k["verified"] && k["can_follow"]);
  const ids = open.map((k) => k["student_id"] as string);
  const stats = useQuery({
    queryKey: ["family-dash", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const from = lastDays(30)[0]!.iso;
      const [att] = await Promise.all([
        db
          .from("attendance_days")
          .select("student_id,status")
          .in("student_id", ids)
          .gte("date", from)
          .limit(5000),
      ]);
      const a = (att.data ?? []) as Row[];
      const per = ids.map((id) => {
        const r = a.filter((x) => x["student_id"] === id);
        const pres = r.filter((x) => x["status"] === "present" || x["status"] === "late").length;
        return {
          id,
          days: r.length,
          rate: r.length ? Math.round((pres / r.length) * 100) : null,
          absent: r.filter((x) => x["status"] === "absent").length,
        };
      });
      return { per, absent: per.reduce((s, x) => s + x.absent, 0) };
    },
  });
  // Same source and year as the family accounts below, so the box always equals their «إجمالي المطلوب سداده».
  const fam = useFamilyFinance(null);
  const due = familyDue(fam.data);
  if (kids.isLoading) return <LoadingState />;
  if (kids.error)
    return <ErrorState message={arabicError(kids.error)} onRetry={() => kids.refetch()} />;
  const st = stats.data;
  const avg =
    st && st.per.some((p) => p.rate != null)
      ? Math.round(
          st.per.filter((p) => p.rate != null).reduce((s, p) => s + p.rate!, 0) /
            st.per.filter((p) => p.rate != null).length,
        )
      : null;
  const first = ids[0];
  return (
    <div className="space-y-6">
      <KpiGrid>
        <Kpi
          tone={0}
          label={t("w28.632")}
          value={kids.data?.length ?? 0}
          icon={GraduationCap}
          hint={t("w28.633", { length: open.length })}
        />
        <Kpi
          tone={1}
          label={t("w28.634")}
          value={avg == null ? "—" : `${avg}%`}
          icon={CalendarCheck}
          to={first ? `/app/child/${first}` : undefined}
        />
        <Kpi
          tone={2}
          label={t("w28.635")}
          value={st?.absent ?? (ids.length ? undefined : 0)}
          icon={CalendarDays}
          to={first ? `/app/child/${first}` : undefined}
        />
        <Kpi
          tone={3}
          label={t("w28.636")}
          value={fam.isLoading ? undefined : due == null ? "—" : money(due)}
          icon={Wallet}
          hint={due == null ? t("w28.637") : t("w28.638")}
        />
        <Kpi tone={4} label={t("w28.639")} value="←" icon={PartyPopper} to="/app/events" />
        <Kpi
          tone={0}
          label={t("w28.640")}
          value="←"
          icon={MessagesSquare}
          to="/app/communication"
        />
      </KpiGrid>
      {!!st?.per.length && (
        <Panel title={t("w28.641")}>
          <Meter
            rows={st.per.map((p) => ({
              name: open.find((k) => k["student_id"] === p.id)?.["student"] ?? "",
              value: p.rate ?? 0,
              max: 100,
            }))}
          />
        </Panel>
      )}
      {open.length > 0 && <FamilyFinance />}
      <section>
        <h2 className="mb-3 text-lg font-bold">{t("w28.642")}</h2>
        {!kids.data?.length ? (
          <EmptyState title={t("w28.643")} hint={t("w28.644")} />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {kids.data.map((k) => {
              const ok = k["verified"] && k["can_follow"];
              const p = st?.per.find((x) => x.id === k["student_id"]);
              const body = (
                <>
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary font-display text-lg text-primary-foreground">
                      {String(k["student"] ?? "؟")
                        .trim()
                        .charAt(0)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold">{k["student"] ?? t("w28.645")}</p>
                      <p className="truncate text-sm text-muted-foreground">{k["school"]}</p>
                    </div>
                  </div>
                  {ok && (
                    <p className="mt-3 text-sm">
                      {k["grade"]
                        ? t("w28.646", { p0: k["grade"], p1: k["section"] })
                        : t("w28.647")}
                    </p>
                  )}
                  {ok && p?.rate != null && (
                    <p className="text-xs text-muted-foreground">
                      {t("w28.648")} {p.rate}
                      {t("w28.649")} {p.absent} {t("w28.332")}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-primary">{ok ? t("w28.650") : t("w28.651")}</p>
                </>
              );
              return (
                <li key={k["student_id"]}>
                  {ok ? (
                    <Link
                      to="/app/child/$id"
                      params={{ id: k["student_id"] }}
                      className="block h-full rounded-2xl border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="h-full rounded-2xl border bg-card p-4 opacity-80">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function StudentHome({ schoolId }: { schoolId: string }) {
  const t = useT();
  const me = useQuery({
    queryKey: ["me-student", schoolId],
    queryFn: async () => {
      const { data: auth } = await db.auth.getUser();
      if (!auth.user) return null;
      const { data, error } = await db
        .from("students")
        .select("id")
        .eq("school_id", schoolId)
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (error) throw error;
      return data as Row | null;
    },
  });
  if (me.isLoading) return <LoadingState />;
  if (me.error) return <ErrorState message={arabicError(me.error)} onRetry={() => me.refetch()} />;
  if (!me.data) return <EmptyState title={t("w28.652")} hint={t("w28.653")} />;
  return (
    <ChildOverview
      key={me.data["id"]}
      studentId={me.data["id"]}
      studentHome={<WorkToday schoolId={schoolId} />}
    />
  );
}
