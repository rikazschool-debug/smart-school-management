import type React from "react";
import { Lock } from "lucide-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { selectCls } from "@/components/ui/native-select";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FileList, Uploader } from "@/components/homework/files";
import { FeedbackFiles, SubmissionsPanel } from "@/components/homework/submissions";
import { arabicError, useSchool } from "@/lib/session";
import {
  HW_STATUS,
  LATE_LABEL,
  SUB_STATUS,
  TYPE_LABEL,
  fromLocalInput,
  safeHref,
  schoolTime,
  statusTone,
  toLocalInput,
} from "@/lib/homework";
import { ExamPaper } from "@/components/homework/exam-paper";
import { examAnswersText } from "@/components/homework/exam-model";
import { formatAcademicYear } from "@/lib/academic-year";
import { useT, tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/homework/$id")({
  head: () => ({
    meta: [
      { title: "تفاصيل الواجب والاختبار — ركاز" },
      {
        name: "description",
        content: "التعليمات والأسئلة والتسليم والتصحيح والنتائج.",
      },
      { property: "og:title", content: "تفاصيل الواجب والاختبار — ركاز" },
      {
        property: "og:description",
        content: "أسئلة الاختبار والتسليم والنتائج ضمن الصلاحيات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { student?: string } =>
    s["student"] ? { student: String(s["student"]) } : {},
  component: Page,
});

const hwKey = (id: string) => ["hw-detail", id];

function Page() {
  const t = useT();
  const { id } = Route.useParams();
  const ctx = useSchool();
  const hw = useQuery({
    queryKey: hwKey(id),
    queryFn: async () => {
      const { data, error } = await db
        .from("homework")
        .select("*, courses(subjects(name)), sections(name, grades(name, stages(name)))")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const [isT, files, teacher] = await Promise.all([
        db.rpc("is_course_teacher", { _course: data.course_id }),
        db
          .from("files")
          .select("id, name, storage_path, size_bytes")
          .eq("source_type", "homework")
          .eq("source_id", id),
        db.rpc("homework_people", { _hw: id }),
      ]);
      const ppl = (teacher.data as Row[] | null)?.[0];
      return {
        ...data,
        isTeacher: !!isT.data,
        files: files.data ?? [],
        people: ppl ?? null,
      } as Row;
    },
  });
  if (hw.isLoading) return <LoadingState />;
  if (hw.error) return <ErrorState message={arabicError(hw.error)} onRetry={() => hw.refetch()} />;
  if (!hw.data) return <EmptyState title={t("ws26.homework_id.81")} />;
  const h = hw.data;
  const role = ctx?.role;
  return (
    <>
      <Hero h={h} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Details h={h} />
          {h["kind"] === "test" && <ExamPaper h={h} />}
          {h["isTeacher"] ? (
            <SubmissionsPanel h={h} editable />
          ) : role === "student" ? (
            <StudentPanel h={h} />
          ) : role === "guardian" ? (
            <FamilyPanel h={h} />
          ) : (
            <SubmissionsPanel h={h} editable={false} />
          )}
        </div>
        <aside className="space-y-4">
          {h["isTeacher"] && <TeacherActions h={h} />}
          <Activity id={id} test={h["kind"] === "test"} />
        </aside>
      </div>
    </>
  );
}

function Details({ h }: { h: Row }) {
  const t = useT();
  const qc = useQueryClient();
  const crit = (h["criteria"] ?? []) as Row[];
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <h2 className="text-base font-bold">{t("ws26.homework_id.82")}</h2>
      <p className="whitespace-pre-wrap break-words leading-relaxed">
        {h["instructions"] || (
          <span className="text-muted-foreground">{t("ws26.homework_id.83")}</span>
        )}
      </p>
      {crit.length > 0 && (
        <div className="text-sm">
          <p className="text-muted-foreground">{t("ws26.homework_id.84")}</p>
          <ul>
            {crit.map((c, i) => (
              <li key={i}>
                • {c["label"]}: {c["max"]}
              </li>
            ))}
          </ul>
        </div>
      )}
      {h["isTeacher"] && h["grading_notes"] && (
        <p className="rounded-lg bg-muted p-3 text-sm">
          {t("ws26.homework_id.85")} {h["grading_notes"]}
        </p>
      )}
      {h["status"] === "cancelled" && (
        <p className="text-sm text-destructive">
          {t("ws26.homework_id.86")} {h["cancel_reason"]}
        </p>
      )}
      <FileList
        files={h["files"]}
        onRemove={
          h["isTeacher"] && h["status"] === "draft"
            ? async (f) => {
                const { error } = await db.rpc("remove_homework_file", {
                  _file: f["id"],
                });
                if (error) toast.error(arabicError(error));
                else qc.invalidateQueries({ queryKey: hwKey(h["id"]) });
              }
            : undefined
        }
      />
      {h["isTeacher"] && ["draft", "scheduled", "published"].includes(h["status"]) && (
        <Uploader
          label={t("ws26.homework_id.87")}
          create={async (f) => {
            const { data, error } = await db.rpc("create_homework_file", {
              _hw: h["id"],
              _name: f.name,
              _mime: f.type,
              _size: f.size,
            });
            if (error) throw error;
            return data[0];
          }}
          release={(fid) => db.rpc("remove_homework_file", { _file: fid })}
          onDone={() => qc.invalidateQueries({ queryKey: hwKey(h["id"]) })}
        />
      )}
    </section>
  );
}

function useAct(h: Row) {
  const qc = useQueryClient();
  return async (fn: string, args: Row, ok: string) => {
    const { data, error } = await db.rpc(fn, args);
    if (error) {
      toast.error(arabicError(error));
      return null;
    }
    toast.success(ok);
    qc.invalidateQueries({ queryKey: hwKey(h["id"]) });
    qc.invalidateQueries({ queryKey: ["hw-subs", h["id"]] });
    qc.invalidateQueries({ queryKey: ["hw-events", h["id"]] });
    return data ?? true;
  };
}

function TeacherActions({ h }: { h: Row }) {
  const t = useT();
  const act = useAct(h);
  const nav = useNavigate();
  const [mode, setMode] = useState<null | "revise" | "extend" | "cancel" | "copy">(null);
  const [due, setDue] = useState(toLocalInput(h["due_at"]));
  const [instr, setInstr] = useState(h["instructions"]);
  const [reason, setReason] = useState("");
  const courses = useQuery({
    queryKey: ["copy-courses", h["school_id"]],
    enabled: mode === "copy",
    queryFn: async () =>
      (
        await db
          .from("courses")
          .select("id, subjects(name), sections(name), academic_years(name)")
          .eq("school_id", h["school_id"])
      ).data as Row[],
  });
  const s = h["status"];
  return (
    <section className="space-y-2 rounded-2xl border bg-card p-5">
      <h3 className="font-semibold">{t("ws26.homework_id.88")}</h3>
      <div className="flex flex-wrap gap-2">
        {s === "draft" && (
          <Button size="sm" variant="outline" asChild>
            <Link to="/app/homework/new" search={{ edit: h["id"] }}>
              {t("ws26.homework_id.89")}
            </Link>
          </Button>
        )}
        {s === "draft" && (
          <Button
            size="sm"
            onClick={() => act("publish_homework", { _id: h["id"] }, t("ws26.homework_id.90"))}
          >
            {t("ws26.homework_id.91")}
          </Button>
        )}
        {["scheduled", "published", "closed"].includes(s) && (
          <Button size="sm" variant="outline" onClick={() => setMode("revise")}>
            {t("ws26.homework_id.92")}
          </Button>
        )}
        {["published", "closed"].includes(s) && (
          <Button size="sm" variant="outline" onClick={() => setMode("extend")}>
            {t("ws26.homework_id.93")}
          </Button>
        )}
        {s === "published" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              act(
                "set_homework_status",
                { _id: h["id"], _status: "closed", _reason: null },
                t("ws26.homework_id.94"),
              )
            }
          >
            {t("ws26.homework_id.95")}
          </Button>
        )}
        {["published", "closed"].includes(s) && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              act(
                "set_homework_status",
                { _id: h["id"], _status: "archived", _reason: null },
                t("ws26.homework_id.96"),
              )
            }
          >
            {t("ws26.homework_id.97")}
          </Button>
        )}
        {["draft", "scheduled", "published"].includes(s) && (
          <Button size="sm" variant="destructive" onClick={() => setMode("cancel")}>
            {t("ws26.homework_id.98")}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setMode("copy")}>
          {t("ws26.homework_id.99")}
        </Button>
      </div>
      {mode === "revise" && (
        <div className="space-y-2 rounded-lg border p-3">
          <Label>{t("ws26.homework_id.100")}</Label>
          <Textarea rows={4} value={instr} onChange={(e) => setInstr(e.target.value)} />
          <Label>{t("ws26.homework_id.101")}</Label>
          <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          <Label>{t("ws26.homework_id.102")}</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="text-xs text-muted-foreground">{t("ws26.homework_id.103")}</p>
          <Button
            size="sm"
            onClick={async () => {
              if (
                await act(
                  "revise_homework",
                  {
                    _id: h["id"],
                    _d: { instructions: instr, due_at: fromLocalInput(due) },
                    _note: reason,
                  },
                  t("ws26.homework_id.104"),
                )
              )
                setMode(null);
            }}
          >
            {t("ws26.homework_id.105")}
          </Button>
        </div>
      )}
      {mode === "extend" && (
        <div className="space-y-2 rounded-lg border p-3">
          <Label>{t("ws26.homework_id.106")}</Label>
          <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          <Label>{t("ws26.homework_id.107")}</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button
            size="sm"
            onClick={async () => {
              if (
                await act(
                  "extend_homework",
                  {
                    _id: h["id"],
                    _student: null,
                    _due: fromLocalInput(due),
                    _reason: reason,
                  },
                  t("ws26.homework_id.108"),
                )
              )
                setMode(null);
            }}
          >
            {t("ws26.homework_id.109")}
          </Button>
        </div>
      )}
      {mode === "cancel" && (
        <div className="space-y-2 rounded-lg border p-3">
          <Label>{t("ws26.homework_id.110")}</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button
            size="sm"
            variant="destructive"
            onClick={async () => {
              if (
                await act(
                  "set_homework_status",
                  { _id: h["id"], _status: "cancelled", _reason: reason },
                  t("ws26.homework_id.111"),
                )
              )
                setMode(null);
            }}
          >
            {t("ws26.homework_id.112")}
          </Button>
        </div>
      )}
      {mode === "copy" && (
        <CopyTemplate
          h={h}
          courses={courses.data ?? []}
          onDone={(nid) => nav({ to: "/app/homework/new", search: { edit: nid } })}
        />
      )}
      {["published", "scheduled"].includes(s) && <LateJoiners h={h} />}
    </section>
  );
}

function CopyTemplate({
  h,
  courses,
  onDone,
}: {
  h: Row;
  courses: Row[];
  onDone: (id: string) => void;
}) {
  const t = useT();
  const [target, setTarget] = useState("");
  const [title, setTitle] = useState(t("ws26.homework_id.113", { p0: h["title"] }));
  const [from, setFrom] = useState("");
  const [due, setDue] = useState("");
  const [pick, setPick] = useState<string[]>(((h["files"] ?? []) as Row[]).map((f) => f["id"]));
  const [busy, setBusy] = useState(false);
  const files = (h["files"] ?? []) as Row[];
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{t("ws26.homework_id.114")}</p>
      <Label htmlFor="cp-title">{t("ws26.homework_id.115")}</Label>
      <Input id="cp-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      <Label htmlFor="cp-course">{t("ws26.homework_id.116")}</Label>
      <select
        id="cp-course"
        className={selectCls("w-full", true)}
        value={target}
        onChange={(e) => setTarget(e.target.value)}
      >
        <option value="">{t("ws26.homework_id.117")}</option>
        {courses.map((c) => (
          <option key={c["id"]} value={c["id"]}>
            {c["subjects"]?.["name"]} — {c["sections"]?.["name"]} (
            {formatAcademicYear(c["academic_years"]?.["name"])})
          </option>
        ))}
      </select>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <Label htmlFor="cp-from">{t("ws26.homework_id.118")}</Label>
          <Input
            id="cp-from"
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="cp-due">{t("ws26.homework_id.119")}</Label>
          <Input
            id="cp-due"
            type="datetime-local"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </div>
      </div>
      {files.length > 0 && (
        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium">{t("ws26.homework_id.120")}</legend>
          {files.map((f) => (
            <label key={f["id"]} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={pick.includes(f["id"])}
                onChange={() =>
                  setPick((x) =>
                    x.includes(f["id"]) ? x.filter((y) => y !== f["id"]) : [...x, f["id"]],
                  )
                }
              />
              {f["name"]}
            </label>
          ))}
        </fieldset>
      )}
      <Button
        size="sm"
        disabled={!target || !from || !due || busy}
        onClick={async () => {
          setBusy(true);
          const { data: nid, error } = await db.rpc("copy_homework_template", {
            _id: h["id"],
            _course: target,
            _title: title,
            _available_from: fromLocalInput(from),
            _due_at: fromLocalInput(due),
          });
          if (error) {
            setBusy(false);
            return void toast.error(arabicError(error));
          }
          let failed = 0;
          if (pick.length) {
            const { data: rows, error: e2 } = await db.rpc("prepare_template_files", {
              _new: nid,
              _files: pick,
            });
            if (e2) failed = pick.length;
            for (const r of (rows ?? []) as Row[]) {
              const c = await db.storage.from("rikaz-files").copy(r["src_path"], r["dst_path"]);
              if (c.error) {
                failed++;
                await db.rpc("remove_homework_file", { _file: r["file_id"] });
              }
            }
          }
          setBusy(false);
          if (failed) toast.warning(t("ws26.homework_id.121", { failed }));
          else toast.success(t("ws26.homework_id.122"));
          onDone(nid as string);
        }}
      >
        {busy ? t("ws26.homework_id.123") : t("ws26.homework_id.124")}
      </Button>
    </div>
  );
}

function LateJoiners({ h }: { h: Row }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hw-joiners", h["id"]],
    queryFn: async () => {
      const { data, error } = await db.rpc("late_joiners", { _hw: h["id"] });
      if (error) throw error;
      return data as Row[];
    },
  });
  const [policy, setPolicy] = useState<string>(h["join_policy"] ?? "review");
  const [days, setDays] = useState<number>(h["join_days"] ?? 3);
  const [due, setDue] = useState<Record<string, string>>({});
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["hw-joiners", h["id"]] });
    qc.invalidateQueries({ queryKey: hwKey(h["id"]) });
    qc.invalidateQueries({ queryKey: ["hw-subs", h["id"]] });
  };
  const JS: Record<string, string> = {
    pending: t("ws26.homework_id.125"),
    added: t("ws26.homework_id.126"),
    declined: t("ws26.homework_id.127"),
  };
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <h4 className="text-sm font-semibold">{t("ws26.homework_id.128")}</h4>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select
          aria-label={t("ws26.homework_id.129")}
          className={selectCls(undefined, true)}
          value={policy}
          onChange={(e) => setPolicy(e.target.value)}
        >
          <option value="review">{t("ws26.homework_id.130")}</option>
          <option value="auto">{t("ws26.homework_id.131")}</option>
          <option value="none">{t("ws26.homework_id.132")}</option>
        </select>
        {policy === "auto" && (
          <label className="flex items-center gap-1">
            {t("ws26.homework_id.133")}{" "}
            <Input
              className="w-16"
              type="number"
              min={1}
              max={30}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            />{" "}
            {t("ws26.homework_id.134")}
          </label>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            const { error } = await db.rpc("set_homework_join_policy", {
              _hw: h["id"],
              _policy: policy,
              _days: days,
            });
            if (error) toast.error(arabicError(error));
            else {
              toast.success(t("ws26.homework_id.135"));
              refresh();
            }
          }}
        >
          {t("ws26.homework_id.136")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("ws26.homework_id.137")}</p>
      {!q.data?.length ? (
        <p className="text-xs text-muted-foreground">{t("ws26.homework_id.138")}</p>
      ) : (
        <ul className="divide-y text-sm">
          {q.data.map((r) => (
            <li key={r["student_id"]} className="flex flex-wrap items-center gap-2 py-2">
              <span className="w-full min-w-0">
                {r["full_name"]}{" "}
                <span className="text-xs text-muted-foreground">
                  {t("ws26.homework_id.139")} {schoolTime(r["joined_at"])} · {JS[r["join_status"]]}
                  {r["join_status"] === "added"
                    ? t("ws26.homework_id.140", { p0: schoolTime(r["due"]) })
                    : ""}
                </span>
              </span>
              {r["join_status"] === "pending" && (
                <>
                  <Input
                    type="datetime-local"
                    className="w-full sm:w-56"
                    aria-label={t("ws26.homework_id.141", {
                      p0: r["full_name"],
                    })}
                    value={due[r["student_id"]] ?? ""}
                    onChange={(e) => setDue({ ...due, [r["student_id"]]: e.target.value })}
                  />
                  <Button
                    size="sm"
                    disabled={!due[r["student_id"]]}
                    onClick={async () => {
                      const { error } = await db.rpc("decide_late_joiner", {
                        _hw: h["id"],
                        _student: r["student_id"],
                        _approve: true,
                        _due: fromLocalInput(due[r["student_id"]]!),
                      });
                      if (error) toast.error(arabicError(error));
                      else {
                        toast.success(t("ws26.homework_id.142"));
                        refresh();
                      }
                    }}
                  >
                    {t("ws26.homework_id.143")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const { error } = await db.rpc("decide_late_joiner", {
                        _hw: h["id"],
                        _student: r["student_id"],
                        _approve: false,
                        _due: null,
                      });
                      if (error) toast.error(arabicError(error));
                      else refresh();
                    }}
                  >
                    {t("ws26.homework_id.132")}
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Activity({ id, test = false }: { id: string; test?: boolean }) {
  const t = useT();
  const ev = useQuery({
    queryKey: ["hw-events", id],
    queryFn: async () =>
      (
        await db
          .from("homework_events")
          .select("*")
          .eq("homework_id", id)
          .order("created_at", { ascending: false })
          .limit(30)
      ).data as Row[],
  });
  const LBL: Record<string, string> = {
    created: t("ws26.homework_id.144"),
    published: t("ws26.homework_id.91"),
    scheduled: t("ws26.homework_id.145"),
    revised: t("ws26.homework_id.92"),
    extended_all: t("ws26.homework_id.93"),
    extended_student: t("ws26.homework_id.146"),
    submitted: t("ws26.homework_id.147"),
    returned: t("ws26.homework_id.148"),
    paper_recorded: t("ws26.homework_id.149"),
    result_published: t("ws26.homework_id.150"),
    result_corrected: t("ws26.homework_id.151"),
    legacy_revealed: t("ws26.homework_id.152"),
    copied: t("ws26.homework_id.153"),
    late_join_added: t("ws26.homework_id.154"),
    late_join_pending: t("ws26.homework_id.155"),
    late_join_declined: t("ws26.homework_id.156"),
    join_policy: t("ws26.homework_id.157"),
    feedback_file_added_after_publish: t("ws26.homework_id.158"),
    feedback_file_removed_after_publish: t("ws26.homework_id.159"),
    feedback_file_removed: t("ws26.homework_id.160"),
    "status:closed": t("ws26.homework_id.161"),
    "status:archived": t("ws26.homework_id.97"),
    "status:cancelled": t("ws26.homework_id.98"),
    exam_questions_saved: t("ws26.homework_id.162"),
    exam_forms_saved: t("ws26.homework_id.163"),
    exam_result_draft: t("ws26.homework_id.164"),
    exam_result_review: t("ws26.homework_id.165"),
    exam_result_approve: t("ws26.homework_id.166"),
    exam_paper_recorded: t("ws26.homework_id.167"),
  };
  if (test) LBL["legacy_revealed"] = t("ws26.homework_id.168");
  if (!ev.data?.length) return null;
  return (
    <section className="rounded-2xl border bg-card p-5">
      <h3 className="mb-2 font-semibold">
        {test ? t("ws26.homework_id.169") : t("ws26.homework_id.170")}
      </h3>
      <ul className="space-y-1 text-xs">
        {ev.data.map((e) => (
          <li key={e["id"]}>
            {schoolTime(e["created_at"])} — {LBL[e["action"]] ?? e["action"]}
            {e["details"]?.["reason"]
              ? `: ${e["details"]["reason"]}`
              : e["details"]?.["note"]
                ? `: ${e["details"]["note"]}`
                : ""}
          </li>
        ))}
      </ul>
    </section>
  );
}

function useStudentData(h: Row, studentId: string | undefined) {
  return useQuery({
    queryKey: ["hw-mine", h["id"], studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const [state, sub, atts, grade] = await Promise.all([
        db.rpc("hw_state", { _hw: h["id"], _student: studentId }),
        db
          .from("homework_submissions")
          .select("*")
          .eq("homework_id", h["id"])
          .eq("student_id", studentId)
          .maybeSingle(),
        db
          .from("homework_attempts")
          .select("*")
          .eq("homework_id", h["id"])
          .eq("student_id", studentId)
          .order("attempt_no", { ascending: false }),
        db
          .from("homework_grades")
          .select("*")
          .eq("homework_id", h["id"])
          .eq("student_id", studentId)
          .maybeSingle(),
      ]);
      if (state.error) throw state.error;
      const sid = sub.data?.id;
      const [draft, links, hist] = await Promise.all([
        sid
          ? db.from("homework_drafts").select("*").eq("submission_id", sid).maybeSingle()
          : { data: null },
        sid
          ? db
              .from("homework_submission_files")
              .select("attempt_no, files(id, name, storage_path, size_bytes)")
              .eq("submission_id", sid)
          : { data: [] },
        grade.data
          ? db
              .from("homework_grade_history")
              .select("*")
              .eq("grade_id", grade.data.id)
              .order("created_at")
          : { data: [] },
      ]);
      return {
        state: state.data as Row,
        sub: sub.data as Row | null,
        attempts: (atts.data ?? []) as Row[],
        grade: grade.data as Row | null,
        draft: draft.data as Row | null,
        files: (links.data ?? []) as Row[],
        history: (hist.data ?? []) as Row[],
      };
    },
  });
}

function Attempts({ d, h }: { d: NonNullable<ReturnType<typeof useStudentData>["data"]>; h: Row }) {
  const t = useT();
  return (
    <>
      {d.grade && (
        <div className="rounded-lg bg-primary/5 p-3 text-sm">
          <p className="font-semibold">
            {d.grade["score"] != null
              ? t("ws26.homework_id.171", {
                  p0: d.grade["score"],
                  p1: h["max_score"],
                })
              : t("ws26.homework_id.172")}{" "}
            <span className="text-xs text-muted-foreground">
              {t("ws26.homework_id.173")} {d.grade["attempt_no"]})
            </span>
          </p>
          {d.grade["feedback"] && <p className="whitespace-pre-wrap">{d.grade["feedback"]}</p>}
          <FeedbackFiles grade={d.grade} editable={false} />
          {d.history.map((x) => (
            <p key={x["id"]} className="text-xs text-muted-foreground">
              {t("ws26.homework_id.174")} {x["old_score"] ?? "—"} {t("ws26.homework_id.175")}{" "}
              {x["new_score"] ?? "—"}: {x["reason"]} ({schoolTime(x["created_at"])})
            </p>
          ))}
        </div>
      )}
      {d.attempts.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">{t("ws26.homework_id.176")}</h4>
          {d.attempts.map((a) => (
            <div key={a["id"]} className="rounded-lg border p-3 text-sm">
              <p className="text-xs text-muted-foreground">
                {t("ws26.homework_id.177")} {a["attempt_no"]} ·{" "}
                {a["kind"] === "paper" ? t("ws26.homework_id.178") : t("ws26.homework_id.179")} ·{" "}
                {schoolTime(a["submitted_at"])}{" "}
                {a["is_late"] && (
                  <span className="text-destructive">{t("ws26.homework_id.180")}</span>
                )}
              </p>
              {a["body"] && (
                <p className="mt-1 whitespace-pre-wrap">{examAnswersText(a["body"])}</p>
              )}
              {safeHref(a["link_url"]) && (
                <a
                  href={safeHref(a["link_url"])!}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-primary underline"
                >
                  {a["link_url"]}
                </a>
              )}
              {a["note"] && (
                <p className="text-xs">
                  {t("ws26.homework_id.181")} {a["note"]}
                </p>
              )}
              <FileList
                files={d.files
                  .filter((f) => f["attempt_no"] === a["attempt_no"])
                  .map((f) => f["files"])}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function StudentPanel({ h }: { h: Row }) {
  const t = useT();
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ["hw-me", h["id"]],
    queryFn: async () => {
      const { data: auth } = await db.auth.getUser();
      return (
        await db
          .from("students")
          .select("id")
          .eq("school_id", h["school_id"])
          .eq("user_id", auth.user.id)
          .maybeSingle()
      ).data as Row | null;
    },
  });
  const d = useStudentData(h, me.data?.["id"]);
  const [body, setBody] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clientId = useMemo(() => crypto.randomUUID(), [d.data?.sub?.["attempt_count"]]);
  if (me.isLoading || d.isLoading) return <LoadingState />;
  if (d.error) return <ErrorState message={arabicError(d.error)} onRetry={() => d.refetch()} />;
  if (!d.data) return <EmptyState title={t("ws26.homework_id.182")} />;
  const x = d.data;
  const types = h["submission_types"] as string[];
  const b = body ?? x.draft?.["body"] ?? "";
  const l = link ?? x.draft?.["link_url"] ?? "";
  const refresh = () => qc.invalidateQueries({ queryKey: ["hw-mine", h["id"]] });
  async function saveDraft(quiet = false) {
    const { error } = await db.rpc("save_submission_draft", {
      _hw: h["id"],
      _body: b,
      _link: l || null,
    });
    if (error) {
      toast.error(arabicError(error));
      return false;
    }
    if (!quiet) toast.success(t("ws26.homework_id.183"));
    return true;
  }
  async function submit() {
    setBusy(true);
    try {
      if (!(await saveDraft(true))) return;
      const { error } = await db.rpc("submit_homework", {
        _hw: h["id"],
        _client: clientId,
      });
      if (error) {
        toast.error(arabicError(error));
        return;
      }
      toast.success(t("ws26.homework_id.184"));
      setBody(null);
      setLink(null);
      refresh();
    } finally {
      setBusy(false);
    }
  }
  const draftFiles = x.files.filter((f) => f["attempt_no"] == null).map((f) => f["files"]);
  const st = x.sub?.["status"] ?? "none";
  return (
    <section className="space-y-4 rounded-2xl border-2 border-primary/20 bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">{t("ws26.homework_id.185")}</h2>
        <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone(st)}`}>
          {SUB_STATUS[st]}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg bg-muted/60 p-3">
          <p className="text-xs text-muted-foreground">{t("ws26.homework_id.186")}</p>
          <p className="font-semibold">{schoolTime(x.state["effective_due"])}</p>
          {x.state["effective_due"] !== h["due_at"] && (
            <p className="text-xs text-primary">{t("ws26.homework_id.187")}</p>
          )}
        </div>
        <div className="rounded-lg bg-muted/60 p-3">
          <p className="text-xs text-muted-foreground">{t("ws26.homework_id.188")}</p>
          <p className="font-semibold">
            {x.state["attempts"]} {t("ws26.homework_id.189")} {x.state["max_attempts"]}
          </p>
        </div>
      </div>
      {st === "returned" && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm">
          {t("ws26.homework_id.190")} {x.sub?.["returned_reason"]}
        </p>
      )}
      {h["kind"] === "test" ? (
        <p className="text-sm text-muted-foreground">
          {types.includes("paper") ? t("ws26.homework_id.191") : t("ws26.homework_id.192")}
        </p>
      ) : x.state["can_submit"] ? (
        <div className="space-y-3">
          {x.state["is_late_now"] && (
            <p className="text-sm text-destructive">{t("ws26.homework_id.193")}</p>
          )}
          {types.includes("text") && (
            <Textarea
              rows={6}
              placeholder={t("ws26.homework_id.194")}
              value={b}
              onChange={(e) => setBody(e.target.value)}
            />
          )}
          {types.includes("link") && (
            <Input
              dir="ltr"
              placeholder="https://"
              value={l}
              onChange={(e) => setLink(e.target.value)}
            />
          )}
          {types.includes("file") && (
            <>
              <FileList
                files={draftFiles}
                onRemove={async (f) => {
                  const { error } = await db.rpc("remove_submission_file", {
                    _file: f["id"],
                  });
                  if (error) toast.error(arabicError(error));
                  refresh();
                }}
              />
              <Uploader
                create={async (f) => {
                  const { data, error } = await db.rpc("create_submission_file", {
                    _hw: h["id"],
                    _name: f.name,
                    _mime: f.type,
                    _size: f.size,
                  });
                  if (error) throw error;
                  return data[0];
                }}
                release={(fid) => db.rpc("remove_submission_file", { _file: fid })}
                onDone={refresh}
              />
            </>
          )}
          <p className="text-xs text-muted-foreground">{t("ws26.homework_id.195")}</p>
          <div className="flex flex-col-reverse gap-2 border-t pt-3 sm:flex-row sm:justify-end">
            <Button variant="outline" disabled={busy} onClick={() => saveDraft()}>
              {t("ws26.homework_id.196")}{" "}
              <span className="text-xs text-muted-foreground">{t("ws26.homework_id.197")}</span>
            </Button>
            <Button disabled={busy} onClick={submit}>
              {busy
                ? t("ws26.homework_id.198")
                : x.state["attempts"] > 0
                  ? t("ws26.homework_id.199")
                  : t("ws26.homework_id.200")}
            </Button>
          </div>
        </div>
      ) : (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <Lock className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-semibold">{t("ws26.homework_id.201")} </span>
            {x.state["reason"]}
          </span>
        </div>
      )}
      <Attempts d={x} h={h} />
      {!x.grade && h["max_score"] != null && x.attempts.length > 0 && (
        <p className="text-xs text-muted-foreground">{t("ws26.homework_id.202")}</p>
      )}
    </section>
  );
}

function FamilyPanel({ h }: { h: Row }) {
  const t = useT();
  const { student } = Route.useSearch();
  const kids = useQuery({
    queryKey: ["hw-targets-family", h["id"]],
    queryFn: async () =>
      (
        await db
          .from("homework_targets")
          .select("student_id, students(full_name)")
          .eq("homework_id", h["id"])
      ).data as Row[],
  });
  const sid = student ?? kids.data?.[0]?.["student_id"];
  const d = useStudentData(h, sid);
  if (kids.isLoading || d.isLoading) return <LoadingState />;
  if (!sid || !d.data) return <EmptyState title={t("ws26.homework_id.203")} />;
  const st = d.data.sub?.["status"] ?? "none";
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">
          {t("ws26.homework_id.204")}{" "}
          {kids.data?.find((k) => k["student_id"] === sid)?.["students"]?.["full_name"]}
        </h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs ${statusTone(st)}`}>
          {SUB_STATUS[st]}
        </span>
      </div>
      <p className="text-sm">
        {t("ws26.homework_id.205")} {schoolTime(d.data.state["effective_due"])}{" "}
        {t("ws26.homework_id.206")} {d.data.state["attempts"]} {t("ws26.homework_id.189")}{" "}
        {d.data.state["max_attempts"]}
      </p>
      <p className="text-xs text-muted-foreground">{t("ws26.homework_id.207")}</p>
      <Attempts d={d.data} h={h} />
    </section>
  );
}

/** "أعدّه" = author (kept even after teacher change); "معلم المقرر" = current approved assignment. Never swapped silently. */
function peopleLine(p: Row | null) {
  if (!p) return tr("ws26.homework_id.208");
  const cur = (p["current_teachers"] ?? []) as string[];
  const author = p["author_name"] as string | null;
  const parts: string[] = [];
  if (cur.length)
    parts.push(
      tr("ws26.homework_id.209", {
        p0: cur.join(tr("ws26.classrooms_section_id.62")),
      }),
    );
  else parts.push(tr("ws26.homework_id.210"));
  if (author && !(p["author_is_current"] && cur.length === 1 && cur[0] === author))
    parts.push(tr("ws26.homework_id.211", { author }));
  else if (!author) parts.push(tr("ws26.homework_id.212"));
  return " · " + parts.join(" · ");
}

function Hero({ h }: { h: Row }) {
  const t = useT();
  const p = h["people"] as Row | null;
  const cur = (p?.["current_teachers"] ?? []) as string[];
  const author = p?.["author_name"] as string | null | undefined;
  const facts: [string, React.ReactNode][] = [
    [
      t("ws26.homework_id.213"),
      !p
        ? t("ws26.homework_id.214")
        : cur.length
          ? cur.join(t("ws26.classrooms_section_id.62"))
          : t("ws26.homework_id.215"),
    ],
    [t("ws26.homework_id.216"), author ?? t("ws26.homework_id.217")],
    [t("ws26.homework_id.101"), schoolTime(h["due_at"])],
    [
      t("ws26.homework_id.218"),
      <>
        {LATE_LABEL[h["late_policy"]]}
        {h["late_until"] && t("ws26.homework_id.219", { p0: schoolTime(h["late_until"]) })}
      </>,
    ],
    [
      t("ws26.homework_id.220"),
      t("ws26.homework_id.221", {
        p0: (h["submission_types"] as string[])
          .map((t) => TYPE_LABEL[t])
          .join(t("ws26.classrooms_section_id.62")),
        p1: h["max_attempts"],
      }),
    ],
    [
      t("ws26.homework_id.222"),
      h["max_score"] == null
        ? t("ws26.homework_id.223")
        : t("ws26.homework_id.224", { p0: h["max_score"] }),
    ],
  ];
  return (
    <header className="mb-6 rounded-2xl border bg-card p-5">
      <Link
        to={h["kind"] === "test" ? "/app/tests" : "/app/homework"}
        className="inline-flex min-h-8 items-center text-sm text-primary hover:underline"
      >
        → {h["kind"] === "test" ? t("ws26.homework_id.225") : t("ws26.homework_id.226")}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-secondary px-2.5 py-1 font-semibold text-secondary-foreground">
          {h["courses"]?.["subjects"]?.["name"]} {t("ws26.homework_id.227")}{" "}
          {h["sections"]?.["name"]}
        </span>
        <span className={`rounded-full px-2.5 py-1 font-medium ${statusTone(h["status"])}`}>
          {HW_STATUS[h["status"]]}
        </span>
        <span className="text-muted-foreground">
          {t("ws26.results.15")} {h["version"] || "—"} {t("ws26.homework_id.228")}{" "}
          {schoolTime(h["available_from"])}
        </span>
      </div>
      <h1 className="mt-2 break-words font-display text-2xl leading-tight sm:text-[1.75rem]">
        {h["title"]}
      </h1>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-4 text-sm md:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="break-words font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}
