import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { useSchoolPerms } from "@/lib/school-perms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { arabicError, useSchool } from "@/lib/session";
import { LATE_LABEL, TYPE_LABEL, fromLocalInput, schoolTime, toLocalInput } from "@/lib/homework";
import { ExamCreate } from "@/components/homework/exam-create";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/homework/new")({
  head: () => ({
    meta: [
      { title: "إعداد واجب أو اختبار — ركاز" },
      {
        name: "description",
        content: "إعداد المقرر والمستهدفين والتسليم والدرجة.",
      },
      { property: "og:title", content: "إعداد واجب أو اختبار — ركاز" },
      {
        property: "og:description",
        content: "إنشاء الواجب والاختبار وحفظ المسودة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { edit?: string; kind?: "homework" | "test" } => ({
    ...(s["edit"] ? { edit: String(s["edit"]) } : {}),
    ...(s["kind"] === "test" ? { kind: "test" } : {}),
  }),
  component: Entry,
});

function Entry() {
  const { edit, kind } = Route.useSearch();
  const existing = useQuery({
    queryKey: ["creation-kind", edit],
    enabled: !!edit,
    queryFn: async () => {
      const r = await db.from("homework").select("kind").eq("id", edit).single();
      if (r.error) throw r.error;
      return r.data as Row;
    },
  });
  if (edit && existing.isLoading) return <LoadingState />;
  if (existing.error)
    return <ErrorState message={arabicError(existing.error)} onRetry={() => existing.refetch()} />;
  return kind === "test" || existing.data?.["kind"] === "test" ? (
    <ExamCreate edit={edit} />
  ) : (
    <Page />
  );
}

type Crit = { label: string; max: string };

function Page() {
  const t = useT();
  const ctx = useSchool();
  const { edit, kind } = Route.useSearch();
  const nav = useNavigate();
  const schoolId = ctx?.schoolId ?? "";
  const permissions = useSchoolPerms(schoolId);
  const courses = useQuery({
    queryKey: ["my-teaching-courses", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await db
        .from("courses")
        .select("id, section_id, year_id, subjects(name), sections(name)")
        .eq("school_id", schoolId);
      if (error) throw error;
      const rows = data as Row[];
      const mine = await Promise.all(
        rows.map(async (c) => {
          const r = await db.rpc("is_course_teacher", { _course: c["id"] });
          if (r.error) throw r.error;
          return r.data ? c : null;
        }),
      );
      return mine.filter(Boolean) as Row[];
    },
  });
  const existing = useQuery({
    queryKey: ["hw", edit],
    enabled: !!edit,
    queryFn: async () => {
      const r = await db.from("homework").select("*").eq("id", edit).single();
      if (r.error) throw r.error;
      return r.data as Row;
    },
  });
  const [f, setF] = useState({
    course_id: "",
    title: "",
    instructions: "",
    grading_notes: "",
    types: ["text"] as string[],
    available_from: "",
    due_at: "",
    late_policy: "none",
    late_until: "",
    graded: true,
    max_score: "10",
    allow_resubmit: false,
    max_attempts: "2",
    audience: "all",
    students: [] as string[],
    remind_hours: "",
    file_max_mb: "",
    kind: kind ?? "homework",
  });
  const [crit, setCrit] = useState<Crit[]>([]);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const h = existing.data;
    if (!h) return;
    setF({
      course_id: h["course_id"],
      title: h["title"],
      instructions: h["instructions"],
      grading_notes: h["grading_notes"] ?? "",
      types: h["submission_types"],
      available_from: toLocalInput(h["available_from"]),
      due_at: toLocalInput(h["due_at"]),
      late_policy: h["late_policy"],
      late_until: toLocalInput(h["late_until"]),
      graded: h["max_score"] != null,
      max_score: h["max_score"]?.toString() ?? "10",
      allow_resubmit: h["allow_resubmit"],
      max_attempts: String(h["max_attempts"]),
      audience: h["audience"],
      students: h["selected_students"] ?? [],
      remind_hours: h["remind_hours"]?.toString() ?? "",
      file_max_mb: h["file_max_bytes"] ? String(h["file_max_bytes"] / 1048576) : "",
      kind: h["kind"] ?? "homework",
    });
    setCrit(
      (h["criteria"] ?? []).map((c: Row) => ({
        label: c["label"],
        max: String(c["max"]),
      })),
    );
  }, [existing.data]);
  const course = courses.data?.find((c) => c["id"] === f.course_id);
  const roster = useQuery({
    queryKey: ["hw-roster", schoolId, f.course_id, course?.["section_id"], course?.["year_id"]],
    enabled: !!course,
    queryFn: async () => {
      if (!course) return [];
      const { data, error } = await db
        .from("enrollments")
        .select("student_id, students(full_name)")
        .eq("section_id", course["section_id"])
        .eq("year_id", course["year_id"])
        .eq("status", "active");
      if (error) throw error;
      return data as Row[];
    },
  });
  if (!ctx?.schoolId) return <EmptyState title={t("ws26.homework_new.229")} />;
  if (permissions?.["bt_homework.create"] === false || permissions?.["bt_homework.view"] === false)
    return <ForbiddenState />;
  if (courses.isLoading || (edit && existing.isLoading)) return <LoadingState />;
  if (courses.error || existing.error)
    return <ErrorState message={arabicError(courses.error ?? existing.error)} />;
  if (!courses.data?.length)
    return <EmptyState title={t("ws26.homework_new.230")} hint={t("ws26.homework_new.231")} />;
  const set = (k: keyof typeof f, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const payload = () => ({
    course_id: f.course_id,
    title: f.title,
    instructions: f.instructions,
    grading_notes: f.grading_notes,
    submission_types: f.types,
    available_from: fromLocalInput(f.available_from),
    due_at: fromLocalInput(f.due_at),
    late_policy: f.late_policy,
    late_until: fromLocalInput(f.late_until),
    max_score: f.graded ? f.max_score : null,
    criteria: f.graded
      ? crit.filter((c) => c.label).map((c) => ({ label: c.label, max: Number(c.max) }))
      : [],
    allow_resubmit: f.allow_resubmit,
    max_attempts: Number(f.max_attempts),
    audience: f.audience,
    students: f.students,
    remind_hours: f.remind_hours || null,
    file_max_bytes: f.file_max_mb ? Math.round(Number(f.file_max_mb) * 1048576) : null,
  });
  async function save(publish: boolean) {
    setBusy(true);
    try {
      const { data: id, error } = await db.rpc("save_homework", {
        _id: edit ?? null,
        _d: payload(),
      });
      if (error) throw error;
      const k = await db.rpc("set_homework_kind", { _id: id, _kind: f.kind });
      if (k.error) throw k.error;
      if (publish) {
        const p = await db.rpc("publish_homework", { _id: id });
        if (p.error) {
          toast.error(t("ws26.homework_new.232", { p0: arabicError(p.error) }));
          nav({ to: "/app/homework/$id", params: { id } });
          return;
        }
        toast.success(
          p.data === "scheduled" ? t("ws26.homework_new.233") : t("ws26.homework_new.234"),
        );
      } else toast.success(t("ws26.homework_new.235"));
      nav({ to: "/app/homework/$id", params: { id } });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  const critSum = crit.reduce((s, c) => s + (Number(c.max) || 0), 0);
  const field = "h-10 rounded-lg border bg-background px-3 text-sm";
  const box = "rounded-2xl border bg-card p-5 shadow-xs";
  const sec = (n: number, t: string, hint: string) => (
    <div className="mb-4 flex items-start gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
        {n}
      </span>
      <div className="min-w-0">
        <h2 className="font-semibold">{t}</h2>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
  const toggle = (on: boolean, label: string, onChange: (v: boolean) => void, hint?: string) => (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors ${on ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}
    >
      <input
        type="checkbox"
        className="mt-1 size-4 accent-primary"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
  return (
    <>
      <Link
        to={f.kind === "test" ? "/app/tests" : "/app/homework"}
        className="text-sm text-primary"
      >
        → {f.kind === "test" ? t("ws26.homework_id.225") : t("ws26.homework_id.226")}
      </Link>
      <PageHeader
        title={
          edit
            ? f.kind === "test"
              ? t("ws26.homework_new.236")
              : t("ws26.homework_new.237")
            : f.kind === "test"
              ? t("ws26.homework_new.238")
              : t("ws26.homework_new.239")
        }
        desc={t("ws26.homework_new.240")}
      />
      {preview ? (
        <div className="space-y-3 rounded-2xl border bg-card p-6">
          <p className="text-xs text-muted-foreground">{t("ws26.homework_new.241")}</p>
          <h2 className="text-xl font-bold">{f.title || t("ws26.homework_new.242")}</h2>
          <p className="text-sm text-muted-foreground">
            {course?.["subjects"]?.["name"]} — {course?.["sections"]?.["name"]}
          </p>
          <p className="whitespace-pre-wrap">{f.instructions}</p>
          <p className="text-sm">
            {t("ws26.homework_new.243")}{" "}
            {schoolTime(fromLocalInput(f.available_from) ?? new Date().toISOString())}{" "}
            {t("ws26.homework_new.244")} {schoolTime(fromLocalInput(f.due_at))}
          </p>
          <p className="text-sm">
            {t("ws26.homework_new.245")}{" "}
            {f.types.map((t) => TYPE_LABEL[t]).join(t("ws26.classrooms_section_id.62"))} ·{" "}
            {LATE_LABEL[f.late_policy]}
          </p>
          <p className="text-sm">
            {f.graded
              ? t("ws26.homework_new.246", { p0: f.max_score })
              : t("ws26.homework_new.247")}{" "}
            {t("ws26.homework_new.248")} {f.allow_resubmit ? f.max_attempts : 1}
          </p>
          {crit.length > 0 && (
            <ul className="text-sm">
              {crit.map((c, i) => (
                <li key={i}>
                  • {c.label}: {c.max}
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline" onClick={() => setPreview(false)}>
            {t("ws26.homework_new.249")}
          </Button>
        </div>
      ) : (
        <div className="space-y-4 pb-24">
          <section className={box}>
            {sec(1, t("ws26.homework_new.250"), t("ws26.homework_new.251"))}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="hw-course">{t("ws26.homework_new.252")}</Label>
                <select
                  id="hw-course"
                  className={`${field} w-full`}
                  value={f.course_id}
                  disabled={!!edit}
                  onChange={(e) => {
                    set("course_id", e.target.value);
                    set("students", []);
                  }}
                >
                  <option value="">{t("ws26.homework_new.253")}</option>
                  {courses.data.map((c) => (
                    <option key={c["id"]} value={c["id"]}>
                      {c["subjects"]?.["name"]} — {c["sections"]?.["name"]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hw-kind">{t("ws26.homework_new.254")}</Label>
                <select
                  id="hw-kind"
                  className={`${field} w-full`}
                  value={f.kind}
                  onChange={(e) => set("kind", e.target.value)}
                >
                  <option value="homework">{t("ws26.homework_new.255")}</option>
                  <option value="test">{t("ws26.homework_new.256")}</option>
                </select>
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="hw-title">{t("ws26.homework_new.257")}</Label>
                <Input
                  id="hw-title"
                  className="h-10"
                  placeholder={t("ws26.homework_new.258")}
                  value={f.title}
                  maxLength={200}
                  onChange={(e) => set("title", e.target.value)}
                />
                <p className="text-end text-xs text-muted-foreground">{f.title.length}/200</p>
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="hw-instr">{t("ws26.homework_id.100")}</Label>
                <Textarea
                  id="hw-instr"
                  rows={5}
                  placeholder={t("ws26.homework_new.259")}
                  value={f.instructions}
                  onChange={(e) => set("instructions", e.target.value)}
                />
              </div>
            </div>
          </section>
          <section className={box}>
            {sec(2, t("ws26.homework_new.260"), t("ws26.homework_new.261"))}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>{t("ws26.homework_new.262")}</Label>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(TYPE_LABEL).map(([k, v]) => {
                    const on = f.types.includes(k);
                    return (
                      <label
                        key={k}
                        className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50"}`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          onChange={(e) =>
                            set(
                              "types",
                              e.target.checked ? [...f.types, k] : f.types.filter((x) => x !== k),
                            )
                          }
                        />
                        {v}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="hw-aud">{t("ws26.homework_new.263")}</Label>
                  <select
                    id="hw-aud"
                    aria-label={t("ws26.homework_new.263")}
                    className={`${field} w-full`}
                    value={f.audience}
                    onChange={(e) => set("audience", e.target.value)}
                  >
                    <option value="all">{t("ws26.homework_new.264")}</option>
                    <option value="selected">{t("ws26.homework_new.265")}</option>
                  </select>
                </div>
                {f.types.includes("file") && (
                  <div className="space-y-1.5">
                    <Label htmlFor="hw-mb">{t("ws26.homework_new.266")}</Label>
                    <Input
                      id="hw-mb"
                      className="h-10"
                      type="number"
                      min={1}
                      value={f.file_max_mb}
                      onChange={(e) => set("file_max_mb", e.target.value)}
                    />
                  </div>
                )}
              </div>
              {f.audience === "selected" && (
                <div className="rounded-xl border bg-muted/20 p-3">
                  {course && roster.data?.length ? (
                    <p className="mb-2 text-xs text-muted-foreground">
                      {t("ws26.homework_new.267")} {f.students.length} {t("ws26.homework_id.189")}{" "}
                      {roster.data.length}
                    </p>
                  ) : null}
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {course &&
                      !roster.isLoading &&
                      !roster.error &&
                      roster.data?.map((r) => (
                        <label
                          key={r["student_id"]}
                          className="flex items-center gap-2 rounded-lg bg-card px-3 py-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            className="accent-primary"
                            checked={f.students.includes(r["student_id"])}
                            onChange={(e) =>
                              set(
                                "students",
                                e.target.checked
                                  ? [...f.students, r["student_id"]]
                                  : f.students.filter((x) => x !== r["student_id"]),
                              )
                            }
                          />
                          <span className="truncate">{r["students"]?.["full_name"]}</span>
                        </label>
                      ))}
                  </div>
                  {!course ? (
                    <EmptyState title={t("ws26.homework_new.253")} />
                  ) : roster.isLoading ? (
                    <LoadingState />
                  ) : roster.error ? (
                    <ErrorState
                      message={arabicError(roster.error)}
                      onRetry={() => roster.refetch()}
                    />
                  ) : !roster.data?.length ? (
                    <EmptyState title={t("ws26.homework_new.268")} />
                  ) : null}
                </div>
              )}
            </div>
          </section>
          <section className={box}>
            {sec(3, t("ws26.homework_new.269"), t("ws26.homework_new.270"))}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="hw-avail">{t("ws26.homework_new.271")}</Label>
                <Input
                  id="hw-avail"
                  className="h-10"
                  type="datetime-local"
                  value={f.available_from}
                  onChange={(e) => set("available_from", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">{t("ws26.homework_new.272")}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hw-due">{t("ws26.homework_id.101")}</Label>
                <Input
                  id="hw-due"
                  className="h-10"
                  type="datetime-local"
                  value={f.due_at}
                  onChange={(e) => set("due_at", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hw-late">{t("ws26.homework_id.218")}</Label>
                <select
                  id="hw-late"
                  className={`${field} w-full`}
                  value={f.late_policy}
                  onChange={(e) => set("late_policy", e.target.value)}
                >
                  {Object.entries(LATE_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              {f.late_policy === "until" && (
                <div className="space-y-1.5">
                  <Label htmlFor="hw-until">{t("ws26.homework_new.273")}</Label>
                  <Input
                    id="hw-until"
                    className="h-10"
                    type="datetime-local"
                    value={f.late_until}
                    onChange={(e) => set("late_until", e.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="hw-rem">{t("ws26.homework_new.274")}</Label>
                <Input
                  id="hw-rem"
                  className="h-10"
                  type="number"
                  min={1}
                  max={168}
                  placeholder={t("ws26.homework_new.275")}
                  value={f.remind_hours}
                  onChange={(e) => set("remind_hours", e.target.value)}
                />
              </div>
            </div>
          </section>
          <section className={box}>
            {sec(4, t("ws26.homework_id.222"), t("ws26.homework_new.276"))}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                {toggle(
                  f.graded,
                  t("ws26.homework_new.277"),
                  (v) => set("graded", v),
                  t("ws26.homework_new.278"),
                )}
                {f.graded && (
                  <Input
                    className="h-10"
                    type="number"
                    min={1}
                    max={1000}
                    value={f.max_score}
                    onChange={(e) => set("max_score", e.target.value)}
                    aria-label={t("ws26.homework_new.279")}
                  />
                )}
              </div>
              <div className="space-y-2">
                {toggle(
                  f.allow_resubmit,
                  t("ws26.homework_new.280"),
                  (v) => set("allow_resubmit", v),
                  t("ws26.homework_new.281"),
                )}
                {f.allow_resubmit && (
                  <Input
                    className="h-10"
                    type="number"
                    min={2}
                    max={10}
                    value={f.max_attempts}
                    onChange={(e) => set("max_attempts", e.target.value)}
                    aria-label={t("ws26.homework_new.282")}
                  />
                )}
              </div>
              {f.graded && (
                <div className="space-y-2 md:col-span-2">
                  <Label>{t("ws26.homework_new.283")}</Label>
                  {crit.map((c, i) => (
                    <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-2">
                      <Input
                        aria-label={t("ws26.homework_new.284", { p0: i + 1 })}
                        placeholder={t("ws26.homework_new.285")}
                        value={c.label}
                        onChange={(e) =>
                          setCrit(
                            crit.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                          )
                        }
                      />
                      <Input
                        aria-label={t("ws26.homework_new.286", { p0: i + 1 })}
                        type="number"
                        min={0}
                        value={c.max}
                        onChange={(e) =>
                          setCrit(crit.map((x, j) => (j === i ? { ...x, max: e.target.value } : x)))
                        }
                      />
                      <Button
                        variant="ghost"
                        onClick={() => setCrit(crit.filter((_, j) => j !== i))}
                      >
                        {t("ws26.homework_new.287")}
                      </Button>
                    </div>
                  ))}
                  <div className="flex items-center gap-3 text-sm">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCrit([...crit, { label: "", max: "" }])}
                    >
                      {t("ws26.homework_new.288")}
                    </Button>
                    {crit.length > 0 && (
                      <span
                        className={
                          critSum === Number(f.max_score) ? "text-primary" : "text-destructive"
                        }
                      >
                        {t("ws26.results.13")} {critSum} / {f.max_score}
                      </span>
                    )}
                  </div>
                </div>
              )}
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="hw-gn">{t("ws26.homework_new.289")}</Label>
                <Textarea
                  id="hw-gn"
                  rows={2}
                  placeholder={t("ws26.homework_new.290")}
                  value={f.grading_notes}
                  onChange={(e) => set("grading_notes", e.target.value)}
                />
              </div>
            </div>
          </section>
        </div>
      )}
      <div className="sticky bottom-0 z-10 -mx-4 mt-4 border-t bg-background/95 py-3 ps-4 pe-32 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setPreview(!preview)}>
            {preview ? t("ws26.homework_new.291") : t("ws26.homework_new.292")}
          </Button>
          <Button variant="secondary" disabled={busy || !f.course_id} onClick={() => save(false)}>
            {t("ws26.homework_id.196")}
          </Button>
          {f.kind !== "test" && (
            <Button disabled={busy || !f.course_id} onClick={() => save(true)}>
              {(fromLocalInput(f.available_from) ?? "") > new Date().toISOString()
                ? t("ws26.homework_new.293")
                : t("ws26.homework_new.294")}
            </Button>
          )}
          <p className="text-xs text-muted-foreground sm:ms-auto">
            {!f.course_id ? t("ws26.homework_new.295") : t("ws26.homework_new.296")}
          </p>
        </div>
      </div>
    </>
  );
}
