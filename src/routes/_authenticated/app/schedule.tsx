import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Pin, PinOff, Printer, ShieldCheck, Wand2 } from "lucide-react";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { db, useOptions, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { WeekGrid } from "@/components/week-grid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExportButtons } from "@/components/list-tools";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { arabicError, useSession, type AppContext } from "@/lib/session";
import { useSchoolPerms } from "@/lib/school-perms";
import { canEditSchedule, scheduleLabel, scheduleTabs, type ScheduleTab } from "@/lib/roles";
import { anyPermission, workspacePages } from "@/lib/workspace-perms";
import { SubstitutionsTab } from "@/components/schedule/substitutions-tab";
import { SettingsTab } from "@/components/schedule/settings-tab";
import { GeneratePanel } from "@/components/schedule/generate-panel";
import {
  byCell,
  todayISO,
  useCurrentTimetable,
  useDaySetup,
  useSlots,
  weekDates,
} from "@/lib/schedule";
import { dayNamesL, slotLabelL } from "@/i18n/ws27-labels";
import { tr, useT } from "@/i18n";
import { lazyT } from "@/i18n/ws27";
import { useWorkspaceYear } from "@/lib/workspace-year";

export const Route = createFileRoute("/_authenticated/app/schedule")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    tab?: ScheduleTab | undefined;
    teacher?: string | undefined;
    date?: string | undefined;
  } => ({
    tab:
      s["tab"] === "subs" || s["tab"] === "settings" || s["tab"] === "timetable"
        ? s["tab"]
        : undefined,
    teacher: typeof s["teacher"] === "string" && s["teacher"] ? s["teacher"] : undefined,
    date:
      typeof s["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["date"])
        ? s["date"]
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: tr("w27.0024") },
      { name: "description", content: tr("w27.0025") },
      { property: "og:title", content: "الجداول الدراسية — ركاز" },
      {
        property: "og:description",
        content: "جداول المدرسة حسب العام الدراسي والصلاحيات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
const TAB_LABEL: Record<ScheduleTab, string> = lazyT(() => ({
  timetable: tr("w27.0026"),
  subs: tr("w27.0027"),
  settings: tr("w27.0012"),
}));

type Ctx = AppContext & { schoolId: string };
const sel = selectCls("w-full");

function Page() {
  return (
    <RequireSchool nav="schedule" extra={(p) => workspacePages(p).includes("schedule")}>
      {(ctx) => <ManagerTabs ctx={ctx} />}
    </RequireSchool>
  );
}

function ManagerTabs({ ctx }: { ctx: Ctx }) {
  useT();
  const permissions = useSchoolPerms(ctx.schoolId);
  const settings = anyPermission(permissions, [
    "schedule_day.view",
    "schedule_day.edit",
    "schedule_rooms.view",
    "schedule_rooms.edit",
    "schedule_loads.view",
    "schedule_loads.edit",
    "schedule_availability.view",
    "schedule_availability.edit",
    "schedule_requirements.view",
    "schedule_requirements.edit",
    "schedule_sub_policy.view",
    "schedule_sub_policy.edit",
  ]);
  const tabs: ScheduleTab[] = [
    "timetable",
    ...(scheduleTabs(ctx.role).includes("subs") ? ["subs" as const] : []),
    ...(settings ? ["settings" as const] : []),
  ];
  const { tab: wanted = "timetable", teacher: pickTeacher, date: pickDate } = Route.useSearch();
  const tab = tabs.includes(wanted) ? wanted : "timetable";
  const nav = useNavigate({ from: "/app/schedule" });
  const editor = anyPermission(permissions, [
    "schedule_drafts.view",
    "schedule_drafts.create",
    "schedule_drafts.edit",
    "schedule_drafts.generate",
    "schedule_drafts.publish",
    "schedule_drafts.revise",
  ]);
  return (
    <>
      <PageHeader title={tr("w27.0028")} desc={editor ? tr("w27.0029") : tr("w27.0030")} />
      <div role="tablist" aria-label={tr("w27.0031")} className="mb-5 flex gap-1 border-b">
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => nav({ search: { tab: t }, replace: true })}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>
      {tab === "subs" ? (
        <SubstitutionsTab ctx={ctx} initialTeacher={pickTeacher} initialDate={pickDate} />
      ) : tab === "settings" ? (
        <SettingsTab ctx={ctx} />
      ) : editor ? (
        <Manager ctx={ctx} />
      ) : (
        <Viewer ctx={ctx} embedded />
      )}
    </>
  );
}

function SlotCard({
  s,
  show,
  sub,
  problem,
}: {
  s: Row;
  show: ("teacher" | "section")[];
  sub?: Row | undefined;
  problem?: string | undefined;
}) {
  useT();
  const l = slotLabelL(s);
  return (
    <div
      className={`rounded-md p-1.5 text-xs leading-5 ${problem ? "bg-destructive/10 ring-1 ring-destructive" : "bg-primary/10"} ${s["pinned"] ? "border-s-4 border-primary" : ""}`}
      data-testid="slot"
      data-pinned={s["pinned"] ? "1" : "0"}
    >
      <p className="font-semibold text-foreground">
        {s["pinned"] && (
          <span aria-label={tr("w27.0032")} title={tr("w27.0033")}>
            📌{" "}
          </span>
        )}
        {l.subject}
      </p>
      {problem && <p className="font-semibold text-destructive">⚠ {problem}</p>}
      {show.includes("section") && <p>{l.section}</p>}
      {show.includes("teacher") && (
        <p className={sub ? "line-through opacity-60" : ""}>{l.teacher}</p>
      )}
      {sub && (
        <p className="font-semibold text-primary">
          {tr("w27.0034")}{" "}
          {sub["teachers"]?.full_name ??
            s["_names"]?.get(sub["substitute_teacher_id"]) ??
            tr("w27.0035")}
        </p>
      )}
      {l.room && <p className="text-muted-foreground">{l.room}</p>}
    </div>
  );
}

function Filter({
  slots,
  value,
  onChange,
  sectionsOnly,
  withRooms,
  names,
}: {
  slots: Row[];
  value: string;
  onChange: (v: string) => void;
  sectionsOnly?: boolean;
  withRooms?: boolean;
  names?: Map<string, string[]> | undefined;
}) {
  useT();
  const rms = useMemo(
    () => [
      ...new Map(
        slots.filter((s) => s["room_id"]).map((s) => [s["room_id"], slotLabelL(s).room]),
      ).entries(),
    ],
    [slots],
  );
  const secs = useMemo(
    () => [...new Map(slots.map((s) => [s["section_id"], slotLabelL(s).section])).entries()],
    [slots],
  );
  const tchs = useMemo(
    () => [...new Map(slots.map((s) => [s["teacher_id"], slotLabelL(s).teacher])).entries()],
    [slots],
  );
  return (
    <select
      className={sel + " sm:w-72"}
      aria-label={tr("w27.0036")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{tr("w27.0037")}</option>
      <optgroup label={tr("w27.0038")}>
        {secs.map(([id, n]) => (
          <option key={id} value={"s:" + id}>
            {names?.get(id as string)?.length
              ? tr("w27.0039", {
                  p0: String(names.get(id as string)!.join(tr("w27.0040"))),
                  p1: String(n),
                })
              : tr("w27.0041", { p0: String(n) })}
          </option>
        ))}
      </optgroup>
      {!sectionsOnly && (
        <optgroup label={tr("w27.0042")}>
          {tchs.map(([id, n]) => (
            <option key={id} value={"t:" + id}>
              {n || tr("w27.0043")}
            </option>
          ))}
        </optgroup>
      )}
      {withRooms && rms.length > 0 && (
        <optgroup label={tr("w27.0044")}>
          {rms.map(([id, n]) => (
            <option key={id} value={"r:" + id}>
              {n}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}
function ScheduleExport({
  rows,
  school,
  title,
  week,
  subBySlot,
  filters = [],
}: {
  rows: Row[];
  school: string;
  title: string;
  week?: string[];
  subBySlot?: Map<string, Row>;
  filters?: string[];
}) {
  useT();
  const sorted = [...rows].sort(
    (a, b) =>
      a["day"] - b["day"] ||
      String(a["periods"]?.start_time ?? "").localeCompare(String(b["periods"]?.start_time ?? "")),
  );
  return (
    <ExportButtons
      title={title}
      school={school}
      filters={filters}
      headers={[
        tr("w27.0045"),
        tr("w27.0046"),
        tr("w27.0047"),
        tr("w27.0048"),
        tr("w27.0049"),
        tr("w27.0050"),
        tr("w27.0051"),
        tr("w27.0052"),
        tr("w27.0032"),
      ]}
      rows={() =>
        sorted.map((s) => {
          const l = slotLabelL(s);
          const sub = week && subBySlot?.get(`${s["id"]}|${week[s["day"]]}`);
          return [
            dayNamesL()[s["day"]],
            s["periods"]?.name ?? "",
            tr("w27.0053", {
              p0: String(s["periods"]?.start_time ?? "").slice(0, 5),
              p1: String(s["periods"]?.end_time ?? "").slice(0, 5),
            }),
            l.subject,
            l.section,
            l.teacher,
            sub ? (sub["teachers"]?.full_name ?? tr("w27.0054")) : "",
            l.room ?? "",
            s["pinned"] ? tr("w27.0055") : "",
          ];
        })
      }
    />
  );
}
const NONE: Row[] = [];
const applyFilter = (slots: Row[], f: string) =>
  !f
    ? slots
    : f.startsWith("s:")
      ? slots.filter((s) => s["section_id"] === f.slice(2))
      : f.startsWith("r:")
        ? slots.filter((s) => s["room_id"] === f.slice(2))
        : slots.filter((s) => s["teacher_id"] === f.slice(2));

const TT_KINDS: Record<string, string> = lazyT(() => ({
  basic: tr("w27.0056"),
  prep: tr("w27.0057"),
  summer: tr("w27.0058"),
  winter: tr("w27.0059"),
  ramadan: tr("w27.0060"),
}));

/* ============ Manager: drafts, editor, generation, validation, publish, versions ============ */
function Manager({ ctx }: { ctx: Ctx }) {
  useT();
  const S = ctx.schoolId;
  const year = useWorkspaceYear(S)?.year?.id ?? "00000000-0000-0000-0000-000000000000";
  const permissions = useSchoolPerms(S);
  const can = (action: string) => !!permissions?.[`schedule_drafts.${action}`];
  const qc = useQueryClient();
  const setup = useDaySetup(S);
  const years = useOptions("academic_years", "name", S);
  const terms = useOptions("terms", "name", S);
  const tts = useQuery({
    queryKey: ["timetables", S, year],
    queryFn: async () => {
      const { data, error } = await db
        .from("timetables")
        .select("*")
        .eq("school_id", S)
        .eq("year_id", year)
        .neq("status", "discarded")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  const [sel_, setSel] = useState<string>("");
  const [nf, setNf] = useState({
    name: tr("w27.0056"),
    year: "",
    term: "",
    kind: "basic",
  });
  const [filter, setFilter] = useState("");
  const [eff, setEff] = useState(todayISO());
  const [adding, setAdding] = useState<{ day: number; period: Row } | null>(null);
  const [gen, setGen] = useState(false);
  const [versions, setVersions] = useState(false);
  const [problems, setProblems] = useState<Row[] | null>(null);
  useEffect(() => {
    if (!sel_ && tts.data?.length) setSel(tts.data[0]!["id"]);
  }, [tts.data, sel_]);
  const tt = tts.data?.find((t) => t["id"] === sel_);
  const slots = useSlots(tt?.["id"]);
  useEffect(() => setProblems(null), [sel_]);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["timetables", S] });
    qc.invalidateQueries({ queryKey: ["slots"] });
    qc.invalidateQueries({ queryKey: ["current-tt"] });
    qc.invalidateQueries({ queryKey: ["tt-input"] });
    qc.invalidateQueries({ queryKey: ["tt-loads", S] });
  };
  const validate = async () => {
    if (!tt) return;
    const { data, error } = await db.rpc("tt_validate" as never, { _tt: tt["id"] } as never);
    if (error) return void toast.error(arabicError(error));
    setProblems((data ?? []) as unknown as Row[]);
  };

  if (setup.isLoading || tts.isLoading) return <LoadingState />;
  if (setup.error || tts.error)
    return <ErrorState message={arabicError(setup.error ?? tts.error)} />;
  const d = setup.data!;
  if (!d.periods.some((p) => p["kind"] === "lesson"))
    return <EmptyState title={tr("w27.0061")} hint={tr("w27.0062")} />;
  const isDraft = tt?.["status"] === "draft";
  const shown = applyFilter(slots.data ?? [], filter);
  const cells = byCell(shown);
  const ttLabel = (t: Row) =>
    `${TT_KINDS[t["kind"] as string] ?? ""} — ` +
    (t["status"] === "draft"
      ? t["based_on"]
        ? tr("w27.0063")
        : tr("w27.0064")
      : tr("w27.0065", {
          p0: String(t["version"]),
          p1: String(t["is_active"] ? tr("w27.0066") : ""),
        }));
  const activeTt = tts.data?.find((t) => t["is_active"]);
  const activate = async (t: Row) => {
    if (
      !(await ask(
        activeTt
          ? tr("w27.0067", {
              p0: String(t["name"]),
              p1: String(activeTt["name"]),
            })
          : tr("w27.0068", { p0: String(t["name"]) }),
      ))
    )
      return;
    const { error } = await db.rpc("tt_activate" as never, { _id: t["id"] } as never);
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("w27.0069"));
    refresh();
  };
  const filterLabel = !filter
    ? tr("w27.0037")
    : filter.startsWith("s:")
      ? tr("w27.0041", { p0: String(slotLabelL(shown[0] ?? {}).section) })
      : filter.startsWith("t:")
        ? tr("w27.0070", { p0: String(slotLabelL(shown[0] ?? {}).teacher) })
        : tr("w27.0071", { p0: String(slotLabelL(shown[0] ?? {}).room) });
  const problemBySlot = new Map(
    (problems ?? []).filter((p) => p["slot_id"]).map((p) => [p["slot_id"], p["message"]]),
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
        <div className="space-y-1">
          <Label htmlFor="tt-pick">{tr("w27.0072")}</Label>
          <select
            id="tt-pick"
            className={selectCls("w-80")}
            value={sel_}
            onChange={(e) => setSel(e.target.value)}
          >
            {!tts.data?.length && <option value="">{tr("w27.0073")}</option>}
            {tts.data?.map((t) => (
              <option key={t["id"]} value={t["id"]}>
                {t["name"]} — {ttLabel(t)}
              </option>
            ))}
          </select>
        </div>
        <Button variant="outline" size="sm" onClick={() => setVersions((v) => !v)}>
          {tr("w27.0074")}
        </Button>
        {tt && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${isDraft ? "bg-accent text-accent-foreground" : "bg-primary/10 text-primary"}`}
          >
            {isDraft ? tr("w27.0075") : tr("w27.0076", { p0: String(tt["version"]) })}
          </span>
        )}
        {tt?.["is_active"] && (
          <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground">
            {tr("w27.0077")}
            {tt["activated_at"]
              ? tr("w27.0078", { p0: String(tt["activated_at"]).slice(0, 10) })
              : ""}
          </span>
        )}
        {tt && !isDraft && !tt["is_active"] && can("publish") && (
          <Button size="sm" onClick={() => activate(tt)}>
            {tr("w27.0079")}
          </Button>
        )}
      </div>
      {tts.data && tts.data.length > 0 && !activeTt && (
        <div className="mb-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-3 text-sm font-medium">
          {tr("w27.0080")}
        </div>
      )}
      {versions && (
        <section className="mb-4 grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border bg-card p-4 lg:col-span-2">
            <h2 className="mb-2 font-bold">{tr("w27.0081")}</h2>
            <ul className="space-y-1 text-sm">
              {tts.data?.map((t) => (
                <li key={t["id"]}>
                  <button
                    onClick={() => setSel(t["id"])}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start ${t["id"] === sel_ ? "border-primary bg-primary/5" : ""}`}
                  >
                    <span className="font-medium">{t["name"]}</span>
                    <span className="text-muted-foreground">{ttLabel(t)}</span>
                  </button>
                </li>
              ))}
              {!tts.data?.length && <li className="text-muted-foreground">{tr("w27.0082")}</li>}
            </ul>
          </div>
          {can("create") && (
            <form
              className="space-y-2 rounded-2xl border bg-card p-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!nf.year) return void toast.error(tr("w27.0083"));
                const { data, error } = await db
                  .from("timetables")
                  .insert({
                    school_id: S,
                    year_id: nf.year,
                    term_id: nf.term || null,
                    name: nf.name,
                    kind: nf.kind,
                  } as never)
                  .select()
                  .single();
                if (error) return void toast.error(arabicError(error));
                toast.success(tr("w27.0084"));
                refresh();
                setSel((data as Row)["id"]);
                setVersions(false);
              }}
            >
              <h2 className="font-bold">{tr("w27.0085")}</h2>
              <select
                className={sel}
                aria-label={tr("w27.0086")}
                value={nf.kind}
                onChange={(e) =>
                  setNf({
                    ...nf,
                    kind: e.target.value,
                    name: TT_KINDS[e.target.value] ?? nf.name,
                  })
                }
              >
                {Object.entries(TT_KINDS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <Input
                aria-label={tr("w27.0087")}
                value={nf.name}
                onChange={(e) => setNf({ ...nf, name: e.target.value })}
              />
              <select
                className={sel}
                aria-label={tr("w27.0088")}
                value={nf.year}
                onChange={(e) => setNf({ ...nf, year: e.target.value })}
              >
                <option value="">{tr("w27.0089")}</option>
                {years.data?.map((y) => (
                  <option key={y.value} value={y.value}>
                    {y.label}
                  </option>
                ))}
              </select>
              <select
                className={sel}
                aria-label={tr("w27.0090")}
                value={nf.term}
                onChange={(e) => setNf({ ...nf, term: e.target.value })}
              >
                <option value="">{tr("w27.0091")}</option>
                {terms.data?.map((y) => (
                  <option key={y.value} value={y.value}>
                    {y.label}
                  </option>
                ))}
              </select>
              <Button size="sm">{tr("w27.0085")}</Button>
            </form>
          )}
        </section>
      )}
      {!tts.data?.length && !versions && (
        <EmptyState title={tr("w27.0092")} hint={tr("w27.0093")} />
      )}

      {tt && (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
            <div className="space-y-1">
              <Label>{tr("w27.0036")}</Label>
              <Filter slots={slots.data ?? []} value={filter} onChange={setFilter} withRooms />
            </div>
            {isDraft ? (
              <>
                {can("generate") && (
                  <Button onClick={() => setGen(true)}>
                    <Wand2 className="me-1 size-4" /> {tr("w27.0094")}
                  </Button>
                )}
                <Button variant="outline" onClick={validate}>
                  <ShieldCheck className="me-1 size-4" /> {tr("w27.0095")}
                </Button>
                <div className="space-y-1">
                  <Label htmlFor="eff">{tr("w27.0096")}</Label>
                  <Input
                    id="eff"
                    type="date"
                    value={eff}
                    onChange={(e) => setEff(e.target.value)}
                  />
                </div>
                {can("publish") && (
                  <Button
                    onClick={async () => {
                      if (!(await ask(tr("w27.0097", { p0: String(eff) })))) return;
                      const { data, error } = await db.rpc("publish_timetable", {
                        _id: tt["id"],
                        _effective_from: eff,
                      });
                      if (error) {
                        toast.error(arabicError(error));
                        return void validate();
                      }
                      toast.success(tr("w27.0098", { p0: String(data) }));
                      refresh();
                    }}
                  >
                    {tr("w27.0099")}
                  </Button>
                )}
                {can("edit") && (
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      if (!(await ask(tr("w27.0100"), { destructive: true }))) return;
                      const { error } = await db
                        .from("timetables")
                        .update({ status: "discarded" })
                        .eq("id", tt["id"]);
                      if (error) return void toast.error(arabicError(error));
                      setSel("");
                      refresh();
                    }}
                  >
                    {tr("w27.0101")}
                  </Button>
                )}
              </>
            ) : (
              can("revise") && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    const { data, error } = await db.rpc("start_timetable_revision", {
                      _id: tt["id"],
                    });
                    if (error) return void toast.error(arabicError(error));
                    toast.success(tr("w27.0102"));
                    refresh();
                    setSel(data);
                  }}
                >
                  {tr("w27.0103")}
                </Button>
              )
            )}
            <span className="text-sm text-muted-foreground">
              {slots.data?.length ?? 0} {tr("w27.0104")}
              {isDraft
                ? tr("w27.0105", {
                    p0: String((slots.data ?? []).filter((x) => x["pinned"]).length),
                  })
                : ""}
            </span>
            <ScheduleExport
              rows={shown}
              school={ctx.schoolName}
              title={tr("w27.0106", {
                p0: String(
                  isDraft
                    ? tr("w27.0107")
                    : tr("w27.0108") +
                        (tt["version"] ?? "") +
                        tr("w27.0109") +
                        tt["effective_from"],
                ),
              })}
              filters={[tt["name"], filterLabel]}
            />
          </div>
          {problems && (
            <section
              className={`mb-4 rounded-2xl border p-4 ${problems.length ? "border-destructive/40 bg-destructive/5" : "bg-primary/5"}`}
              aria-live="polite"
              data-testid="tt-problems"
            >
              <h2 className="mb-1 font-bold">
                {problems.length ? tr("w27.0110", { p0: String(problems.length) }) : tr("w27.0111")}
              </h2>
              <ul className="max-h-48 space-y-0.5 overflow-y-auto text-sm">
                {problems.map((p, i) => (
                  <li key={i}>• {p["message"]}</li>
                ))}
              </ul>
            </section>
          )}
          {slots.isLoading ? (
            <LoadingState />
          ) : (
            <WeekGrid
              days={d.studyDays}
              periods={d.periods}
              cell={(day, p) => {
                const pd = p["days"] as number[] | null;
                if (pd && !pd.includes(day))
                  return <span className="text-xs text-muted-foreground">{tr("w27.0112")}</span>;
                const here = cells.get(`${day}|${p["id"]}`) ?? NONE;
                return (
                  <div className="space-y-1">
                    {here.map((s) => (
                      <div key={s["id"]} className="group relative">
                        <SlotCard
                          s={s}
                          show={
                            filter.startsWith("t:")
                              ? ["section"]
                              : filter.startsWith("s:")
                                ? ["teacher"]
                                : ["teacher", "section"]
                          }
                          problem={problemBySlot.get(s["id"])}
                        />
                        {isDraft && can("edit") && (
                          <span className="absolute end-1 top-1 flex gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                            <button
                              aria-label={s["pinned"] ? tr("w27.0113") : tr("w27.0114")}
                              title={s["pinned"] ? tr("w27.0115") : tr("w27.0114")}
                              className="rounded bg-background px-1 text-[10px]"
                              onClick={async () => {
                                const { error } = await db
                                  .from("timetable_slots")
                                  .update({ pinned: !s["pinned"] })
                                  .eq("id", s["id"]);
                                if (error) toast.error(arabicError(error));
                                else refresh();
                              }}
                            >
                              {s["pinned"] ? (
                                <PinOff className="size-3" />
                              ) : (
                                <Pin className="size-3" />
                              )}
                            </button>
                            <button
                              className="rounded bg-background px-1 text-[10px] text-destructive"
                              onClick={async () => {
                                const { error } = await db
                                  .from("timetable_slots")
                                  .delete()
                                  .eq("id", s["id"]);
                                if (error) toast.error(arabicError(error));
                                else refresh();
                              }}
                            >
                              {tr("w27.0116")}
                            </button>
                          </span>
                        )}
                      </div>
                    ))}
                    {isDraft && can("edit") && (
                      <button
                        aria-label={tr("w27.0117", {
                          p0: String(dayNamesL()[day]),
                          p1: String(p["name"]),
                        })}
                        className="w-full rounded-md border border-dashed py-1 text-xs text-muted-foreground hover:bg-muted"
                        onClick={() => setAdding({ day, period: p })}
                      >
                        +
                      </button>
                    )}
                  </div>
                );
              }}
            />
          )}
          <AddSlot
            ctx={ctx}
            tt={tt}
            rooms={d.rooms}
            target={adding}
            filter={filter}
            onClose={() => setAdding(null)}
            onDone={refresh}
          />
          {isDraft && can("generate") && (
            <GeneratePanel
              tt={tt}
              open={gen}
              onClose={() => setGen(false)}
              onApplied={() => {
                refresh();
                setProblems(null);
              }}
            />
          )}
        </>
      )}
    </>
  );
}

function AddSlot({
  ctx,
  tt,
  rooms,
  target,
  filter,
  onClose,
  onDone,
}: {
  ctx: Ctx;
  tt: Row;
  rooms: Row[];
  target: { day: number; period: Row } | null;
  filter: string;
  onClose: () => void;
  onDone: () => void;
}) {
  useT();
  const asg = useQuery({
    queryKey: ["approved-asg", ctx.schoolId, tt["year_id"]],
    queryFn: async () => {
      const { data, error } = await db
        .from("teacher_assignments")
        .select(
          "teacher_id, course_id, start_date, end_date, teachers(full_name), courses(year_id, section_id, subjects(name), sections(name, grades(name)))",
        )
        .eq("school_id", ctx.schoolId)
        .eq("status", "approved");
      if (error) throw error;
      return (data as Row[]).filter((a) => a["courses"]?.year_id === tt["year_id"]);
    },
  });
  const [pick, setPick] = useState("");
  const [room, setRoom] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setPick("");
    setErr(null);
  }, [target]);
  const opts = (asg.data ?? []).filter(
    (a) =>
      !filter ||
      (filter.startsWith("s:")
        ? a["courses"]?.section_id === filter.slice(2)
        : a["teacher_id"] === filter.slice(2)),
  );
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {tr("w27.0118")} {target && dayNamesL()[target.day]} — {target?.period["name"]}
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const a = opts.find((x) => `${x["course_id"]}|${x["teacher_id"]}` === pick);
            if (!a || !target) return void setErr(tr("w27.0119"));
            const { error } = await db.from("timetable_slots").insert({
              timetable_id: tt["id"],
              school_id: ctx.schoolId,
              day: target.day,
              period_id: target.period["id"],
              course_id: a["course_id"],
              section_id: a["courses"].section_id,
              teacher_id: a["teacher_id"],
              room_id: room || null,
            });
            if (error) return void setErr(arabicError(error));
            toast.success(tr("w27.0120"));
            onDone();
            onClose();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="as">{tr("w27.0121")}</Label>
            <select id="as" className={sel} value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">{tr("w27.0122")}</option>
              {opts.map((a) => (
                <option
                  key={a["course_id"] + a["teacher_id"]}
                  value={`${a["course_id"]}|${a["teacher_id"]}`}
                >
                  {a["courses"]?.subjects?.name} — {a["courses"]?.sections?.grades?.name}/
                  {a["courses"]?.sections?.name} — {a["teachers"]?.full_name}
                </option>
              ))}
            </select>
            {!asg.isLoading && !opts.length && (
              <p className="text-xs text-muted-foreground">{tr("w27.0123")}</p>
            )}
          </div>
          {rooms.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor="rm">{tr("w27.0124")}</Label>
              <select
                id="rm"
                className={sel}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
              >
                <option value="">—</option>
                {rooms.map((r) => (
                  <option key={r["id"]} value={r["id"]}>
                    {r["name"]}
                  </option>
                ))}
              </select>
            </div>
          )}
          {err && (
            <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
              {err}
            </p>
          )}
          <Button>{tr("w27.0125")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ============ Viewer: every other role, one published source ============ */
function Viewer({ ctx, embedded }: { ctx: Ctx; embedded?: boolean }) {
  useT();
  const S = ctx.schoolId;
  const { user } = useSession();
  const [date, setDate] = useState(todayISO());
  const setup = useDaySetup(S);
  const cur = useCurrentTimetable(S, date);
  // granted «school_schedule.view» (e.g. administrative assistant): the whole published school timetable, read-only
  const sp = useSchoolPerms(S);
  const whole = ctx.role !== "student" && ctx.role !== "guardian" && !!sp?.["school_schedule.view"];
  const slots = useSlots(cur.data);
  const week = weekDates(date);
  const subs = useQuery({
    queryKey: ["subs-week", S, week[0]],
    queryFn: async () => {
      const { data, error } = await db
        .from("substitutions")
        .select(
          "id, slot_id, date, status, substitute_teacher_id, teachers:substitute_teacher_id(full_name)",
        )
        .eq("school_id", S)
        .eq("status", "active")
        .gte("date", week[0])
        .lte("date", week[6]);
      if (error) throw error;
      return data as Row[];
    },
  });
  const mine = useQuery({
    queryKey: ["my-teacher-ids", S, user.id],
    queryFn: async () => {
      const { data } = await db
        .from("teachers")
        .select("id")
        .eq("school_id", S)
        .eq("user_id", user.id);
      return ((data ?? []) as Row[]).map((r) => r["id"] as string);
    },
  });
  const scope = useQuery({
    queryKey: ["schedule-scope", S, ctx.role, ctx.departmentId, user.id],
    enabled: ctx.role === "supervisor" || ctx.role === "vice_principal",
    queryFn: async () => {
      // the vice's scope (departments + teachers) is set by the principal; the database already filters slots to it (vice_teacher_ids)
      if (ctx.role === "vice_principal") {
        const { data } = await db
          .from("vice_scopes" as never)
          .select("id")
          .eq("school_id", S)
          .eq("vice_user_id", user.id);
        return ((data ?? []) as Row[]).map((r) => r["id"] as string);
      }
      const { data } = await db
        .from("supervisor_teachers")
        .select("teacher_id")
        .eq("supervisor_user_id", user.id);
      return ((data ?? []) as Row[]).map((r) => r["teacher_id"] as string);
    },
  });
  const [filter, setFilter] = useState("");
  // guardians: label each section with the child's name and open on the first child (one child at a time)
  const kids = useQuery({
    queryKey: ["schedule-kids", S, user.id],
    enabled: ctx.role === "guardian",
    queryFn: async () => {
      const { data } = await db
        .from("student_guardians")
        .select("students(full_name, enrollments(section_id, status)), guardians!inner(user_id)")
        .eq("school_id", S)
        .eq("guardians.user_id", user.id);
      const m = new Map<string, string[]>();
      for (const r of (data ?? []) as Row[]) {
        const st = r["students"] as Row | null;
        for (const e of (st?.["enrollments"] ?? []) as Row[])
          if (e["status"] === "active")
            m.set(e["section_id"] as string, [
              ...(m.get(e["section_id"] as string) ?? []),
              st!["full_name"] as string,
            ]);
      }
      return m;
    },
  });
  useEffect(() => {
    if (ctx.role === "guardian" && !filter && kids.data?.size)
      setFilter("s:" + [...kids.data.keys()][0]);
  }, [ctx.role, kids.data, filter]);

  if (setup.isLoading || cur.isLoading) return <LoadingState />;
  if (setup.error || cur.error)
    return <ErrorState message={arabicError(setup.error ?? cur.error)} />;
  const d = setup.data!;
  let base = slots.data ?? [];
  if (ctx.role === "teacher" && !whole)
    base = base.filter((s) => mine.data?.includes(s["teacher_id"]));
  // dept heads: the database already returns only their department's courses (is_dept_course), even when a teacher also teaches elsewhere
  if (ctx.role === "supervisor") base = base.filter((s) => scope.data?.includes(s["teacher_id"]));
  const subBySlot = new Map((subs.data ?? []).map((x) => [`${x["slot_id"]}|${x["date"]}`, x]));
  const myCover =
    ctx.role === "teacher"
      ? (subs.data ?? []).filter((x) => mine.data?.includes(x["substitute_teacher_id"]))
      : [];
  const allSlots = new Map((slots.data ?? []).map((s) => [s["id"], s]));
  const shown = applyFilter(base, filter);
  const cells = byCell(shown);
  const title = whole ? tr("w27.0028") : scheduleLabel(ctx.role);
  const sub_ =
    {
      teacher: tr("w27.0126"),
      student: tr("w27.0127"),
      guardian: tr("w27.0128"),
      dept_head: tr("w27.0129"),
      supervisor: tr("w27.0130"),
      vice_principal: tr("w27.0131"),
    }[whole ? "" : (ctx.role as string)] ?? tr("w27.0132");
  const needsFilter =
    whole ||
    ["guardian", "dept_head", "supervisor", "student_affairs", "vice_principal"].includes(ctx.role);

  return (
    <>
      {!embedded && <PageHeader title={title} desc={tr("w27.0133", { p0: String(sub_) })} />}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="dt">{tr("w27.0134")}</Label>
          <Input
            id="dt"
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
        {needsFilter && base.length > 0 && (
          <div className="space-y-1">
            <Label>{ctx.role === "guardian" ? tr("w27.0135") : tr("w27.0136")}</Label>
            <Filter
              slots={base}
              value={filter}
              onChange={setFilter}
              sectionsOnly={ctx.role === "guardian"}
              names={kids.data}
            />
          </div>
        )}
        {cur.data && shown.length > 0 && (
          <ScheduleExport
            rows={shown}
            school={ctx.schoolName}
            title={tr("w27.0137", { p0: String(title), p1: String(week[0]) })}
            week={week}
            subBySlot={subBySlot}
            filters={[sub_]}
          />
        )}
        {cur.data && shown.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="size-4" />
            {tr("w27.0138")}
          </Button>
        )}
      </div>
      {ctx.role === "vice_principal" && scope.data?.length === 0 ? (
        <EmptyState title={tr("w27.0139")} hint={tr("w27.0140")} />
      ) : ctx.role === "supervisor" && scope.data?.length === 0 ? (
        <EmptyState title={tr("w27.0141")} hint={tr("w27.0142")} />
      ) : ctx.role === "dept_head" && !ctx.departmentId ? (
        <EmptyState title={tr("w27.0143")} hint={tr("w27.0144")} />
      ) : !cur.data ? (
        <EmptyState title={tr("w27.0145")} />
      ) : slots.isLoading ? (
        <LoadingState />
      ) : !base.length ? (
        <EmptyState title={tr("w27.0146")} />
      ) : (
        <WeekGrid
          days={d.studyDays}
          periods={d.periods}
          initialDay={new Date(date + "T00:00:00").getDay()}
          cell={(day, p) => (
            <div className="space-y-1">
              {(cells.get(`${day}|${p["id"]}`) ?? NONE).map((s) => (
                <SlotCard
                  key={s["id"]}
                  s={s}
                  show={
                    ctx.role === "teacher" && !whole
                      ? ["section"]
                      : ctx.role === "student" || ctx.role === "guardian"
                        ? ["teacher"]
                        : ["teacher", "section"]
                  }
                  sub={subBySlot.get(`${s["id"]}|${week[day]}`)}
                />
              ))}
            </div>
          )}
        />
      )}
      {myCover.length > 0 && (
        <section className="mt-6 rounded-2xl border bg-card p-4">
          <h2 className="mb-2 font-bold">{tr("w27.0147")}</h2>
          <ul className="space-y-1 text-sm">
            {myCover.map((x) => {
              const s = allSlots.get(x["slot_id"]);
              const l = s ? slotLabelL(s) : null;
              return (
                <li key={x["id"]}>
                  {x["date"]} — {s?.["periods"]?.name} — {l?.subject} — {l?.section}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">{tr("w27.0148")}</p>
        </section>
      )}
    </>
  );
}
