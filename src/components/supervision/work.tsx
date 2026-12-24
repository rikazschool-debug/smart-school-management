import { useState } from "react";
import { MyActions } from "./work-progress";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  ClipboardList,
  Download,
  FileText,
  Plus,
  Printer,
  Search,
} from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { REC_STATUS, riyadhText, type SvMe, type SvSearch } from "./model";
import {
  calendarDays,
  EXECUTION,
  filterWork,
  PLAN_KIND,
  riyadhDay,
  VISIT_STATE,
  type Plan,
  type Visit,
  type WorkPool,
} from "./work-model";
import { PlanEditor } from "./work-plan";
import { VisitEditor, VisitDetail } from "./work-visit";
import { WeeklyReport } from "./work-weekly";
import { tl } from "@/i18n";
import { useT } from "@/i18n";

export function PlansVisits({
  org,
  me,
  sp,
  go,
}: {
  org: string;
  me: SvMe;
  sp: SvSearch;
  go: (s: SvSearch, replace?: boolean) => void;
}) {
  const tr = useT();
  const plans = useQuery({
    queryKey: ["sv3-plans", org],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_plan_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as Plan[];
    },
  });
  const visits = useQuery({
    queryKey: ["sv3-visits", org],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_visit_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as Visit[];
    },
  });
  const [creating, setCreating] = useState(false);
  const [school, setSchool] = useState("");
  const [search, setSearch] = useState("");
  const [state, setState] = useState("");
  const [calendar, setCalendar] = useState<"list" | "week" | "month">("list");
  const [date, setDate] = useState(riyadhDay(me.now));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [kind, setKind] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [teacher, setTeacher] = useState("");
  const [course, setCourse] = useState("");
  const pool = useQuery({
    queryKey: ["sv3-pool", school],
    enabled:
      !!school &&
      (me.owner || me.schools.some((s) => s.id === school && (s.principal || s.supervisor))),
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_pool", { _school: school });
      if (r.error) throw r.error;
      return r.data as WorkPool;
    },
  });
  const view = sp.view ?? "plans";
  const all = view === "plans" ? (plans.data ?? []) : (visits.data ?? []);
  const filtered = filterWork(all, plans.data ?? [], {
    school,
    state,
    kind,
    search,
    from,
    to,
    year,
    term,
    teacher,
    course,
  });
  const indicators = useQuery({
    queryKey: ["sv3-indicators", org],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_indicators", { _org: org });
      if (r.error) throw r.error;
      return r.data as {
        open: number;
        overdue: number;
        submitted: number;
        verified: number;
      };
    },
  });
  const canCreate = me.owner || me.schools.some((s) => s.supervisor || s.principal);
  const refresh = () => {
    setCreating(false);
    void plans.refetch();
    void visits.refetch();
  };
  const select = (id?: string) => go({ tab: "work", view, ...(id ? { id } : {}) }, false);
  if (sp.id && view === "visits")
    return (
      <VisitDetail
        id={sp.id}
        org={org}
        me={me}
        onBack={() => select()}
        onDocument={(id) => go({ tab: "records", id }, false)}
      />
    );
  const selected = plans.data?.find((p) => p.id === sp.id);
  if (sp.id && view === "plans" && plans.isLoading) return <LoadingState />;
  if (sp.id && view === "plans" && !selected)
    return <ErrorState message={tr("ws19.work.1")} onRetry={() => plans.refetch()} />;
  if ((creating || sp.id) && view === "plans")
    return (
      <PlanEditor
        key={selected?.id ?? "new"}
        org={org}
        me={me}
        plan={selected}
        plans={plans.data ?? []}
        onDone={(id) => {
          refresh();
          select(id);
        }}
        onDocument={(id) => go({ tab: "records", id }, false)}
      />
    );
  if (creating && view === "visits")
    return (
      <VisitEditor
        me={me}
        plans={plans.data ?? []}
        onDone={(id) => {
          refresh();
          select(id);
        }}
      />
    );
  if (view === "weekly")
    return (
      <div className="space-y-4">
        <nav aria-label={tr("ws19.work.14")} className="flex gap-2 border-b pb-3">
          <Button variant="ghost" onClick={() => go({ tab: "work", view: "plans" })}>
            <ClipboardList />
            {tr("ws19.work.15")}
          </Button>
          <Button variant="ghost" onClick={() => go({ tab: "work", view: "visits" })}>
            <CalendarDays />
            {tr("ws19.work.16")}
          </Button>
          <Button variant="default">
            <FileText />
            {tl("التقرير الأسبوعي")}
          </Button>
        </nav>
        <WeeklyReport org={org} today={riyadhDay(me.now)} schools={me.schools} />
      </div>
    );
  const q = view === "plans" ? plans : visits;
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const report = () => ({
    meta: {
      title: view === "plans" ? tr("ws19.work.2") : tr("ws19.work.3"),
      school: me.schools.find((s) => s.id === school)?.name,
      filters: [
        search,
        state,
        kind,
        from,
        to,
        pool.data?.years.find((y) => y.id === year)?.name,
        pool.data?.terms.find((t) => t.id === term)?.name,
        visits.data?.find((v) => v.teacher_id === teacher)?.teacher,
        visits.data?.find((v) => v.course_id === course)?.course,
      ].filter((v): v is string => !!v),
    },
    headers: [
      tr("ws19.work.4"),
      tr("ws19.work.5"),
      tr("ws19.work.6"),
      tr("ws19.work.7"),
      tr("ws19.work.8"),
      tr("ws19.work.9"),
      tr("ws19.work.10"),
    ],
    rows: filtered.map((r) =>
      "status" in r
        ? [
            r.school,
            r.title,
            PLAN_KIND[r.kind],
            REC_STATUS[r.status],
            String(r.data["period_from"] ?? "—"),
            r.author,
            EXECUTION[r.execution] ?? r.execution,
          ]
        : [
            r.school,
            r.purpose,
            r.kind === "peer" ? tr("ws19.work.11") : tr("ws19.work.12"),
            VISIT_STATE[r.state],
            riyadhText(r.starts_at),
            r.author,
            r.documentation_status
              ? REC_STATUS[r.documentation_status as keyof typeof REC_STATUS]
              : tr("ws19.work.13"),
          ],
    ),
  });
  return (
    <div className="space-y-4">
      <nav aria-label={tr("ws19.work.14")} className="flex gap-2 border-b pb-3">
        {(["plans", "visits"] as const).map((v) => (
          <Button
            key={v}
            variant={view === v ? "default" : "ghost"}
            onClick={() => {
              setState("");
              setKind("");
              go({ tab: "work", view: v });
            }}
          >
            {v === "plans" ? <ClipboardList /> : <CalendarDays />}
            {v === "plans" ? tr("ws19.work.15") : tr("ws19.work.16")}
          </Button>
        ))}
        <Button variant="ghost" onClick={() => go({ tab: "work", view: "weekly" })}>
          <FileText />
          {tl("التقرير الأسبوعي")}
        </Button>
      </nav>
      <MyActions org={org} />
      {indicators.data && (
        <div className="flex flex-wrap gap-4 text-sm">
          <span>{tr("ws19.work.17", { open: String(indicators.data.open) })}</span>
          <span>{tr("ws19.work.18", { overdue: String(indicators.data.overdue) })}</span>
          <span>
            {tr("ws19.work.19", {
              submitted: String(indicators.data.submitted),
            })}
          </span>
          <span>{tr("ws19.work.20", { verified: String(indicators.data.verified) })}</span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            go({ tab: "work", view: "visits" });
            setFrom(riyadhDay(me.now));
            setTo(riyadhDay(me.now));
          }}
        >
          {tr("ws19.work.21", {
            length: String(
              (visits.data ?? []).filter(
                (v) => riyadhDay(v.starts_at) === riyadhDay(me.now) && v.state !== "cancelled",
              ).length,
            ),
          })}
        </Button>
        <Button variant="outline" onClick={() => setState("submitted")}>
          {tr("ws19.work.22", {
            p: String(
              (plans.data ?? []).filter((p) => p.status === "submitted").length +
                (visits.data ?? []).filter((v) => v.documentation_status === "submitted").length,
            ),
          })}
        </Button>
        {canCreate && (
          <Button className="ms-auto" onClick={() => setCreating(true)}>
            <Plus />
            {view === "plans" ? tr("ws19.work.23") : tr("ws19.work.24")}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Search className="size-4 text-muted-foreground" />
        <Input
          className="w-full sm:w-60"
          aria-label={tr("ws19.work.25")}
          placeholder={tr("ws19.work.26")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className={selectCls()}
          aria-label={tr("ws19.work.27")}
          value={school}
          onChange={(e) => {
            setSchool(e.target.value);
            setYear("");
            setTerm("");
            setTeacher("");
            setCourse("");
          }}
        >
          <option value="">{tr("ws19.work.28")}</option>
          {me.schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {pool.data && (
          <>
            <select
              className={selectCls()}
              aria-label={tr("ws19.work.29")}
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                setTerm("");
              }}
            >
              <option value="">{tr("ws19.work.30")}</option>
              {pool.data.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
            <select
              className={selectCls()}
              aria-label={tr("ws19.work.31")}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            >
              <option value="">{tr("ws19.work.32")}</option>
              {pool.data.terms
                .filter((t) => !year || t.year_id === year)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </>
        )}
        {view === "visits" && (
          <>
            <select
              className={selectCls()}
              aria-label={tr("ws19.work.33")}
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
            >
              <option value="">{tr("ws19.work.34")}</option>
              {Array.from(
                new Map(
                  (visits.data ?? [])
                    .filter((v) => !school || v.school_id === school)
                    .map((v) => [v.teacher_id, v.teacher]),
                ).entries(),
              ).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select
              className={selectCls()}
              aria-label={tr("ws19.work.35")}
              value={course}
              onChange={(e) => setCourse(e.target.value)}
            >
              <option value="">{tr("ws19.work.36")}</option>
              {Array.from(
                new Map(
                  (visits.data ?? [])
                    .filter(
                      (v) =>
                        (!school || v.school_id === school) &&
                        (!teacher || v.teacher_id === teacher),
                    )
                    .map((v) => [v.course_id, v.course]),
                ).entries(),
              ).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </>
        )}
        <select
          className={selectCls()}
          aria-label={tr("ws19.work.37")}
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="">{tr("ws19.work.38")}</option>
          {Object.entries(view === "plans" ? REC_STATUS : VISIT_STATE).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select
          className={selectCls()}
          aria-label={tr("ws19.work.39")}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">{tr("ws19.work.40")}</option>
          {Object.entries(
            view === "plans"
              ? PLAN_KIND
              : { classroom: tr("ws19.work.12"), peer: tr("ws19.work.11") },
          ).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <Input
          type="date"
          className="w-40"
          aria-label={tr("ws19.work.41")}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          type="date"
          className="w-40"
          aria-label={tr("ws19.work.42")}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <Button
          variant="ghost"
          onClick={() => {
            setSearch("");
            setState("");
            setKind("");
            setFrom("");
            setTo("");
            setYear("");
            setTerm("");
            setTeacher("");
            setCourse("");
          }}
        >
          {tr("ws19.work.43")}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="Excel"
          aria-label={tr("ws19.work.44")}
          onClick={() => {
            const r = report();
            exportXlsx(r.meta, r.headers, r.rows);
          }}
        >
          <Download />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="PDF"
          aria-label={tr("ws19.work.45")}
          onClick={() => {
            const r = report();
            void exportPdf(r.meta, r.headers, r.rows);
          }}
        >
          <FileText />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title={tr("ws19.work.46")}
          aria-label={tr("ws19.work.47")}
          onClick={() => {
            const r = report();
            printReport(r.meta, r.headers, r.rows);
          }}
        >
          <Printer />
        </Button>
      </div>
      {view === "visits" && (
        <div className="flex flex-wrap gap-2">
          {(["list", "week", "month"] as const).map((v) => (
            <Button
              size="sm"
              key={v}
              variant={calendar === v ? "secondary" : "ghost"}
              onClick={() => setCalendar(v)}
            >
              {v === "list"
                ? tr("ws19.work.48")
                : v === "week"
                  ? tr("ws19.work.49")
                  : tr("ws19.work.50")}
            </Button>
          ))}
          {calendar !== "list" && (
            <Input
              type="date"
              className="w-40"
              aria-label={tr("ws19.work.51")}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          )}
        </div>
      )}
      {!filtered.length ? (
        <EmptyState title={view === "plans" ? tr("ws19.work.52") : tr("ws19.work.53")} />
      ) : calendar !== "list" && view === "visits" ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
          {calendarDays(date, calendar).map((d) => (
            <div key={d} className="min-h-28 border-t p-2">
              <p className="mb-2 text-xs font-bold">{d}</p>
              {(filtered as Visit[])
                .filter((v) => riyadhDay(v.starts_at) === d)
                .map((v) => (
                  <Button
                    key={v.id}
                    variant="outline"
                    className="mb-1 h-auto w-full justify-start whitespace-normal py-2 text-start"
                    onClick={() => select(v.id)}
                  >
                    {v.teacher}
                    <br />
                    {v.purpose}
                  </Button>
                ))}
            </div>
          ))}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {filtered.map((r) => (
            <li className="rounded-lg border bg-card p-4" key={r.id}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold break-words">{"purpose" in r ? r.purpose : r.title}</h3>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {"status" in r ? REC_STATUS[r.status] : VISIT_STATE[r.state]}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {r.school} · {"status" in r ? PLAN_KIND[r.kind] : r.teacher}
              </p>
              <p className="mt-1 text-xs">
                {"status" in r
                  ? tr("ws19.work.54", {
                      p: String(EXECUTION[r.execution] ?? r.execution),
                    })
                  : `${riyadhText(r.starts_at)} · ${r.timetable_verified ? tr("ws19.work.55") : tr("ws19.work.56")}`}
              </p>
              <Button className="mt-3" variant="outline" size="sm" onClick={() => select(r.id)}>
                {tr("ws19.work.57")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
