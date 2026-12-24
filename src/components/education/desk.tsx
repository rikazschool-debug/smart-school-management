import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardCheck,
  FileDown,
  FileSpreadsheet,
  Filter,
  Info,
  LayoutDashboard,
  List,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { schoolTime } from "@/lib/homework";
import {
  EDU_AREAS,
  EDU_CATEGORIES,
  EDU_LABELS,
  EDU_LEVELS,
  EDU_PRIORITY,
  EDU_TEXT,
  EMPTY_FILTER,
  filterLabels,
  goalDone,
  isOverdue,
  planProgress,
  type EduFilter,
  type EduKind,
  type EduRecord,
  type EduStats,
} from "./model";
import { EduDashboard } from "./stats";
import { PlanWizard } from "./plan-wizard";
import { PlanDetail, PlanStatusBar } from "./plan-detail";
import { TeacherPlanEditor } from "./teacher-plan";
import { PlanBoard } from "./plan-board";
import { isPlanKind, statusOptions } from "./model";
import { useT, t as tr } from "@/i18n";

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await db.rpc(name, args);
  if (r.error) throw r.error;
  return r.data as T;
}
type List = {
  rows: EduRecord[];
  total: number;
  can_create: boolean;
  can_export: boolean;
};
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const PRIORITY_TONE: Record<string, string> = {
  low: "bg-muted text-muted-foreground",
  normal: "bg-secondary",
  high: "bg-accent text-accent-foreground",
  urgent: "bg-destructive/15 text-destructive",
};
const teacherKind = (k: EduKind) => k === "teacher_plan" || k === "supervision";

function rowCells(kind: EduKind, r: EduRecord) {
  return [
    r.person,
    r.title,
    EDU_CATEGORIES[kind][r.category] ?? r.category,
    EDU_AREAS[kind].options[r.area] ?? "",
    EDU_PRIORITY[r.priority] ?? "",
    r.record_date,
    r.due_date ?? "",
    statusOptions(kind)[r.status] ?? r.status,
    kind === "supervision"
      ? r.rating
        ? `${r.rating}/5`
        : ""
      : r.goals.length
        ? `${r.goals_done ?? 0}/${r.goals.length}`
        : "",
    r.course ?? "",
  ];
}
const HEADERS = (kind: EduKind) => {
  const tx = tr;
  return [
    teacherKind(kind) ? tx("ws25.edu.desk.1") : tx("ws25.edu.desk.2"),
    tx("ws25.edu.desk.3"),
    tx("ws25.edu.desk.4"),
    EDU_AREAS[kind].label,
    tx("ws25.edu.desk.5"),
    tx("ws25.edu.desk.6"),
    tx("ws25.edu.desk.7"),
    tx("ws25.edu.desk.8"),
    kind === "supervision" ? tx("ws25.edu.desk.9") : tx("ws25.edu.desk.10"),
    tx("ws25.edu.desk.11"),
  ];
};

export function EducationDesk({
  title,
  kinds,
  openId,
}: {
  title: string;
  kinds: EduKind[];
  openId?: string | undefined;
}) {
  const tx = useT();
  const { active } = useSession();
  const school = active?.schoolId;
  const qc = useQueryClient();
  const [kind, setKind] = useState<EduKind>(kinds[0] ?? "case");
  const [f, setF] = useState<EduFilter>(EMPTY_FILTER);
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"dashboard" | "records">(openId ? "records" : "dashboard");
  const [showGuide, setShowGuide] = useState(false);
  const [selected, setSelected] = useState<string | null>(openId ?? null);
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [wizard, setWizard] = useState<"new" | EduRecord | null>(null);
  const list = useQuery({
    queryKey: ["edu-list", school, kind, f, page],
    enabled: !!school,
    queryFn: () =>
      rpc<List>("edu_find", {
        _school: school,
        _kind: kind,
        _f: f,
        _offset: page * 25,
        _limit: 25,
      }),
  });
  const stats = useQuery({
    queryKey: ["edu-stats", school, kind, f],
    enabled: !!school,
    queryFn: () => rpc<EduStats>("edu_stats", { _school: school, _kind: kind, _f: f }),
  });
  if (!school) return <EmptyState title={tx("ws25.edu.desk.12")} />;
  const set = (patch: Partial<EduFilter>) => {
    setF({ ...f, ...patch });
    setPage(0);
  };
  async function doExport(format: "xlsx" | "pdf" | "print") {
    setExporting(true);
    try {
      const all: EduRecord[] = [];
      let offset = 0;
      let total = 0;
      do {
        const res = await rpc<List>("edu_find", {
          _school: school,
          _kind: kind,
          _f: f,
          _offset: offset,
          _limit: 500,
        });
        total = res.total;
        all.push(...res.rows);
        offset += 500;
        if (!res.rows.length) break;
      } while (offset < total);
      const s = stats.data;
      const meta = {
        title: `${title} — ${EDU_LABELS[kind]}`,
        school: active?.schoolName,
        filters: filterLabels(kind, f),
        note: s
          ? tx("ws25.edu.desk.14", {
              total: s.total,
              open: s.open,
              overdue: s.overdue,
              p3:
                kind === "supervision" && s.avg_rating
                  ? tx("ws25.edu.desk.13", { avg_rating: s.avg_rating })
                  : "",
            })
          : undefined,
      };
      const rows = all.map((r) => rowCells(kind, r));
      if (format === "xlsx") exportXlsx(meta, HEADERS(kind), rows);
      else if (format === "pdf") await exportPdf(meta, HEADERS(kind), rows);
      else printReport(meta, HEADERS(kind), rows);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setExporting(false);
    }
  }
  const done = () => {
    for (const k of ["edu-list", "edu-detail", "edu-stats", "edu-plan-filters"])
      void qc.invalidateQueries({ queryKey: [k] });
  };
  const t = today();
  const filtered = filterLabels(kind, f).length > 0;
  if (wizard && kind === "teacher_plan")
    return (
      <TeacherPlanEditor
        school={school}
        row={wizard === "new" ? undefined : wizard}
        close={(id) => {
          setWizard(null);
          done();
          if (id) {
            setView("records");
            setSelected(id);
          }
        }}
      />
    );
  if (wizard)
    return (
      <PlanWizard
        school={school}
        row={wizard === "new" ? undefined : wizard}
        close={(id) => {
          setWizard(null);
          done();
          if (id) {
            setView("records");
            setSelected(id);
          }
        }}
      />
    );
  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        desc={EDU_LABELS[kind]}
        action={
          list.data?.can_create ? (
            <Button onClick={() => (isPlanKind(kind) ? setWizard("new") : setCreating(true))}>
              <Plus className="size-4" />
              {isPlanKind(kind) ? tx("ws25.edu.desk.15") : tx("ws25.edu.desk.16")}
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {kinds.length > 1 ? (
          <Tabs
            value={kind}
            onValueChange={(v) => {
              setKind(v as EduKind);
              setF(EMPTY_FILTER);
              setPage(0);
            }}
            dir="rtl"
          >
            <TabsList className="h-auto flex-wrap">
              {kinds.map((k) => (
                <TabsTrigger key={k} value={k} className="px-4">
                  {EDU_LABELS[k]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        ) : (
          <span />
        )}
        {isPlanKind(kind) ? (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={showGuide}
            onClick={() => setShowGuide(!showGuide)}
          >
            <Info className="size-4" />
            {tx("ws25.edu.desk.17")}
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={view === "dashboard" ? "default" : "outline"}
              onClick={() => setView("dashboard")}
            >
              <LayoutDashboard className="size-4" />
              {tx("ws25.edu.desk.18")}
            </Button>
            <Button
              size="sm"
              variant={view === "records" ? "default" : "outline"}
              onClick={() => setView("records")}
            >
              <List className="size-4" />
              {tx("ws25.edu.desk.19")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={showGuide}
              onClick={() => setShowGuide(!showGuide)}
            >
              <Info className="size-4" />
              {tx("ws25.edu.desk.17")}
            </Button>
          </div>
        )}
      </div>
      {showGuide && (
        <p className="rounded-lg border-s-4 border-primary bg-muted/40 p-3 text-sm leading-7">
          {EDU_TEXT[kind].hint}
        </p>
      )}
      {kind === "case" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="size-4" />
          {tx("ws25.edu.desk.20")}
        </p>
      )}
      {isPlanKind(kind) ? (
        <PlanBoard
          key={kind}
          school={school}
          schoolName={active?.schoolName}
          kind={kind}
          title={title}
          open={setSelected}
          create={list.data?.can_create ? () => setWizard("new") : undefined}
        />
      ) : (
        <>
          <div className="space-y-3 rounded-xl border bg-card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="size-4 text-muted-foreground" />
              <div className="relative min-w-48 flex-1">
                <Search className="absolute start-3 top-3 size-4 text-muted-foreground" />
                <Input
                  aria-label={tx("ws25.edu.desk.21")}
                  placeholder={tx("ws25.edu.desk.22")}
                  className="ps-9"
                  value={f.q}
                  onChange={(e) => set({ q: e.target.value })}
                />
              </div>
              {list.data?.can_export &&
                (["xlsx", "pdf", "print"] as const).map((x) => (
                  <Button
                    key={x}
                    variant="outline"
                    size="sm"
                    disabled={exporting}
                    onClick={() => void doExport(x)}
                  >
                    {x === "xlsx" ? (
                      <FileSpreadsheet className="size-4" />
                    ) : x === "pdf" ? (
                      <FileDown className="size-4" />
                    ) : (
                      <Printer className="size-4" />
                    )}
                    {x === "print" ? tx("ws25.edu.desk.23") : x === "xlsx" ? "Excel" : "PDF"}
                  </Button>
                ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
              <select
                aria-label={tx("ws25.edu.desk.4")}
                className={selectCls("w-full")}
                value={f.category}
                onChange={(e) => set({ category: e.target.value })}
              >
                <option value="">{tx("ws25.edu.desk.24")}</option>
                {Object.entries(EDU_CATEGORIES[kind]).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <select
                aria-label={EDU_AREAS[kind].label}
                className={selectCls("w-full")}
                value={f.area}
                onChange={(e) => set({ area: e.target.value })}
              >
                <option value="">
                  {EDU_AREAS[kind].label}
                  {tx("ws25.edu.desk.25")}
                </option>
                {Object.entries(EDU_AREAS[kind].options).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <select
                aria-label={tx("ws25.edu.desk.8")}
                className={selectCls("w-full")}
                value={f.status}
                onChange={(e) => set({ status: e.target.value })}
              >
                <option value="">{tx("ws25.edu.desk.26")}</option>
                {Object.entries(statusOptions(kind)).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <select
                aria-label={tx("ws25.edu.desk.5")}
                className={selectCls("w-full")}
                value={f.priority}
                onChange={(e) => set({ priority: e.target.value })}
              >
                <option value="">{tx("ws25.edu.desk.27")}</option>
                {Object.entries(EDU_PRIORITY).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <Input
                type="date"
                aria-label={tx("ws25.edu.desk.28")}
                value={f.from}
                onChange={(e) => set({ from: e.target.value })}
              />
              <Input
                type="date"
                aria-label={tx("ws25.edu.desk.29")}
                value={f.to}
                onChange={(e) => set({ to: e.target.value })}
              />
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={f.overdue}
                    onChange={(e) => set({ overdue: e.target.checked })}
                  />
                  {tx("ws25.edu.desk.30")}
                </label>
                {filtered && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setF(EMPTY_FILTER);
                      setPage(0);
                    }}
                  >
                    <RotateCcw className="size-4" />
                    {tx("ws25.edu.desk.31")}
                  </Button>
                )}
              </div>
            </div>
          </div>
          {view === "dashboard" ? (
            stats.isLoading ? (
              <LoadingState />
            ) : stats.error ? (
              <ErrorState message={arabicError(stats.error)} onRetry={() => stats.refetch()} />
            ) : stats.data ? (
              <EduDashboard
                kind={kind}
                s={stats.data}
                filter={f}
                pick={(field, v) => {
                  set({ [field]: v });
                  setView("records");
                }}
              />
            ) : null
          ) : list.isLoading ? (
            <LoadingState />
          ) : list.error ? (
            <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
          ) : !list.data?.rows.length ? (
            <EmptyState title={filtered ? tx("ws25.edu.desk.32") : tx("ws25.edu.desk.33")} />
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    {HEADERS(kind)
                      .slice(0, 9)
                      .map((h) => (
                        <th key={h} className="whitespace-nowrap p-3 text-start font-medium">
                          {h}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {list.data.rows.map((r) => {
                    const c = rowCells(kind, r);
                    return (
                      <tr
                        key={r.id}
                        className="cursor-pointer border-t hover:bg-muted/30"
                        onClick={() => setSelected(r.id)}
                      >
                        <td className="p-3 font-medium">{c[0]}</td>
                        <td className="p-3">
                          <span className="font-semibold text-primary">{r.title}</span>
                          {r.shared && (
                            <span className="ms-2 text-xs text-primary">
                              {tx("ws25.edu.desk.34")}
                            </span>
                          )}
                          {r.course && (
                            <span className="block text-xs text-muted-foreground">{r.course}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap p-3">{c[2]}</td>
                        <td className="whitespace-nowrap p-3">{c[3] || "—"}</td>
                        <td className="p-3">
                          <span
                            className={`whitespace-nowrap rounded-md px-2 py-0.5 text-xs ${PRIORITY_TONE[r.priority] ?? ""}`}
                          >
                            {c[4]}
                          </span>
                        </td>
                        <td className="whitespace-nowrap p-3">{c[5]}</td>
                        <td
                          className={`whitespace-nowrap p-3 ${isOverdue(r, t) ? "font-semibold text-destructive" : ""}`}
                        >
                          {c[6] || "—"}
                        </td>
                        <td className="whitespace-nowrap p-3">
                          <span className="rounded-md bg-secondary px-2 py-0.5 text-xs">
                            {c[7]}
                          </span>
                        </td>
                        <td className="whitespace-nowrap p-3">{c[8] || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {view === "records" && (list.data?.total ?? 0) > 25 && (
            <div className="flex items-center justify-end gap-3">
              <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
                {tx("ws25.edu.desk.35")}
              </Button>
              <span className="text-sm">
                {page + 1} / {Math.ceil((list.data?.total ?? 0) / 25)}
              </span>
              <Button
                variant="outline"
                disabled={(page + 1) * 25 >= (list.data?.total ?? 0)}
                onClick={() => setPage(page + 1)}
              >
                {tx("ws25.edu.desk.36")}
              </Button>
            </div>
          )}
        </>
      )}
      <Dialog
        open={creating || !!selected}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false);
            setSelected(null);
          }
        }}
      >
        <DialogContent
          className={`max-h-[90vh] overflow-y-auto ${isPlanKind(kind) && selected ? "max-w-5xl" : "max-w-3xl"}`}
        >
          <DialogHeader>
            <DialogTitle>{EDU_LABELS[kind]}</DialogTitle>
          </DialogHeader>
          {selected && isPlanKind(kind) ? (
            <PlanDetail
              id={selected}
              school={school}
              schoolName={active?.schoolName}
              changed={done}
              openWizard={(r) => {
                setSelected(null);
                setWizard(r);
              }}
            />
          ) : selected ? (
            <RecordDetail
              id={selected}
              school={school}
              schoolName={active?.schoolName}
              changed={done}
              openWizard={(r) => {
                setSelected(null);
                setWizard(r);
              }}
            />
          ) : creating ? (
            <RecordEditor
              school={school}
              kind={kind}
              done={(id) => {
                setCreating(false);
                setSelected(id);
                done();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RecordEditor({
  school,
  kind,
  row,
  done,
}: {
  school: string;
  kind: EduKind;
  row?: EduRecord;
  done: (id: string) => void;
}) {
  const tx = useT();
  const categories = EDU_CATEGORIES[kind];
  const areas = EDU_AREAS[kind];
  const text = EDU_TEXT[kind];
  const [personQ, setPersonQ] = useState("");
  const [person, setPerson] = useState(row?.student_id ?? row?.teacher_id ?? "");
  const [v, setV] = useState({
    title: row?.title ?? "",
    description: row?.description ?? "",
    category: row?.category ?? Object.keys(categories)[0] ?? "",
    area: row?.area ?? "",
    priority: row?.priority ?? "normal",
    record_date: row?.record_date ?? today(),
    due_date: row?.due_date ?? "",
    actions: row?.actions ?? "",
    level: row?.level ?? "",
    rating: row?.rating ? String(row.rating) : "",
    status: row?.status ?? (isPlanKind(kind) ? "draft" : "open"),
    shared: row?.shared ?? false,
  });
  const [course, setCourse] = useState(row?.course_id ?? "");
  const [goals, setGoals] = useState<string[]>(row?.goals?.length ? row.goals : [""]);
  const [busy, setBusy] = useState(false);
  const teachers = teacherKind(kind);
  const locked = !!row?.followups?.some((x) => x.goal_index !== null);
  const pool = useQuery({
    queryKey: ["edu-pool", school, kind, personQ],
    enabled: !row,
    queryFn: () =>
      rpc<{ id: string; name: string }[]>("edu_pool", {
        _school: school,
        _kind: kind,
        _q: personQ,
      }),
  });
  const courses = useQuery({
    queryKey: ["edu-courses", person],
    enabled: kind === "student_plan" && !!person && !row,
    queryFn: () => rpc<{ id: string; name: string }[]>("edu_courses", { _student: person }),
  });
  const field = (k: keyof typeof v) => ({
    value: String(v[k]),
    onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }),
  });
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const id = await rpc<string>("edu_save", {
            _school: school,
            _id: row?.id ?? null,
            _rev: row?.rev ?? null,
            _p: {
              kind,
              ...v,
              rating: v.rating || null,
              due_date: v.due_date || null,
              student_id: teachers ? null : person,
              teacher_id: teachers ? person : null,
              course_id: kind === "student_plan" ? course : null,
              goals: goals.map((g) => g.trim()).filter(Boolean),
            },
          });
          toast.success(tx("ws25.edu.desk.37"));
          done(id);
        } catch (err) {
          toast.error(arabicError(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="edu-person">
            {teachers ? tx("ws25.edu.desk.1") : tx("ws25.edu.desk.2")}
          </Label>
          {row ? (
            <p className="text-sm">{row.person}</p>
          ) : (
            <>
              <Input
                aria-label={teachers ? tx("ws25.edu.desk.38") : tx("ws25.edu.desk.39")}
                placeholder={tx("ws25.edu.desk.40")}
                value={personQ}
                onChange={(e) => setPersonQ(e.target.value)}
              />
              <select
                id="edu-person"
                className={selectCls("w-full")}
                value={person}
                required
                onChange={(e) => {
                  setPerson(e.target.value);
                  setCourse("");
                }}
              >
                <option value="">{tx("ws25.edu.desk.41")}</option>
                {pool.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {pool.error && <ErrorState message={arabicError(pool.error)} />}
            </>
          )}
        </div>
        {kind === "student_plan" ? (
          <div className="space-y-2">
            <Label htmlFor="edu-course">{tx("ws25.edu.desk.11")}</Label>
            {row ? (
              <p className="text-sm">{row.course ?? tx("ws25.edu.desk.42")}</p>
            ) : (
              <>
                <select
                  id="edu-course"
                  required
                  className={selectCls("w-full")}
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                >
                  <option value="">{tx("ws25.edu.desk.43")}</option>
                  {courses.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {courses.error && <ErrorState message={arabicError(courses.error)} />}
              </>
            )}
          </div>
        ) : (
          <span className="hidden sm:block" />
        )}
        <div className="space-y-2">
          <Label htmlFor="edu-cat">{tx("ws25.edu.desk.4")}</Label>
          <select id="edu-cat" className={selectCls("w-full")} {...field("category")}>
            {Object.entries(categories).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="edu-area">{areas.label}</Label>
          <select id="edu-area" className={selectCls("w-full")} {...field("area")}>
            <option value="">—</option>
            {Object.entries(areas.options).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="edu-date">
            {kind === "supervision" ? tx("ws25.edu.desk.44") : tx("ws25.edu.desk.6")}
          </Label>
          <Input id="edu-date" type="date" required {...field("record_date")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edu-due">
            {kind === "supervision" ? tx("ws25.edu.desk.45") : tx("ws25.edu.desk.46")}
          </Label>
          <Input id="edu-due" type="date" min={v.record_date} {...field("due_date")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edu-pr">{tx("ws25.edu.desk.5")}</Label>
          <select id="edu-pr" className={selectCls("w-full")} {...field("priority")}>
            {Object.entries(EDU_PRIORITY).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="edu-status">{tx("ws25.edu.desk.8")}</Label>
          <select id="edu-status" className={selectCls("w-full")} {...field("status")}>
            {Object.entries(statusOptions(kind)).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        {kind === "talent" && (
          <div className="space-y-2">
            <Label htmlFor="edu-lv">{tx("ws25.edu.desk.47")}</Label>
            <select id="edu-lv" className={selectCls("w-full")} {...field("level")}>
              <option value="">—</option>
              {Object.entries(EDU_LEVELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        )}
        {kind === "supervision" && (
          <div className="space-y-2">
            <Label htmlFor="edu-rt">{tx("ws25.edu.desk.48")}</Label>
            <select id="edu-rt" className={selectCls("w-full")} {...field("rating")}>
              <option value="">{tx("ws25.edu.desk.49")}</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="edu-title">{tx("ws25.edu.desk.3")}</Label>
        <Input id="edu-title" required minLength={2} maxLength={200} {...field("title")} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="edu-description">{text.description}</Label>
        <Textarea
          id="edu-description"
          required
          rows={4}
          maxLength={12000}
          {...field("description")}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="edu-actions">{text.actions}</Label>
        <Textarea id="edu-actions" rows={3} maxLength={8000} {...field("actions")} />
      </div>
      <div className="space-y-2 border-t pt-4">
        <Label>{text.goals}</Label>
        {locked && <p className="text-xs text-muted-foreground">{tx("ws25.edu.desk.50")}</p>}
        {goals.map((g, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-6 text-sm text-muted-foreground">{i + 1}.</span>
            <Input
              aria-label={tx("ws25.edu.desk.51", { p0: i + 1 })}
              value={g}
              maxLength={1000}
              disabled={locked}
              onChange={(e) => setGoals(goals.map((x, j) => (j === i ? e.target.value : x)))}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={tx("ws25.edu.desk.52", { p0: i + 1 })}
              disabled={locked}
              onClick={() => setGoals(goals.filter((_, j) => j !== i))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked}
          onClick={() => setGoals([...goals, ""])}
        >
          <Plus className="size-4" />
          {tx("ws25.edu.desk.53")}
        </Button>
      </div>
      {kind === "student_plan" && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={v.shared}
            onChange={(e) => setV({ ...v, shared: e.target.checked })}
          />
          {tx("ws25.edu.desk.54")}
        </label>
      )}
      <div className="flex justify-end border-t pt-4">
        <Button disabled={busy || !person || (kind === "student_plan" && !course)}>
          {busy ? tx("ws25.edu.desk.55") : tx("ws25.edu.desk.56")}
        </Button>
      </div>
    </form>
  );
}

function RecordDetail({
  id,
  school,
  schoolName,
  changed,
  openWizard,
}: {
  id: string;
  school: string;
  schoolName?: string | undefined;
  changed: () => void;
  openWizard: (r: EduRecord) => void;
}) {
  const tx = useT();
  const detail = useQuery({
    queryKey: ["edu-detail", id],
    queryFn: () => rpc<EduRecord>("edu_detail", { _id: id }),
  });
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (detail.isLoading) return <LoadingState />;
  if (detail.error) return <ErrorState message={arabicError(detail.error)} />;
  const r = detail.data;
  if (!r) return null;
  async function follow(goal: number | null, completed: boolean | null) {
    if (!r) return;
    setBusy(true);
    try {
      await rpc("edu_follow", {
        _id: id,
        _rev: r.rev,
        _goal: goal,
        _completed: completed,
        _note:
          note.trim() ||
          (goal === null ? "" : completed ? tx("ws25.edu.desk.57") : tx("ws25.edu.desk.58")),
      });
      setNote("");
      changed();
      await detail.refetch();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  if (editing)
    return (
      <RecordEditor
        school={school}
        kind={r.kind}
        row={r}
        done={() => {
          setEditing(false);
          changed();
          void detail.refetch();
        }}
      />
    );
  const p = planProgress(r.goals, r.followups ?? []);
  const text = EDU_TEXT[r.kind];
  const facts: [string, string][] = (
    [
      [tx("ws25.edu.desk.4"), EDU_CATEGORIES[r.kind][r.category] ?? r.category],
      [EDU_AREAS[r.kind].label, EDU_AREAS[r.kind].options[r.area] ?? ""],
      [tx("ws25.edu.desk.5"), EDU_PRIORITY[r.priority] ?? ""],
      [tx("ws25.edu.desk.6"), r.record_date],
      [tx("ws25.edu.desk.7"), r.due_date ?? ""],
      [tx("ws25.edu.desk.8"), statusOptions(r.kind)[r.status] ?? r.status],
      [tx("ws25.edu.desk.11"), r.course ?? ""],
      [tx("ws25.edu.desk.59"), EDU_LEVELS[r.level] ?? ""],
      [tx("ws25.edu.desk.9"), r.rating ? `${r.rating} / 5` : ""],
    ] as [string, string][]
  ).filter(([, x]) => x);
  const print = () =>
    printReport(
      {
        title: `${EDU_LABELS[r.kind]} — ${r.title}`,
        school: schoolName,
        filters: [r.person],
      },
      [tx("ws25.edu.desk.60"), tx("ws25.edu.desk.61")],
      [
        ...facts,
        [text.description, r.description],
        [text.actions, r.actions],
        ...r.goals.map(
          (g, i) =>
            [
              `${i + 1}. ${g}`,
              goalDone(r.followups ?? [], i) ? tx("ws25.edu.desk.62") : tx("ws25.edu.desk.63"),
            ] as [string, string],
        ),
        ...(r.followups ?? []).map(
          (x) =>
            [
              tx("ws25.edu.desk.64", { p0: schoolTime(x.created_at) }),
              `${x.note} (${x.actor_name})`,
            ] as [string, string],
        ),
      ].filter(([, x]) => x),
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{r.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{r.person}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={print}>
            <Printer className="size-4" />
            {tx("ws25.edu.desk.23")}
          </Button>
          {r.can_edit && r.status !== "closed" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => (r.kind === "student_plan" ? openWizard(r) : setEditing(true))}
            >
              {r.status === "draft" ? tx("ws25.edu.desk.65") : tx("ws25.edu.desk.66")}
            </Button>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-3">
        {facts.map(([k, x]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="font-medium">{x}</dd>
          </div>
        ))}
      </dl>
      {isPlanKind(r.kind) && r.can_edit && (
        <PlanStatusBar
          r={r}
          school={school}
          changed={() => {
            changed();
            void detail.refetch();
          }}
        />
      )}
      <section>
        <h3 className="mb-1 text-sm font-semibold">{text.description}</h3>
        <p className="whitespace-pre-wrap break-words text-sm leading-7">{r.description}</p>
      </section>
      {r.actions && (
        <section>
          <h3 className="mb-1 text-sm font-semibold">{text.actions}</h3>
          <p className="whitespace-pre-wrap break-words text-sm leading-7">{r.actions}</p>
        </section>
      )}
      {r.goals.length > 0 && (
        <section className="space-y-3 border-y py-4">
          <h3 className="flex items-center justify-between text-sm font-semibold">
            <span>{text.goals}</span>
            <span className="text-primary">
              {p.done} / {p.total}
            </span>
          </h3>
          <div className="h-2 rounded-full bg-muted">
            <div
              className="h-2 rounded-full bg-primary"
              style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }}
            />
          </div>
          {r.goals.map((g, i) => (
            <label key={i} className="flex items-start gap-3 text-sm">
              <input
                className="mt-1 size-4 shrink-0"
                type="checkbox"
                aria-label={tx("ws25.edu.desk.67", { p0: i + 1 })}
                checked={goalDone(r.followups ?? [], i)}
                disabled={!r.can_edit || busy}
                onChange={(e) => void follow(i, e.target.checked)}
              />
              <span>
                {i + 1}. {g}
              </span>
            </label>
          ))}
        </section>
      )}
      {r.can_ack && (
        <div className="space-y-2 border-b pb-4">
          <Button
            variant="outline"
            disabled={busy || !!r.acks?.length}
            onClick={async () => {
              setBusy(true);
              try {
                await rpc("edu_ack", { _id: id, _rev: r.rev });
                toast.success(tx("ws25.edu.desk.68"));
                await detail.refetch();
              } catch (e) {
                toast.error(arabicError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <ClipboardCheck className="size-4" />
            {r.acks?.length ? tx("ws25.edu.desk.69") : tx("ws25.edu.desk.70")}
          </Button>
        </div>
      )}
      {r.kind === "student_plan" && r.shared && r.can_edit && (
        <p className="text-xs text-muted-foreground">
          {r.acks?.length
            ? r.acks
                .map((a) =>
                  tx("ws25.edu.desk.71", {
                    name: a.name,
                    p1: schoolTime(a.created_at),
                  }),
                )
                .join(" · ")
            : tx("ws25.edu.desk.72")}
        </p>
      )}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">{tx("ws25.edu.desk.73")}</h3>
        {!r.followups?.length ? (
          <p className="text-sm text-muted-foreground">{tx("ws25.edu.desk.74")}</p>
        ) : (
          <ol className="space-y-3 border-s ps-4">
            {r.followups.map((x) => (
              <li key={x.id}>
                <p className="whitespace-pre-wrap break-words text-sm">{x.note}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {x.actor_name} · {schoolTime(x.created_at)}
                </p>
              </li>
            ))}
          </ol>
        )}
        {r.can_edit && (
          <div className="space-y-2">
            <Textarea
              aria-label={tx("ws25.edu.desk.75")}
              placeholder={tx("ws25.edu.desk.76")}
              value={note}
              maxLength={4000}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !note.trim()}
              onClick={() => void follow(null, null)}
            >
              <Plus className="size-4" />
              {tx("ws25.edu.desk.77")}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
