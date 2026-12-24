import type { SvRecord } from "./model";
import { tr, tl } from "@/i18n";
import { lz } from "@/i18n/lazy";
export type WorkPool = {
  teachers: { id: string; name: string; user_id: string | null }[];
  courses: {
    id: string;
    name: string;
    section_id: string;
    subject_id: string;
    teacher_ids: string[] | null;
  }[];
  years: { id: string; name: string }[];
  terms: { id: string; name: string; year_id: string }[];
  periods: { id: string; name: string; start: string; end: string }[];
};
export type Plan = SvRecord & {
  record_id: string;
  kind: "annual" | "term" | "weekly" | "peer";
  parent_id: string | null;
  year_id: string | null;
  term_id: string | null;
  execution: string;
  data: Record<string, unknown>;
};
export type Visit = {
  id: string;
  school_id: string;
  school: string;
  author_id: string;
  author: string;
  teacher_id: string;
  teacher: string;
  course_id: string;
  course: string;
  section_id: string;
  period_id: string | null;
  plan_id: string | null;
  record_id: string | null;
  kind: "classroom" | "peer";
  starts_at: string;
  ends_at: string;
  purpose: string;
  focus: string;
  participant_ids: string[];
  state: "scheduled" | "executed" | "cancelled";
  reason: string | null;
  actual_at: string | null;
  timetable_verified: boolean;
  rev: number;
  can_work: boolean;
  can_document: boolean;
  documentation_status: string | null;
  teacher_ack_at: string | null;
};
export type RemedialMeasure = {
  phase: "pre" | "formative" | "post";
  scale: "count" | "scale";
  score: number | null;
  total: number | null;
  level: string;
  scale_label: string;
  tool: string;
  measured_on: string;
  goal_index: number | null;
};
export type Recommendation = {
  id: string;
  no: number;
  action: string;
  responsible_id: string;
  due: string;
  expected_evidence: string;
  state: string;
  update_note: string | null;
  verification_note: string | null;
  reason: string | null;
  rev: number;
  can_update: boolean;
  can_verify: boolean;
  overdue: boolean;
  remedial_id?: string | null;
  remedial_title?: string | null;
  remedial_status?: string | null;
  remedial_linked_at?: string | null;
  remedial_measure?: RemedialMeasure | null;
};
export type VisitFull = Visit & {
  recommendations: Recommendation[];
  remedial_options?: { id: string; title: string }[];
  reflections: { teacher_id: string; teacher: string; reflection: string }[];
  events: {
    action: string;
    actor: string;
    at: string;
    details: Record<string, unknown>;
  }[];
};
export const PLAN_KIND: Record<Plan["kind"], string> = lz(() => ({
  annual: tr("ws19.work_model.1"),
  term: tr("ws19.work_model.2"),
  weekly: tr("ws19.work_model.3"),
  peer: tl("تبادل الزيارات"),
}));
export const REMEDIAL_STATUS: Record<string, string> = lz(() => ({
  draft: tl("مسودة"),
  ready: tl("جاهزة"),
  active: tl("نشطة"),
  review: tl("قيد المراجعة"),
  closed: tl("مغلقة"),
}));
export function remedialMeasureText(m: RemedialMeasure): string {
  const value =
    m.scale === "count"
      ? `${m.score ?? "—"} / ${m.total ?? "—"}`
      : `${m.level || "—"}${m.scale_label ? ` (${m.scale_label})` : ""}`;
  return `${value} · ${m.tool} · ${m.measured_on}`;
}
export const EXECUTION: Record<string, string> = lz(() => ({
  not_started: tr("ws19.work_model.4"),
  ongoing: tr("ws19.work_model.5"),
  completed: tr("ws19.work_model.6"),
  blocked: tr("ws19.work_model.7"),
}));
export const VISIT_STATE = lz(() => ({
  scheduled: tr("ws19.work_model.8"),
  executed: tr("ws19.work_model.9"),
  cancelled: tr("ws19.work_model.10"),
}));
export const REC_STATE: Record<string, string> = lz(() => ({
  ...EXECUTION,
  submitted: tr("ws19.work_model.11"),
  referred: tl("محالة لخطة علاجية"),
}));
// Impact is only what the session evidence shows; «لم يقس» is never read as no improvement or as improvement.
const NOT_MEASURED = () => tr("ws19.work_model.12");
export const IMPACT: Record<string, string> = lz(() => ({
  not_measured: NOT_MEASURED(),
  not_met: tr("ws19.work_model.13"),
  partial: tr("ws19.work_model.14"),
  met: tr("ws19.work_model.15"),
}));
export function impactLine(impact: string, evidence: string | null | undefined): string {
  return impact === "not_measured"
    ? NOT_MEASURED()
    : tr("ws19.work_model.16", {
        p: String(IMPACT[impact] ?? impact),
        p2: String(evidence?.trim() || "—"),
      });
}
export function impactNeedsEvidence(impact: string, evidence: string): boolean {
  return impact !== "not_measured" && evidence.trim().length < 3;
}
export function copyPlanData(data: Record<string, unknown>): Record<string, unknown> {
  const copy = structuredClone(data);
  delete copy["period_from"];
  delete copy["period_to"];
  if (Array.isArray(copy["goals"]))
    copy["goals"] = copy["goals"].map((r: Record<string, unknown>) => ({
      goal: r["goal"] ?? "",
      indicator: r["indicator"] ?? "",
      baseline: r["baseline"] ?? "",
      target: r["target"] ?? "",
      owner: "",
      due: "",
    }));
  copy["actions"] = (Array.isArray(copy["actions"]) ? copy["actions"] : []).map(
    (r: Record<string, unknown>) => ({
      action: r["action"] ?? "",
      owner: "",
      due: "",
      evidence: r["evidence"] ?? "",
    }),
  );
  return copy;
}
export function recommendationOverdue(due: string, state: string, today: string) {
  return due < today && state !== "completed";
}
export function calendarDays(anchor: string, mode: "week" | "month"): string[] {
  const date = new Date(anchor + "T12:00:00Z");
  if (mode === "week") date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  else date.setUTCDate(1);
  const count =
    mode === "week"
      ? 7
      : new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(date);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}
export const riyadhDay = (iso: string) =>
  new Date(new Date(iso).getTime() + 3 * 3600000).toISOString().slice(0, 10);

export type WorkFilters = {
  school: string;
  state: string;
  kind: string;
  search: string;
  from: string;
  to: string;
  year: string;
  term: string;
  teacher: string;
  course: string;
};
export function filterWork(rows: (Plan | Visit)[], plans: Plan[], f: WorkFilters) {
  return rows.filter((r) => {
    const p = "status" in r ? r : plans.find((p) => p.id === r.plan_id);
    const start = "starts_at" in r ? riyadhDay(r.starts_at) : String(r.data["period_from"] ?? "");
    const end = "starts_at" in r ? start : String(r.data["period_to"] ?? start);
    const state =
      "status" in r ? r.status : f.state === "submitted" ? r.documentation_status : r.state;
    return (
      (!f.school || r.school_id === f.school) &&
      (!f.state || state === f.state) &&
      (!f.kind || r.kind === f.kind) &&
      (!f.year || p?.year_id === f.year) &&
      (!f.term || p?.term_id === f.term) &&
      (!f.teacher || r.teacher_id === f.teacher) &&
      (!f.course || ("course_id" in r && r.course_id === f.course)) &&
      (!f.from || (!!end && end >= f.from)) &&
      (!f.to || (!!start && start <= f.to)) &&
      (!f.search ||
        JSON.stringify([
          r.school,
          "purpose" in r ? r.purpose : r.title,
          "teacher" in r ? r.teacher : "",
          "course" in r ? r.course : "",
          r.author,
        ]).includes(f.search))
    );
  });
} /** Sunday that starts the Riyadh school week containing the given YYYY-MM-DD day. */
export const weekStart = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
};
