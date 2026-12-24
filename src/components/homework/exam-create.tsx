import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Eye, Save } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { arabicError, useSchool } from "@/lib/session";
import { useSchoolPerms } from "@/lib/school-perms";
import { fromLocalInput, toLocalInput } from "@/lib/homework";
import {
  EXAM_DELIVERY,
  blankQuestion,
  rotateForm,
  validateQuestions,
  type ExamDelivery,
  type ExamQuestion,
} from "./exam-model";
import { QuestionFields } from "./question-fields";
import { formatAcademicYear } from "@/lib/academic-year";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/ws26";

const steps = lz(() => [
  tr("ws26.homework_exam_create.1081"),
  tr("ws26.homework_exam_create.1082"),
  tr("ws26.homework_exam_create.1083"),
  tr("ws26.homework_exam_create.1084"),
  tr("ws26.homework_exam_create.1085"),
]);
type PaperData = {
  questions: ExamQuestion[];
  delivery: ExamDelivery;
  duration_minutes: number | null;
  forms: { id: string }[];
};
async function rpc<T>(fn: string, args: Row): Promise<T> {
  const r = await db.rpc(fn, args);
  if (r.error) throw r.error;
  return r.data as T;
}

export function ExamCreate({ edit }: { edit?: string | undefined }) {
  const t = useT();
  const ctx = useSchool();
  const school = ctx?.schoolId ?? "";
  const perms = useSchoolPerms(school);
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const [grade, setGrade] = useState("");
  const [previewForm, setPreviewForm] = useState(0);
  const [f, setF] = useState({
    course: "",
    title: "",
    instructions: "",
    delivery: "online" as ExamDelivery,
    from: "",
    due: "",
    duration: "45",
    count: "1",
    audience: "all",
    students: [] as string[],
  });
  const [questions, setQuestions] = useState<ExamQuestion[]>([blankQuestion()]);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const courses = useQuery({
    queryKey: ["exam-author-courses", school],
    enabled: !!school,
    queryFn: async () => {
      const r = await db
        .from("courses")
        .select(
          "id, section_id, year_id, term_id, subjects(name), academic_years(name), terms(name), sections(name, grade_id, grades(name, stage_id, stages(name)))",
        )
        .eq("school_id", school);
      if (r.error) throw r.error;
      const result = await Promise.all(
        ((r.data ?? []) as Row[]).map(async (c) => {
          const allowed = await db.rpc("is_course_teacher", {
            _course: c["id"],
          });
          if (allowed.error) throw allowed.error;
          return allowed.data ? c : null;
        }),
      );
      return result.filter((c): c is Row => c !== null);
    },
  });
  const existing = useQuery({
    queryKey: ["exam-create-existing", edit],
    enabled: !!edit,
    queryFn: async () => {
      const [h, p] = await Promise.all([
        db.from("homework").select("*").eq("id", edit).single(),
        rpc<PaperData>("exam_get", { _hw: edit }),
      ]);
      if (h.error) throw h.error;
      return { h: h.data as Row, p };
    },
  });
  useEffect(() => {
    if (!existing.data) return;
    const { h, p } = existing.data;
    setF({
      course: h["course_id"],
      title: h["title"],
      instructions: h["instructions"],
      delivery: p.delivery,
      from: toLocalInput(h["available_from"]),
      due: toLocalInput(h["due_at"]),
      duration: p.duration_minutes?.toString() ?? "",
      count: String(p.forms.length || 1),
      audience: h["audience"],
      students: h["selected_students"] ?? [],
    });
    setQuestions(p.questions.length ? p.questions : [blankQuestion()]);
  }, [existing.data]);
  const course = courses.data?.find((c) => c["id"] === f.course);
  const roster = useQuery({
    queryKey: ["exam-create-roster", school, f.course, course?.["section_id"], course?.["year_id"]],
    enabled: !!course,
    queryFn: async () => {
      const r = await db
        .from("enrollments")
        .select("student_id, students(full_name, csmart_no)")
        .eq("section_id", course?.["section_id"])
        .eq("year_id", course?.["year_id"])
        .eq("status", "active");
      if (r.error) throw r.error;
      return (r.data ?? []) as Row[];
    },
  });
  if (!school) return <EmptyState title={t("ws26.homework_new.229")} />;
  if (perms?.["bt_homework.create"] === false || perms?.["bt_homework.view"] === false)
    return <ForbiddenState />;
  if (courses.isLoading || (edit && existing.isLoading)) return <LoadingState />;
  if (courses.error || existing.error)
    return <ErrorState message={arabicError(courses.error ?? existing.error)} />;
  if (existing.data && existing.data.h["status"] !== "draft")
    return <EmptyState title={t("ws26.homework_exam_create.1086")} />;
  const pool = courses.data ?? [];
  const stages = new Map(
    pool.map((c) => [
      String(c["sections"]?.["grades"]?.["stage_id"] ?? ""),
      String(c["sections"]?.["grades"]?.["stages"]?.["name"] ?? ""),
    ]),
  );
  const grades = new Map(
    pool
      .filter((c) => !stage || c["sections"]?.["grades"]?.["stage_id"] === stage)
      .map((c) => [
        String(c["sections"]?.["grade_id"] ?? ""),
        String(c["sections"]?.["grades"]?.["name"] ?? ""),
      ]),
  );
  const filtered = pool.filter(
    (c) =>
      (!stage || c["sections"]?.["grades"]?.["stage_id"] === stage) &&
      (!grade || c["sections"]?.["grade_id"] === grade),
  );
  const shown = (roster.data ?? []).filter((r) =>
    `${r["students"]?.["full_name"] ?? ""} ${r["students"]?.["csmart_no"] ?? ""}`.includes(
      search.trim(),
    ),
  );
  const total = questions.reduce((n, q) => n + q.points, 0);
  const targetCount = f.audience === "all" ? (roster.data?.length ?? 0) : f.students.length;
  const questionError = validateQuestions(questions, f.delivery);
  const error = !f.title.trim()
    ? t("ws26.homework_exam_create.1087")
    : !f.course
      ? t("ws26.homework_exam_create.1088")
      : !f.due
        ? t("ws26.homework_exam_create.1089")
        : f.from && f.due <= f.from
          ? t("ws26.homework_exam_create.1090")
          : f.audience === "selected" && !f.students.length
            ? t("ws26.homework_exam_create.1091")
            : questionError;
  async function save() {
    if (error) {
      toast.error(error);
      return;
    }
    setBusy(true);
    try {
      const id = await rpc<string>("exam_draft_save", {
        _id: edit ?? null,
        _d: {
          course_id: f.course,
          title: f.title,
          instructions: f.instructions,
          submission_types: f.delivery === "online" ? ["text"] : ["paper"],
          available_from: fromLocalInput(f.from),
          due_at: fromLocalInput(f.due),
          late_policy: "none",
          max_score: total,
          criteria: [],
          allow_resubmit: false,
          max_attempts: 1,
          audience: f.audience,
          students: f.students,
        },
        _questions: questions,
        _delivery: f.delivery,
        _duration: f.duration ? Number(f.duration) : null,
        _count: Number(f.count),
      });
      toast.success(t("ws26.homework_exam_create.1092"));
      await navigate({ to: "/app/homework/$id", params: { id } });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="min-w-0 space-y-5">
      <Link to="/app/tests" className="text-sm text-primary">
        {t("ws26.homework_exam_create.1093")}
      </Link>
      <PageHeader title={edit ? t("ws26.homework_new.236") : t("ws26.homework_new.238")} />
      <nav
        aria-label={t("ws26.homework_exam_create.1094")}
        className="grid grid-cols-2 gap-2 border-b pb-4 md:grid-cols-5"
      >
        {steps.map((label, i) => (
          <Button
            key={label}
            variant={step === i ? "default" : "ghost"}
            className="h-auto min-h-12 justify-start whitespace-normal text-start"
            onClick={() => setStep(i)}
          >
            <span className="shrink-0">
              {i < step ? <Check className="size-4" /> : `${i + 1}.`}
            </span>
            {label}
          </Button>
        ))}
      </nav>
      <div className="min-h-96 space-y-5">
        {step === 0 && (
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="exam-title">{t("ws26.homework_exam_create.1095")}</Label>
              <Input
                id="exam-title"
                value={f.title}
                maxLength={200}
                onChange={(e) => set({ title: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exam-delivery">{t("ws26.homework_exam_create.1096")}</Label>
              <select
                id="exam-delivery"
                className={selectCls("w-full")}
                value={f.delivery}
                onChange={(e) => set({ delivery: e.target.value as ExamDelivery })}
              >
                {Object.entries(EXAM_DELIVERY).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="exam-instructions">{t("ws26.homework_id.100")}</Label>
              <Textarea
                id="exam-instructions"
                rows={5}
                value={f.instructions}
                onChange={(e) => set({ instructions: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exam-from">{t("ws26.homework_exam_create.1097")}</Label>
              <Input
                id="exam-from"
                type="datetime-local"
                value={f.from}
                onChange={(e) => set({ from: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exam-due">{t("ws26.homework_exam_create.1098")}</Label>
              <Input
                id="exam-due"
                type="datetime-local"
                value={f.due}
                onChange={(e) => set({ due: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exam-duration">{t("ws26.homework_exam_create.1099")}</Label>
              <Input
                id="exam-duration"
                type="number"
                min={1}
                max={300}
                value={f.duration}
                onChange={(e) => set({ duration: e.target.value })}
              />
            </div>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label>{t("ws26.health_health_file.944")}</Label>
                <Input value={ctx?.schoolName ?? school} disabled />
              </div>
              <div>
                <Label htmlFor="exam-stage">{t("ws26.guidance_referral_wizard.617")}</Label>
                <select
                  id="exam-stage"
                  className={selectCls("w-full")}
                  value={stage}
                  onChange={(e) => {
                    setStage(e.target.value);
                    setGrade("");
                    setSearch("");
                    set({ course: "", students: [] });
                  }}
                >
                  <option value="">{t("ws26.homework_exam_create.1100")}</option>
                  {[...stages]
                    .filter(([id]) => id)
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <Label htmlFor="exam-grade">{t("ws26.guidance_referral_wizard.619")}</Label>
                <select
                  id="exam-grade"
                  className={selectCls("w-full")}
                  value={grade}
                  onChange={(e) => {
                    setGrade(e.target.value);
                    setSearch("");
                    set({ course: "", students: [] });
                  }}
                >
                  <option value="">{t("ws26.homework_exam_create.1101")}</option>
                  {[...grades]
                    .filter(([id]) => id)
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="exam-course">{t("ws26.homework_new.252")}</Label>
              <select
                id="exam-course"
                className={selectCls("w-full")}
                value={f.course}
                disabled={!!edit}
                onChange={(e) => {
                  setSearch("");
                  set({ course: e.target.value, students: [] });
                }}
              >
                <option value="">{t("ws26.homework_new.253")}</option>
                {filtered.map((c) => (
                  <option key={c["id"]} value={c["id"]}>
                    {c["subjects"]?.["name"]} — {c["sections"]?.["name"]}
                  </option>
                ))}
              </select>
              {course && (
                <p className="text-sm text-muted-foreground">
                  {formatAcademicYear(course["academic_years"]?.["name"])} ·{" "}
                  {course["terms"]?.["name"]}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  disabled={!course}
                  checked={f.audience === "all"}
                  onChange={() => set({ audience: "all", students: [] })}
                />
                {t("ws26.homework_new.264")}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  disabled={!course}
                  checked={f.audience === "selected"}
                  onChange={() => set({ audience: "selected" })}
                />
                {t("ws26.homework_new.265")}
              </label>
              <span className="ms-auto font-semibold text-primary">
                {t("ws26.homework_exam_create.1102")} {targetCount}
              </span>
            </div>
            <Input
              aria-label={t("ws26.homework_exam_create.1103")}
              disabled={!course || roster.isLoading || !!roster.error}
              placeholder={t("ws26.homework_exam_create.1104")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {!course ? (
              <EmptyState
                title={
                  filtered.length ? t("ws26.homework_new.253") : t("ws26.homework_exam_create.1105")
                }
              />
            ) : roster.isLoading ? (
              <LoadingState />
            ) : roster.error ? (
              <ErrorState message={arabicError(roster.error)} />
            ) : !roster.data?.length ? (
              <EmptyState title={t("ws26.homework_new.268")} />
            ) : !shown.length ? (
              <div className="space-y-3">
                <EmptyState title={t("ws26.homework_exam_create.1106")} />
                <Button variant="outline" onClick={() => setSearch("")}>
                  {t("ws26.homework_exam_create.1107")}
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-start">
                      <th className="p-3">
                        <input
                          aria-label={t("ws26.homework_exam_create.1108")}
                          type="checkbox"
                          disabled={f.audience === "all" || !shown.length}
                          checked={
                            !!shown.length &&
                            shown.every((r) => f.students.includes(r["student_id"]))
                          }
                          onChange={(e) =>
                            set({
                              students: e.target.checked
                                ? [
                                    ...new Set([
                                      ...f.students,
                                      ...shown.map((r) => r["student_id"]),
                                    ]),
                                  ]
                                : f.students.filter(
                                    (id) => !shown.some((r) => r["student_id"] === id),
                                  ),
                            })
                          }
                        />
                      </th>
                      {[
                        t("ws26.homework_exam_create.1109"),
                        t("ws26.guidance_referral_wizard.617"),
                        t("ws26.guidance_referral_wizard.619"),
                        t("ws26.guidance_referral_wizard.621"),
                        "C-Smart",
                      ].map((x) => (
                        <th key={x} className="p-3 text-start">
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r["student_id"]} className="border-b">
                        <td className="p-3">
                          <input
                            type="checkbox"
                            aria-label={t("ws26.homework_exam_create.1110", {
                              p0: r["students"]?.["full_name"],
                            })}
                            disabled={f.audience === "all"}
                            checked={f.audience === "all" || f.students.includes(r["student_id"])}
                            onChange={(e) =>
                              set({
                                students: e.target.checked
                                  ? [...f.students, r["student_id"]]
                                  : f.students.filter((id) => id !== r["student_id"]),
                              })
                            }
                          />
                        </td>
                        <td className="p-3">{r["students"]?.["full_name"]}</td>
                        <td className="p-3">
                          {course?.["sections"]?.["grades"]?.["stages"]?.["name"]}
                        </td>
                        <td className="p-3">{course?.["sections"]?.["grades"]?.["name"]}</td>
                        <td className="p-3">{course?.["sections"]?.["name"]}</td>
                        <td className="p-3">
                          {r["students"]?.["csmart_no"] ?? (
                            <span className="text-destructive">{t("ws26.homework_id.217")}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {step === 2 && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="font-semibold">
                {t("ws26.homework_exam_create.1111")} {questions.length} · {total}{" "}
                {t("ws26.homework_exam_create.1112")}
              </h2>
              <div>
                <Label htmlFor="exam-forms">{t("ws26.homework_exam_create.1113")}</Label>
                <select
                  id="exam-forms"
                  className={selectCls("w-full")}
                  value={f.count}
                  onChange={(e) => set({ count: e.target.value })}
                >
                  <option value="1">{t("ws26.homework_exam_create.1114")}</option>
                  <option value="2">{t("ws26.homework_exam_create.1115")}</option>
                  <option value="3">{t("ws26.homework_exam_create.1116")}</option>
                </select>
              </div>
            </div>
            <QuestionFields
              questions={questions}
              onChange={setQuestions}
              bubble={f.delivery === "bubble"}
            />
            {questionError && (
              <p role="status" className="text-sm text-destructive">
                {questionError}
              </p>
            )}
          </>
        )}
        {step === 3 && (
          <dl className="grid gap-6 sm:grid-cols-2">
            {[
              [t("ws26.homework_exam_create.1117"), EXAM_DELIVERY[f.delivery]],
              [t("ws26.homework_exam_create.1118"), total],
              [t("ws26.homework_exam_create.1119"), questions.length],
              [t("ws26.homework_exam_create.1113"), f.count],
              [t("ws26.homework_new.263"), targetCount],
              [t("ws26.results.1"), t("ws26.homework_exam_create.1120")],
              [
                t("ws26.homework_exam_create.1121"),
                f.delivery === "bubble"
                  ? t("ws26.homework_exam_create.1122")
                  : t("ws26.homework_exam_create.1123"),
              ],
            ].map(([label, value]) => (
              <div key={label} className="border-b pb-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-2 font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {step === 4 && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold">
                <Eye />
                {t("ws26.homework_exam_create.1124")}
              </h2>
              <select
                aria-label={t("ws26.homework_exam_create.1125")}
                className={selectCls("w-auto")}
                value={previewForm}
                onChange={(e) => setPreviewForm(Number(e.target.value))}
              >
                {Array.from({ length: Number(f.count) }, (_, i) => (
                  <option key={i} value={i}>
                    {
                      [
                        t("ws26.homework_exam_create.1114"),
                        t("ws26.homework_exam_create.1126"),
                        t("ws26.homework_exam_create.1127"),
                      ][i]
                    }
                  </option>
                ))}
              </select>
            </div>
            <h3 className="text-xl font-bold">{f.title || t("ws26.homework_exam_create.1128")}</h3>
            <p className="whitespace-pre-wrap">{f.instructions}</p>
            <ol className="space-y-5">
              {rotateForm(questions, previewForm).map((q, i) => (
                <li key={i} className="border-b pb-4">
                  <p className="font-semibold">
                    {i + 1}. {q.prompt}{" "}
                    <span className="text-sm text-muted-foreground">
                      ({q.points} {t("ws26.homework_exam_create.1129")}
                    </span>
                  </p>
                  {["single", "multiple", "truefalse"].includes(q.type) ? (
                    q.options.map((o, j) => (
                      <p key={j} className="mt-2 text-sm">
                        {String.fromCharCode(65 + j)}. {o}
                      </p>
                    ))
                  ) : (
                    <div className="mt-3 h-16 border-b border-dashed" />
                  )}
                </li>
              ))}
            </ol>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </section>
        )}
      </div>
      <footer className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>
          <ChevronRight className="ltr:rotate-180" />
          {t("ws26.guidance_referrals.404")}
        </Button>
        {step < 4 && (
          <Button disabled={step === 1 && !course} onClick={() => setStep(step + 1)}>
            {t("ws26.guidance_referrals.405")}
            <ChevronLeft className="ltr:rotate-180" />
          </Button>
        )}
        <Button
          className="ms-auto"
          variant="secondary"
          disabled={busy || !!error}
          onClick={() => void save()}
        >
          <Save />
          {busy ? t("ws26.homework_exam_create.1130") : t("ws26.homework_exam_create.1131")}
        </Button>
      </footer>
    </div>
  );
}
