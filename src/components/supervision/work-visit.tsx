import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { useUnsaved } from "./use-unsaved";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FileText,
  Plus,
  Send,
  StopCircle,
} from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { ask, askText } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { EvidencePanel } from "./evidence";
import {
  fromRiyadhInput,
  REC_STATUS,
  riyadhText,
  toRiyadhInput,
  type SvMe,
  type SvAssignment,
  type SvRecordFull,
} from "./model";
import { Link } from "@tanstack/react-router";
import {
  IMPACT,
  REC_STATE,
  REMEDIAL_STATUS,
  VISIT_STATE,
  impactLine,
  impactNeedsEvidence,
  remedialMeasureText,
  riyadhDay,
  type Plan,
  type Recommendation,
  type Visit,
  type VisitFull,
  type WorkPool,
} from "./work-model";
import { fullVisitReport, type FollowupReportRow } from "./work-report";
import { useT, tr, tl } from "@/i18n";

export function VisitEditor({
  me,
  plans,
  visit,
  onDone,
}: {
  me: SvMe;
  plans: Plan[];
  visit?: Visit;
  onDone: (id?: string) => void;
}) {
  const tr = useT();
  const schools = me.schools.filter((s) => me.owner || s.principal || s.supervisor);
  const [school, setSchool] = useState(visit?.school_id ?? schools[0]?.id ?? "");
  const [teacher, setTeacher] = useState(visit?.teacher_id ?? "");
  const [course, setCourse] = useState(visit?.course_id ?? "");
  const [kind, setKind] = useState(visit?.kind ?? "classroom");
  const [plan, setPlan] = useState(visit?.plan_id ?? "");
  const [peers, setPeers] = useState<string[]>(visit?.participant_ids ?? []);
  const [date, setDate] = useState(riyadhDay(visit?.starts_at ?? me.now));
  const [start, setStart] = useState(toRiyadhInput(visit?.starts_at));
  const [end, setEnd] = useState(toRiyadhInput(visit?.ends_at));
  const [period, setPeriod] = useState(visit?.period_id ?? "");
  const [purpose, setPurpose] = useState(visit?.purpose ?? "");
  const [focus, setFocus] = useState(visit?.focus ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty =
    school !== (visit?.school_id ?? schools[0]?.id ?? "") ||
    teacher !== (visit?.teacher_id ?? "") ||
    course !== (visit?.course_id ?? "") ||
    kind !== (visit?.kind ?? "classroom") ||
    plan !== (visit?.plan_id ?? "") ||
    JSON.stringify(peers) !== JSON.stringify(visit?.participant_ids ?? []) ||
    date !== riyadhDay(visit?.starts_at ?? me.now) ||
    start !== toRiyadhInput(visit?.starts_at) ||
    end !== toRiyadhInput(visit?.ends_at) ||
    period !== (visit?.period_id ?? "") ||
    purpose !== (visit?.purpose ?? "") ||
    focus !== (visit?.focus ?? "") ||
    !!reason;
  const saved = useRef(false);
  // Pin the version the editor opened with: a background refresh must never turn a stale reschedule into a silent overwrite.
  const editRev = useRef<number | null>(visit?.rev ?? null);
  useBlocker({
    shouldBlockFn: async () =>
      dirty &&
      !saved.current &&
      !(await ask(tr("ws19.work_visit.1"), {
        destructive: true,
        ok: tr("ws19.work_visit.2"),
      })),
    enableBeforeUnload: () => dirty && !saved.current,
  });
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  async function back() {
    if (
      !dirty ||
      (await ask(tr("ws19.work_visit.3"), {
        destructive: true,
        ok: tr("ws19.work_visit.4"),
      }))
    )
      onDone();
  }
  const pool = useQuery({
    queryKey: ["sv3-pool", school],
    enabled: !!school,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_pool", { _school: school });
      if (r.error) throw r.error;
      return r.data as WorkPool;
    },
  });
  const slots = useQuery({
    queryKey: ["sv3-slots", school, teacher, course, date],
    enabled: !!school && !!teacher && !!course && !!date,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_available_slots", {
        _school: school,
        _teacher: teacher,
        _course: course,
        _date: date,
      });
      if (r.error) throw r.error;
      return r.data as {
        period_id: string;
        name: string;
        starts_at: string;
        ends_at: string;
      }[];
    },
  });
  async function save() {
    setBusy(true);
    try {
      const r = await db.rpc("sv3_visit_save", {
        _id: visit?.id ?? null,
        _rev: editRev.current,
        _p: {
          school_id: school,
          teacher_id: teacher,
          course_id: course,
          kind,
          plan_id: plan || null,
          participant_ids: peers,
          starts_at: fromRiyadhInput(start),
          ends_at: fromRiyadhInput(end),
          period_id: period || null,
          purpose,
          focus,
          reason,
        },
      });
      if (r.error) throw r.error;
      saved.current = true;
      toast.success(visit ? tr("ws19.work_visit.5") : tr("ws19.work_visit.6"));
      onDone(r.data as string);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <Button variant="ghost" onClick={back}>
        <ArrowRight />
        {tr("ws19.work_visit.7")}
      </Button>
      <h2 className="text-xl font-bold">
        {visit ? tr("ws19.work_visit.8") : tr("ws19.work_visit.9")}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          {tr("ws19.work_visit.10")}
          <select
            aria-label={tr("ws19.work_visit.11")}
            className={selectCls("mt-1 w-full")}
            disabled={!!visit}
            value={school}
            onChange={(e) => {
              setSchool(e.target.value);
              setTeacher("");
              setCourse("");
            }}
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.12")}
          <select
            aria-label={tr("ws19.work_visit.13")}
            className={selectCls("mt-1 w-full")}
            value={teacher}
            onChange={(e) => {
              setTeacher(e.target.value);
              setCourse("");
              setPeriod("");
            }}
          >
            <option value="">{tr("ws19.work_visit.14")}</option>
            {pool.data?.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.15")}
          <select
            aria-label={tr("ws19.work_visit.16")}
            className={selectCls("mt-1 w-full")}
            value={course}
            onChange={(e) => {
              setCourse(e.target.value);
              setPeriod("");
            }}
          >
            <option value="">{tr("ws19.work_visit.17")}</option>
            {pool.data?.courses
              .filter((c) => c.teacher_ids?.includes(teacher))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.18")}
          <select
            aria-label={tr("ws19.work_visit.18")}
            className={selectCls("mt-1 w-full")}
            value={kind}
            onChange={(e) => setKind(e.target.value as Visit["kind"])}
          >
            <option value="classroom">{tr("ws19.work_visit.19")}</option>
            <option value="peer">{tr("ws19.work_visit.20")}</option>
          </select>
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.21")}
          <Input
            aria-label={tr("ws19.work_visit.22")}
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPeriod("");
            }}
          />
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.23")}
          <select
            aria-label={tr("ws19.work_visit.24")}
            className={selectCls("mt-1 w-full")}
            value={period}
            onChange={(e) => {
              const s = slots.data?.find((s) => s.period_id === e.target.value);
              setPeriod(e.target.value);
              if (s) {
                setStart(toRiyadhInput(s.starts_at));
                setEnd(toRiyadhInput(s.ends_at));
              }
            }}
          >
            <option value="">{tr("ws19.work_visit.25")}</option>
            {slots.data?.map((s) => (
              <option key={s.period_id} value={s.period_id}>
                {s.name} — {toRiyadhInput(s.starts_at).slice(11)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.26")}
          <Input
            aria-label={tr("ws19.work_visit.27")}
            type="datetime-local"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setPeriod("");
            }}
          />
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.28")}
          <Input
            aria-label={tr("ws19.work_visit.29")}
            type="datetime-local"
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              setPeriod("");
            }}
          />
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.30")}
          <select
            aria-label={tr("ws19.work_visit.31")}
            className={selectCls("mt-1 w-full")}
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
          >
            <option value="">{tr("ws19.work_visit.32")}</option>
            {plans
              .filter(
                (p) =>
                  p.school_id === school &&
                  (kind === "peer" ? p.kind === "peer" : p.kind !== "peer"),
              )
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("ws19.work_visit.33")}
          <Input
            aria-label={tr("ws19.work_visit.33")}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          {tr("ws19.work_visit.34")}
          <Textarea
            aria-label={tr("ws19.work_visit.34")}
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
          />
        </label>
        {kind === "peer" && (
          <label className="text-sm sm:col-span-2">
            المعلم الزائر
            <select
              className={selectCls("mt-1 w-full")}
              aria-label="المعلم الزائر"
              value={peers[0] ?? ""}
              onChange={(e) => setPeers(e.target.value ? [e.target.value] : [])}
            >
              <option value="">اختر المعلم الزائر</option>
              {pool.data?.teachers
                .filter((t) => t.id !== teacher && t.user_id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        {visit && (
          <label className="text-sm sm:col-span-2">
            {tr("ws19.work_visit.36")}
            <Textarea
              aria-label={tr("ws19.work_visit.36")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
      </div>
      {(pool.error || slots.error) && (
        <p className="text-sm text-destructive">{arabicError(pool.error ?? slots.error)}</p>
      )}
      {!slots.data?.length && teacher && course && (
        <p className="text-sm text-muted-foreground">{tr("ws19.work_visit.37")}</p>
      )}
      <Button
        disabled={
          busy ||
          !teacher ||
          !course ||
          !start ||
          !end ||
          purpose.trim().length < 3 ||
          (kind === "peer" && peers.length !== 1)
        }
        onClick={save}
      >
        <CalendarClock />
        {visit ? tr("ws19.work_visit.38") : tr("ws19.work_visit.39")}
      </Button>
    </div>
  );
}

export function VisitDetail({
  id,
  org,
  me,
  onBack,
  onDocument,
}: {
  id: string;
  org: string;
  me: SvMe;
  onBack: () => void;
  onDocument: (id: string) => void;
}) {
  const tr = useT();
  const q = useQuery({
    queryKey: ["sv3-visit", id],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_visit_get", { _id: id });
      if (r.error) throw r.error;
      return r.data as VisitFull;
    },
  });
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState("summary");
  const [reflection, setReflection] = useState("");
  const [busy, setBusy] = useState(false);
  const [childDirty, setChildDirty] = useState(false);
  const detailGuard = useUnsaved(childDirty || !!reflection);
  const plans = useQuery({
    queryKey: ["sv3-plans", org],
    enabled: edit,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_plan_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as Plan[];
    },
  });
  const reportQuery = useQuery({
    queryKey: ["sv3-report", id, q.data?.rev, q.data?.documentation_status],
    enabled: !!q.data,
    retry: false,
    queryFn: async () => {
      const v = q.data;
      if (!v) throw Error(tr("ws19.work_visit.40"));
      let record: SvRecordFull | null = null;
      if (v.record_id && v.can_document) {
        const r = await db.rpc("sv_rec_get", { _id: v.record_id });
        if (r.error) throw r.error;
        record = r.data as SvRecordFull;
      }
      const f = await db.rpc("sv3_followup_list", { _visit: id });
      if (f.error) throw f.error;
      return fullVisitReport(v, record, f.data as FollowupReportRow[]);
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (!q.data || q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const v = q.data;
  if (edit)
    return (
      <VisitEditor
        me={me}
        plans={plans.data ?? []}
        visit={v}
        onDone={() => {
          setEdit(false);
          void q.refetch();
        }}
      />
    );
  async function act(action: string) {
    const text =
      action === "cancel" ? await askText(tr("ws19.work_visit.41"), { required: true }) : null;
    if (action === "cancel" && !text) return;
    setBusy(true);
    try {
      const r = await db.rpc("sv3_visit_act", {
        _id: id,
        _rev: v.rev,
        _action: action,
        _text: text,
      });
      if (r.error) throw r.error;
      await q.refetch();
      if (r.data) onDocument(r.data as string);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  const report = {
    title: tr("ws19.work_visit.42", { teacher: String(v.teacher) }),
    school: v.school,
    filters: [riyadhText(v.starts_at), v.course],
    note: tr("ws19.work_visit.43", {
      p: String(VISIT_STATE[v.state]),
      p2: String(
        v.documentation_status
          ? REC_STATUS[v.documentation_status as keyof typeof REC_STATUS]
          : tr("ws19.work_visit.127"),
      ),
    }),
  };
  const rows = v.recommendations.map((r) => [
    r.no,
    r.action,
    r.due,
    REC_STATE[r.state],
    r.expected_evidence,
    r.update_note ?? "",
    r.verification_note ?? "",
  ]);
  const headers = [
    tr("ws19.work_visit.44"),
    tr("ws19.work_visit.45"),
    tr("ws19.work_visit.46"),
    tr("ws19.work_visit.47"),
    tr("ws19.work_visit.48"),
    tr("ws19.work_visit.49"),
    tr("ws19.work_visit.50"),
  ];
  const fullReport = reportQuery.data;
  return (
    <div className="space-y-4">
      <Button variant="ghost" onClick={() => detailGuard.leave(onBack)}>
        <ArrowRight />
        {tr("ws19.work_visit.51")}
      </Button>
      <header className="border-b pb-4">
        <h2 className="text-xl font-bold">{v.purpose}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {v.school} · {v.teacher} · {v.course}
        </p>
        <p className="mt-2 text-sm">
          {riyadhText(v.starts_at)} — {VISIT_STATE[v.state]}
        </p>
        <p className="mt-1 text-sm">
          {tr("ws19.work_visit.128", {
            p: String(
              v.documentation_status
                ? REC_STATUS[v.documentation_status as keyof typeof REC_STATUS]
                : tr("ws19.work_visit.53"),
            ),
            p2: String(v.teacher_ack_at ? riyadhText(v.teacher_ack_at) : tr("ws19.work_visit.54")),
          })}
        </p>
      </header>
      <nav aria-label={tr("ws19.work_visit.55")} className="flex flex-wrap gap-2">
        {[
          ["summary", tr("ws19.work_visit.56")],
          ["form", tr("ws19.work_visit.57")],
          ["followup", tr("ws19.work_visit.58")],
          ["files", tr("ws19.work_visit.59")],
          ["events", tr("ws19.work_visit.60")],
        ].map(([k, l]) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? "default" : "outline"}
            onClick={() =>
              detailGuard.leave(() => {
                setChildDirty(false);
                setTab(k ?? "summary");
              })
            }
          >
            {l}
          </Button>
        ))}
      </nav>
      {tab === "summary" && (
        <>
          <p className="whitespace-pre-wrap text-sm">{v.focus || "—"}</p>
          <p className="text-sm text-muted-foreground">
            {v.timetable_verified ? tr("ws19.work_visit.61") : tr("ws19.work_visit.37")}
          </p>
          {v.reason && (
            <p className="text-sm">{tr("ws19.work_visit.62", { reason: String(v.reason) })}</p>
          )}
          {v.can_work && v.state === "scheduled" && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => act("execute")}>
                <CheckCircle2 />
                {tr("ws19.work_visit.63")}
              </Button>
              <Button variant="outline" onClick={() => setEdit(true)}>
                <CalendarClock />
                {tr("ws19.work_visit.64")}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => act("cancel")}>
                <StopCircle />
                {tr("ws19.work_visit.65")}
              </Button>
            </div>
          )}
          {v.kind === "peer" && !v.can_work && v.state === "executed" && (
            <div className="space-y-2">
              <label className="block text-sm">
                {tr("ws19.work_visit.66")}
                <Textarea
                  aria-label={tr("ws19.work_visit.67")}
                  value={reflection}
                  onChange={(e) => setReflection(e.target.value)}
                />
              </label>
              <Button
                disabled={reflection.trim().length < 3}
                onClick={async () => {
                  const r = await db.rpc("sv3_reflection_save", {
                    _visit: id,
                    _text: reflection,
                  });
                  if (r.error) toast.error(arabicError(r.error));
                  else {
                    toast.success(tr("ws19.work_visit.69"));
                    setReflection("");
                    void q.refetch();
                  }
                }}
              >
                {tr("ws19.work_visit.68")}
              </Button>
            </div>
          )}
          {v.reflections.map((r) => (
            <p key={r.teacher_id} className="text-sm">
              {r.teacher}: {r.reflection}
            </p>
          ))}
        </>
      )}
      {tab === "form" &&
        (v.record_id && v.can_document ? (
          <Button onClick={() => onDocument(v.record_id ?? "")}>
            <FileText />
            {tr("ws19.work_visit.70")}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            {v.record_id ? tr("ws19.work_visit.71") : tr("ws19.work_visit.72")}
          </p>
        ))}
      {tab === "followup" && (
        <>
          <Recommendations v={v} onDirty={setChildDirty} onRefresh={() => q.refetch()} />
          <Followups
            v={v}
            onDirty={setChildDirty}
            onRefresh={() => {
              void reportQuery.refetch();
              void q.refetch();
            }}
          />
          <FollowupHandover v={v} me={me} org={org} onRefresh={() => q.refetch()} />
        </>
      )}
      {tab === "files" && (
        <EvidencePanel visit={id} canWork={v.can_work} recommendations={v.recommendations} />
      )}
      {tab === "events" && (
        <ol className="space-y-2 text-sm">
          {v.events.map((e, i) => (
            <li key={i}>
              {(
                {
                  schedule: tr("ws19.work_visit.73"),
                  reschedule: tr("ws19.work_visit.74"),
                  execute: tr("ws19.work_visit.75"),
                  cancel: tr("ws19.work_visit.76"),
                  recommendation: tr("ws19.work_visit.77"),
                  recommendation_state: tr("ws19.work_visit.78"),
                  attachment: tr("ws19.work_visit.79"),
                  followup: tr("ws19.work_visit.80"),
                  reflection: tr("ws19.work_visit.81"),
                } as Record<string, string>
              )[e.action] ?? e.action}{" "}
              · {e.actor} · {riyadhText(e.at)}{" "}
              {typeof e.details?.["reason"] === "string" ? `— ${e.details["reason"]}` : ""}
            </li>
          ))}
        </ol>
      )}
      {reportQuery.error && <p className="text-destructive">{arabicError(reportQuery.error)}</p>}
      {fullReport && (
        <details className="border-t pt-3">
          <summary>{tr("ws19.work_visit.82")}</summary>
          <dl className="space-y-2 pt-3">
            {fullReport.rows.map((r, i) => (
              <div key={i}>
                <dt className="text-sm font-bold">
                  {r[0]} · {r[1]}
                </dt>
                <dd className="whitespace-pre-wrap text-sm">{r[2]}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button
          disabled={!fullReport}
          variant="outline"
          onClick={() => {
            if (fullReport) exportXlsx(fullReport.meta, fullReport.headers, fullReport.rows);
          }}
        >
          {tr("ws19.work_visit.83")}
        </Button>
        <Button
          disabled={!fullReport}
          variant="outline"
          onClick={() => {
            if (fullReport) void exportPdf(fullReport.meta, fullReport.headers, fullReport.rows);
          }}
        >
          {tr("ws19.work_visit.84")}
        </Button>
        <Button
          disabled={!fullReport}
          variant="outline"
          onClick={() => {
            if (fullReport) printReport(fullReport.meta, fullReport.headers, fullReport.rows);
          }}
        >
          {tr("ws19.work_visit.85")}
        </Button>
        <Button variant="ghost" onClick={() => exportXlsx(report, headers, rows)}>
          {tr("ws19.work_visit.86")}
        </Button>
        <Button variant="ghost" onClick={() => exportPdf(report, headers, rows)}>
          {tr("ws19.work_visit.87")}
        </Button>
        <Button variant="ghost" onClick={() => printReport(report, headers, rows)}>
          {tr("ws19.work_visit.88")}
        </Button>
      </div>
    </div>
  );
}
function FollowupHandover({
  v,
  me,
  org,
  onRefresh,
}: {
  v: VisitFull;
  me: SvMe;
  org: string;
  onRefresh: () => unknown;
}) {
  const tr = useT();
  const [to, setTo] = useState("me");
  const allowed = me.owner || me.schools.some((s) => s.id === v.school_id && s.principal);
  const q = useQuery({
    queryKey: ["sv-asg", org],
    enabled: allowed,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv_asg_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as SvAssignment[];
    },
  });
  if (!allowed || !v.recommendations.some((r) => r.state !== "completed")) return null;
  return (
    <div className="flex flex-wrap gap-2 border-t pt-3">
      <select
        aria-label={tr("ws19.work_visit.89")}
        className={selectCls()}
        value={to}
        onChange={(e) => setTo(e.target.value)}
      >
        <option value="me">{tr("ws19.work_visit.90")}</option>
        {q.data
          ?.filter(
            (a) =>
              a.state === "current" &&
              a.school_id === v.school_id &&
              a.teacher_ids.includes(v.teacher_id),
          )
          .map((a) => (
            <option key={a.id} value={a.id}>
              {a.supervisor}
            </option>
          ))}
      </select>
      <Button
        variant="outline"
        onClick={async () => {
          const reason = await askText(tr("ws19.work_visit.92"), {
            required: true,
            long: true,
          });
          if (!reason) return;
          const a = q.data?.find((a) => a.id === to);
          const u = await db.auth.getUser();
          const uid = a?.supervisor_id ?? u.data.user?.id;
          if (!uid) return;
          const r = await db.rpc("sv3_followup_handover", {
            _visit: v.id,
            _to: uid,
            _assignment: a?.id ?? null,
            _rev: v.rev,
            _reason: reason,
          });
          if (r.error) toast.error(arabicError(r.error));
          else {
            toast.success(tr("ws19.work_visit.93"));
            onRefresh();
          }
        }}
      >
        {tr("ws19.work_visit.91")}
      </Button>
    </div>
  );
}
function Recommendations({
  v,
  onRefresh,
  onDirty,
}: {
  v: VisitFull;
  onRefresh: () => unknown;
  onDirty: (dirty: boolean) => void;
}) {
  const tr = useT();
  const [adding, setAdding] = useState(false);
  const [action, setAction] = useState("");
  const [due, setDue] = useState("");
  const [expected, setExpected] = useState("");
  const [responsible, setResponsible] = useState("");
  const [pending, setPending] = useState<{
    id: string;
    rev: number;
    state: string;
  } | null>(null);
  const [update, setUpdate] = useState("");
  const [linking, setLinking] = useState<string | null>(null);
  const [plan, setPlan] = useState("");
  const [linkNote, setLinkNote] = useState("");
  const dirty = (adding && !!(action || due || expected || responsible)) || !!update;
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const guard = useUnsaved(dirty);
  const pool = useQuery({
    queryKey: ["sv3-pool", v.school_id],
    enabled: v.can_work && adding,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_pool", { _school: v.school_id });
      if (r.error) throw r.error;
      return r.data as WorkPool;
    },
  });
  async function change(r: Recommendation, state: string) {
    if (update && !(await ask(tr("ws19.work_visit.94"), { destructive: true }))) return;
    setPending({ id: r.id, rev: r.rev, state });
    setUpdate("");
  }
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold">
          {tr("ws19.work_visit.95", {
            length: String(v.recommendations.length),
          })}
        </h3>
        {v.can_work && v.state === "executed" && (
          <Button size="sm" variant="outline" onClick={() => setAdding(!adding)}>
            <Plus />
            {tr("ws19.work_visit.96")}
          </Button>
        )}
      </div>
      {adding && (
        <div className="grid gap-2 border-b pb-3 sm:grid-cols-2">
          <label className="text-sm">
            {tr("ws19.work_visit.45")}
            <Input
              aria-label={tr("ws19.work_visit.97")}
              value={action}
              onChange={(e) => setAction(e.target.value)}
            />
          </label>
          <label className="text-sm">
            {tr("ws19.work_visit.98")}
            <select
              className={selectCls("mt-1 w-full")}
              aria-label={tr("ws19.work_visit.99")}
              value={responsible}
              onChange={(e) => setResponsible(e.target.value)}
            >
              <option value="">{tr("ws19.work_visit.100")}</option>
              {pool.data?.teachers
                .filter(
                  (t) => (t.id === v.teacher_id || v.participant_ids.includes(t.id)) && t.user_id,
                )
                .map((t) => (
                  <option key={t.id} value={t.user_id ?? ""}>
                    {t.name}
                  </option>
                ))}
              <option value={v.author_id}>{v.author}</option>
            </select>
          </label>
          <label className="text-sm">
            {tr("ws19.work_visit.46")}
            <Input
              aria-label={tr("ws19.work_visit.101")}
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <label className="text-sm">
            {tr("ws19.work_visit.48")}
            <Input
              aria-label={tr("ws19.work_visit.102")}
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
            />
          </label>
          <Button
            disabled={!responsible || !due || action.length < 3 || expected.length < 3}
            onClick={async () => {
              const r = await db.rpc("sv3_recommendation_save", {
                _visit: v.id,
                _p: {
                  responsible_id: responsible,
                  due,
                  action,
                  expected_evidence: expected,
                },
              });
              if (r.error) toast.error(arabicError(r.error));
              else {
                setAdding(false);
                setAction("");
                setExpected("");
                onRefresh();
              }
            }}
          >
            {tr("ws19.work_visit.103")}
          </Button>
        </div>
      )}
      {pending && (
        <div className="space-y-2 border-y py-3">
          <Textarea
            aria-label={tr("ws19.work_visit.104")}
            value={update}
            onChange={(e) => {
              guard.changed();
              setUpdate(e.target.value);
            }}
          />
          <Button
            disabled={update.trim().length < 3}
            onClick={async () => {
              const x = await db.rpc("sv3_recommendation_act", {
                _id: pending.id,
                _rev: pending.rev,
                _state: pending.state,
                _text: update,
              });
              if (x.error) toast.error(arabicError(x.error));
              else {
                setPending(null);
                setUpdate("");
                onRefresh();
                toast.success(tr("ws19.work_visit.106"));
              }
            }}
          >
            {tr("ws19.work_visit.105")}
          </Button>
          <Button
            variant="ghost"
            onClick={() =>
              guard.leave(() => {
                setPending(null);
                setUpdate("");
              })
            }
          >
            {tr("ws19.work_visit.107")}
          </Button>
        </div>
      )}
      <ul className="space-y-3">
        {v.recommendations.map((r) => (
          <li key={r.id} className="rounded-lg border bg-card p-3">
            <div className="flex flex-wrap justify-between gap-2">
              <h4 className="font-semibold">
                {r.no}. {r.action}
              </h4>
              <span
                className={r.overdue ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
              >
                {REC_STATE[r.state]}
                {r.overdue ? tr("ws19.work_visit.108") : ""}
              </span>
            </div>
            <p className="mt-1 text-sm">
              {tr("ws19.work_visit.109", {
                due: String(r.due),
                expected_evidence: String(r.expected_evidence),
              })}
            </p>
            {r.update_note && (
              <p className="mt-2 text-sm">
                {tr("ws19.work_visit.110", {
                  update_note: String(r.update_note),
                })}
              </p>
            )}
            {r.verification_note && (
              <p className="mt-1 text-sm">
                {tr("ws19.work_visit.111", {
                  verification_note: String(r.verification_note),
                })}
              </p>
            )}
            {r.reason && (
              <p className="mt-1 text-sm">
                {tr("ws19.work_visit.62", { reason: String(r.reason) })}
              </p>
            )}
            {r.remedial_id && (
              <div className="mt-2 rounded-lg bg-muted/40 p-2 text-sm">
                <p>
                  {tl("الخطة العلاجية المرتبطة:")} {r.remedial_title ?? tl("غير متاحة لك")}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {tl("حالة الإحالة:")} {REC_STATE[r.state]}
                  {r.remedial_linked_at ? ` · ${riyadhText(r.remedial_linked_at)}` : ""}
                  {r.remedial_status
                    ? ` · ${tl("حالة الخطة:")} ${REMEDIAL_STATUS[r.remedial_status] ?? r.remedial_status}`
                    : ""}
                </p>
                {r.remedial_measure && (
                  <p className="mt-1 text-xs" data-testid={`remedial-measure-${r.id}`}>
                    {tl("آخر قياس مسموح بعرضه:")} {remedialMeasureText(r.remedial_measure)}
                  </p>
                )}
                {r.remedial_title && (
                  <Link
                    to="/app/remedial-plans"
                    className="mt-1 inline-block text-xs text-primary underline"
                  >
                    {tl("فتح قسم الخطط العلاجية")}
                  </Link>
                )}
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {r.can_update && r.state !== "completed" && r.state !== "referred" && (
                <>
                  <Button variant="outline" size="sm" onClick={() => change(r, "ongoing")}>
                    {tr("ws19.work_visit.49")}
                  </Button>
                  <Button size="sm" onClick={() => change(r, "submitted")}>
                    <Send />
                    {tr("ws19.work_visit.112")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => change(r, "blocked")}>
                    {tr("ws19.work_visit.113")}
                  </Button>
                </>
              )}
              {r.can_verify && r.state === "submitted" && (
                <Button size="sm" onClick={() => change(r, "completed")}>
                  {tr("ws19.work_visit.114")}
                </Button>
              )}
              {r.can_verify && r.state === "completed" && (
                <Button variant="outline" size="sm" onClick={() => change(r, "ongoing")}>
                  {tr("ws19.work_visit.115")}
                </Button>
              )}
              {r.can_verify && r.state !== "completed" && r.state !== "referred" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setLinking(linking === r.id ? null : r.id)}
                >
                  {tl("ربط بخطة علاجية")}
                </Button>
              )}
            </div>
            {linking === r.id && (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <select
                  aria-label={tl("الخطة العلاجية")}
                  className={selectCls("w-full")}
                  value={plan}
                  onChange={(e) => setPlan(e.target.value)}
                >
                  <option value="">{tl("اختر الخطة العلاجية")}</option>
                  {(v.remedial_options ?? []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label={tl("سبب الربط")}
                  placeholder={tl("سبب الربط")}
                  value={linkNote}
                  onChange={(e) => setLinkNote(e.target.value)}
                />
                {(v.remedial_options ?? []).length === 0 && (
                  <p className="text-sm text-muted-foreground sm:col-span-2">
                    {tl("لا توجد خطط علاجية متاحة في هذه المدرسة")}
                  </p>
                )}
                <Button
                  disabled={!plan || linkNote.trim().length < 3}
                  onClick={async () => {
                    const x = await db.rpc("sv3_recommendation_link", {
                      _id: r.id,
                      _rev: r.rev,
                      _remedial: plan,
                      _note: linkNote,
                    });
                    if (x.error) toast.error(arabicError(x.error));
                    else {
                      setLinking(null);
                      setPlan("");
                      setLinkNote("");
                      onRefresh();
                      toast.success(tl("رُبطت التوصية بالخطة العلاجية"));
                    }
                  }}
                >
                  {tl("حفظ الربط")}
                </Button>
              </div>
            )}
            <div></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
function Followups({
  v,
  onRefresh,
  onDirty,
}: {
  v: VisitFull;
  onRefresh: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const tr = useT();
  const [shared, setShared] = useState(false);
  const [rec, setRec] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [impact, setImpact] = useState("not_measured");
  const [evidence, setEvidence] = useState("");
  useEffect(() => {
    if (notes || evidence) onDirty(true);
    return () => {
      if (notes || evidence) onDirty(false);
    };
  }, [notes, evidence, onDirty]);
  const q = useQuery({
    queryKey: ["sv3-followups", v.id],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_followup_list", { _visit: v.id });
      if (r.error) throw r.error;
      return r.data as {
        id: string;
        held_on: string;
        notes: string;
        evidence: string;
        impact: string;
        author: string;
      }[];
    },
  });
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-bold">{tr("ws19.work_visit.116")}</h3>
      {v.can_work && (
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            aria-label={tr("ws19.work_visit.117")}
            className={selectCls()}
            value={rec}
            onChange={(e) => setRec(e.target.value)}
          >
            <option value="">{tr("ws19.work_visit.118")}</option>
            {v.recommendations.map((r) => (
              <option key={r.id} value={r.id}>
                {r.no}. {r.action}
              </option>
            ))}
          </select>
          <Input
            aria-label={tr("ws19.work_visit.119")}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <Textarea
            aria-label={tr("ws19.work_visit.120")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={tr("ws19.work_visit.120")}
          />
          <select
            aria-label={tr("ws19.work_visit.121")}
            className={selectCls()}
            value={impact}
            onChange={(e) => setImpact(e.target.value)}
          >
            {Object.entries(IMPACT).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <Input
            aria-label={tr("ws19.work_visit.122")}
            placeholder={tr("ws19.work_visit.122")}
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
          />
          <label className="text-sm">
            <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{" "}
            {tr("ws19.work_visit.123")}
          </label>
          {impactNeedsEvidence(impact, evidence) && (
            <p role="note" className="text-sm text-destructive sm:col-span-2">
              {tr("ws19.work_visit.124")}
            </p>
          )}
          <Button
            disabled={!rec || !date || notes.length < 3 || impactNeedsEvidence(impact, evidence)}
            onClick={async () => {
              const r = await db.rpc("sv3_followup_save", {
                _recommendation: rec,
                _p: {
                  held_on: date,
                  notes,
                  evidence,
                  impact,
                  teacher_visible: shared,
                },
              });
              if (r.error) toast.error(arabicError(r.error));
              else {
                setNotes("");
                setEvidence("");
                setImpact("not_measured");
                void q.refetch();
                onRefresh();
                toast.success(tr("ws19.work_visit.126"));
              }
            }}
          >
            {tr("ws19.work_visit.125")}
          </Button>
        </div>
      )}
      {q.error && <p className="text-destructive">{arabicError(q.error)}</p>}
      {q.data?.map((s) => (
        <p key={s.id} data-impact={s.impact} className="border-b pb-2 text-sm">
          {s.held_on} · {s.author} — {s.notes} · <strong>{impactLine(s.impact, s.evidence)}</strong>
        </p>
      ))}
    </section>
  );
}
