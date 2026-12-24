// Stage 4 «المعلمون والتطوير المهني» — shared client model. planMissing mirrors private._sv4_plan_missing.
// Satisfaction, attendance, learning, application and impact stay separate: nothing here derives one from another.
import { impactLine } from "./work-model";
import { tr } from "@/i18n";
import { lz } from "@/i18n/lazy";

export type PdView = "teachers" | "devplans" | "programs";
export const PD_VIEWS: Record<PdView, string> = lz(() => ({
  teachers: tr("ws19.pd_model.1"),
  devplans: tr("ws19.pd_model.2"),
  programs: tr("ws19.pd_model.3"),
}));
export const NEED_SOURCE: Record<string, string> = lz(() => ({
  teacher_request: tr("ws19.pd_model.4"),
  visit: tr("ws19.pd_model.5"),
  recommendation: tr("ws19.pd_model.6"),
  evidence: tr("ws19.pd_model.7"),
  results: tr("ws19.pd_model.8"),
  specialty: tr("ws19.pd_model.9"),
}));
export const NEED_STATUS: Record<string, string> = lz(() => ({
  proposed: tr("ws19.pd_model.10"),
  accepted: tr("ws19.pd_model.11"),
  linked: tr("ws19.pd_model.12"),
  declined: tr("ws19.pd_model.13"),
  closed: tr("ws19.pd_model.14"),
}));
export const PRIORITY: Record<string, string> = lz(() => ({
  high: tr("ws19.pd_model.15"),
  medium: tr("ws19.pd_model.16"),
  low: tr("ws19.pd_model.17"),
}));
export const PLAN_STATUS: Record<string, string> = lz(() => ({
  draft: tr("ws19.pd_model.18"),
  submitted: tr("ws19.pd_model.19"),
  needs_info: tr("ws19.pd_model.20"),
  approved: tr("ws19.pd_model.21"),
  superseded: tr("ws19.pd_model.22"),
}));
export const ACT_TYPE: Record<string, string> = lz(() => ({
  training: tr("ws19.pd_model.23"),
  classroom: tr("ws19.pd_model.24"),
  reading: tr("ws19.pd_model.25"),
  exchange: tr("ws19.pd_model.26"),
  other: tr("ws19.pd_model.27"),
}));
export const ACT_STATE: Record<string, string> = lz(() => ({
  ongoing: tr("ws19.pd_model.28"),
  submitted: tr("ws19.pd_model.29"),
  completed: tr("ws19.pd_model.30"),
  blocked: tr("ws19.pd_model.31"),
  reopened: tr("ws19.pd_model.32"),
}));
export const PROG_STATUS: Record<string, string> = lz(() => ({
  draft: tr("ws19.pd_model.18"),
  open: tr("ws19.pd_model.33"),
  closed: tr("ws19.pd_model.14"),
  cancelled: tr("ws19.pd_model.34"),
}));
export const MODE: Record<string, string> = lz(() => ({
  in_person: tr("ws19.pd_model.35"),
  virtual: tr("ws19.pd_model.36"),
  hybrid: tr("ws19.pd_model.37"),
}));
export const ENROLL: Record<string, string> = lz(() => ({
  nominated: tr("ws19.pd_model.38"),
  registered: tr("ws19.pd_model.39"),
  excused: tr("ws19.pd_model.40"),
  cancelled: tr("ws19.pd_model.41"),
}));
export const ATTEND: Record<string, string> = lz(() => ({
  present: tr("ws19.pd_model.42"),
  absent: tr("ws19.pd_model.43"),
  excused: tr("ws19.pd_model.40"),
}));
export const OUTCOME_KIND: Record<string, string> = lz(() => ({
  learning: tr("ws19.pd_model.44"),
  application: tr("ws19.pd_model.45"),
  impact: tr("ws19.pd_model.46"),
}));
export const OUTCOME_STATE: Record<string, string> = lz(() => ({
  pending: tr("ws19.pd_model.47"),
  submitted: tr("ws19.pd_model.48"),
  verified: tr("ws19.pd_model.49"),
}));
export const ANON_NOTE = () => tr("ws19.pd_model.50");
export const INTERNAL_CERT = () => tr("ws19.pd_model.51");

export type Goal = {
  goal: string;
  indicator: string;
  baseline?: string;
  target: string;
  due: string;
  owner: string;
};
export type Activity = {
  type: string;
  title: string;
  due: string;
  owner: string;
  note?: string;
};
export type PlanData = {
  need_ids?: string[];
  goals?: Goal[];
  activities?: Activity[];
};
export type Need = {
  id: string;
  school_id: string;
  school: string;
  teacher_id: string;
  teacher: string;
  domain: string;
  description: string;
  source: string;
  source_ref: string | null;
  source_note: string | null;
  priority: string;
  priority_reason: string;
  expected_outcome: string;
  status: string;
  review_note: string | null;
  creator: string;
  created_by: string;
  reviewer: string | null;
  rev: number;
  created_at: string;
  internal_note?: string | null;
  can_review: boolean;
  can_edit: boolean;
  plans: string[];
  programs: string[];
};
export type Progress = {
  idx: number;
  state: string;
  note: string | null;
  actor: string;
  actor_id: string;
  at: string;
};
export type Review = {
  id: string;
  held_on: string;
  notes: string;
  impact: string;
  evidence: string | null;
  teacher_visible: boolean;
  author: string;
};
export type DevPlan = {
  id: string;
  school_id: string;
  school: string;
  teacher_id: string;
  teacher: string;
  teacher_user: string | null;
  author_id: string;
  author: string;
  handled_by: string | null;
  handler: string | null;
  version: number;
  version_of: string | null;
  revision_reason: string | null;
  status: string;
  data: PlanData;
  needs_reason: string | null;
  approver: string | null;
  approved_at: string | null;
  rev: number;
  updated_at: string;
  missing: string[];
  can_work: boolean;
  can_approve: boolean;
  can_revise: boolean;
  can_verify: boolean;
  is_teacher: boolean;
  progress: Progress[];
  reviews: Review[];
  needs: { id: string; domain: string; description: string }[];
};
export type Session = {
  id: string;
  starts_at: string;
  ends_at: string;
  hours: number;
  location: string | null;
  status: string;
  cancel_reason: string | null;
  rev: number;
};
export type Enrollment = {
  user_id: string;
  name: string;
  status: string;
  reason: string | null;
  hours: number;
  attendance: { session_id: string; status: string }[];
};
export type Outcome = {
  id: string;
  user_id: string;
  name: string;
  kind: string;
  due: string;
  state: string;
  tool: string | null;
  pre: string | null;
  post: string | null;
  impact: string | null;
  evidence: string | null;
  note: string | null;
  rev: number;
  verifier: string | null;
};
export type Program = {
  id: string;
  school_id: string;
  school: string;
  title: string;
  objectives: string;
  need_ids: string[];
  audience: string;
  trainer_name: string;
  mode: string;
  location: string | null;
  meeting_url: string | null;
  status: string;
  cancel_reason: string | null;
  creator: string;
  rev: number;
  updated_at: string;
  can_manage: boolean;
  sessions: Session[];
  enrollments: Enrollment[];
  my_feedback: string[];
  outcomes: Outcome[];
};
export type Feedback = {
  kind: string;
  adopted: boolean;
  attendees: number;
  responses: number;
  no_response: number;
  named: string[];
  hidden?: "open" | "few" | null;
  questions:
    | {
        key: string;
        label: string;
        counts: Record<string, number>;
        unanswered: number;
      }[]
    | null;
};
export type PdMeeting = {
  id: string;
  school_id: string;
  school: string;
  title: string;
  purpose: string | null;
  starts_at: string;
  status: string;
  mode: string;
  minutes: {
    status: string;
    version: number;
    confirmed_at: string | null;
  } | null;
  tasks: {
    id: string;
    title: string;
    assignee: string;
    due: string;
    status: string;
  }[];
  links: { kind: string; ref_id: string }[];
};
export type PdTeacher = {
  id: string;
  user_id: string | null;
  name: string;
  school_id: string;
  school: string;
  specialization: string | null;
  self: boolean;
};

/** Mirrors private._sv4_plan_missing (submission check; drafts may be incomplete). */
export function planMissing(d: PlanData): string[] {
  const out: string[] = [];
  const t = (s?: string) => (s ?? "").trim();
  if (!d.need_ids?.length) out.push(tr("ws19.pd_model.52"));
  if (
    !d.goals?.length ||
    d.goals.some(
      (g) =>
        t(g.goal).length < 3 ||
        t(g.indicator).length < 3 ||
        t(g.target).length < 2 ||
        !g.due ||
        !g.owner,
    )
  )
    out.push(tr("ws19.pd_model.53"));
  if (
    !d.activities?.length ||
    d.activities.some((a) => !a.type || t(a.title).length < 3 || !a.due || !a.owner)
  )
    out.push(tr("ws19.pd_model.54"));
  return out;
}
/** Latest state per activity index (progress arrives newest first). */
export function lastState(progress: Progress[], idx: number): Progress | undefined {
  return progress.find((p) => p.idx === idx);
}
/** Verified hours = sum of sessions marked present and not cancelled; registration alone counts nothing. */
export function verifiedHours(p: Program, user: string): number {
  const present = new Set(
    (p.enrollments.find((e) => e.user_id === user)?.attendance ?? [])
      .filter((a) => a.status === "present")
      .map((a) => a.session_id),
  );
  return (
    Math.round(
      p.sessions
        .filter((s) => s.status === "scheduled" && present.has(s.id))
        .reduce((n, s) => n + Number(s.hours), 0) * 100,
    ) / 100
  );
}
/** Learning comparison only when both measurements exist with the same tool; never a percentage. */
export function learningLine(o: Outcome): string {
  if (!o.post) return tr("ws19.pd_model.55");
  return o.pre
    ? tr("ws19.pd_model.56", {
        pre: String(o.pre),
        post: String(o.post),
        p: String(o.tool ?? "—"),
      })
    : tr("ws19.pd_model.57", { post: String(o.post) });
}
export function outcomeLine(o: Outcome): string {
  if (o.kind === "learning") return learningLine(o);
  if (o.kind === "impact")
    return o.state === "pending"
      ? tr("ws19.pd_model.58")
      : impactLine(o.impact ?? "not_measured", o.evidence);
  return o.evidence
    ? tr("ws19.pd_model.59", { evidence: String(o.evidence) })
    : tr("ws19.pd_model.60");
}
export const validMeetingUrl = (u: string) =>
  /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]+)?(\/[^\s<>"]*)?$/.test(u.trim()) &&
  u.length <= 500;

export type PdFilter = {
  school?: string;
  from?: string;
  to?: string;
  teacher?: string;
  status?: string;
  specialty?: string;
};
/** Calendar day in Riyadh (YYYY-MM-DD); a UTC slice would move evening/early-morning records to the wrong day. */
export function riyadhDay(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso.slice(0, 10)
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Riyadh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d);
}
const inRange = (d: string | null | undefined, f: PdFilter) =>
  !d || ((!f.from || riyadhDay(d) >= f.from) && (!f.to || riyadhDay(d) <= f.to));
const r2 = (n: number) => Math.round(n * 100) / 100;
export type PdReport = "dev" | "needs" | "programs" | "meetings";
/** The status filter belongs to the visible list only: needs (teachers view), plans (devplans) or programs. */
export function statusFor(view: PdView, list: PdView, f: PdFilter): PdFilter {
  return view === list ? f : { ...f, status: "" };
}
/** Filter lines printed on a report = only the filters that actually shaped its rows. */
export function reportFilters(
  kind: PdReport,
  view: PdView,
  f: PdFilter,
  names: { school?: string | undefined; teacher?: string | undefined },
): string[] {
  const statusList: Record<PdView, [string, Record<string, string>]> = {
    teachers: [tr("ws19.pd_model.61"), NEED_STATUS],
    devplans: [tr("ws19.pd_model.62"), PLAN_STATUS],
    programs: [tr("ws19.pd_model.63"), PROG_STATUS],
  };
  const people = kind === "dev" || kind === "needs";
  const statusApplies =
    !!f.status &&
    (kind === "dev" ||
      (kind === "needs" && view === "teachers") ||
      (kind === "programs" && view === "programs"));
  const [sl, sm] = statusList[view];
  return [
    f.school && tr("ws19.pd_model.64", { p: String(names.school ?? "") }),
    people && f.specialty && tr("ws19.pd_model.65", { specialty: String(f.specialty) }),
    people && f.teacher && tr("ws19.pd_model.66", { p: String(names.teacher ?? "") }),
    statusApplies && `${sl}: ${sm[f.status!] ?? f.status}`,
    (f.from || f.to) &&
      tr("ws19.pd_model.67", {
        p: String(f.from || "…"),
        p2: String(f.to || "…"),
      }),
  ].filter(Boolean) as string[];
}
export function filterNeeds(n: Need[], f: PdFilter, spec: Record<string, string | null>) {
  return n.filter(
    (x) =>
      (!f.school || x.school_id === f.school) &&
      (!f.teacher || x.teacher_id === f.teacher) &&
      (!f.status || x.status === f.status) &&
      (!f.specialty || spec[x.teacher_id] === f.specialty) &&
      inRange(x.created_at, f),
  );
}
export function filterPlans(p: DevPlan[], f: PdFilter, spec: Record<string, string | null>) {
  return p.filter(
    (x) =>
      (!f.school || x.school_id === f.school) &&
      (!f.teacher || x.teacher_id === f.teacher) &&
      (!f.status || x.status === f.status) &&
      (!f.specialty || spec[x.teacher_id] === f.specialty) &&
      inRange(x.updated_at, f),
  );
}
export function filterPrograms(p: Program[], f: PdFilter) {
  return p.filter(
    (x) =>
      (!f.school || x.school_id === f.school) &&
      (!f.status || x.status === f.status) &&
      (!(f.from || f.to) || x.sessions.some((s) => inRange(s.starts_at, f))),
  );
}

type Cell = string | number;
/** Report rows are built only from caller-scoped RPC lists; missing data is shown as unavailable, never invented. */
export function devReport(
  teachers: PdTeacher[],
  needs: Need[],
  plans: DevPlan[],
  programs: Program[],
  users: Record<string, string>,
): Cell[][] {
  return teachers.map((t) => {
    const ps = plans.filter((p) => p.teacher_id === t.id && p.status !== "superseded");
    const cur = ps.find((p) => p.status === "approved") ?? ps[0];
    const acts = cur?.data.activities ?? [];
    const done = cur
      ? acts.filter((_, i) => lastState(cur.progress, i)?.state === "completed").length
      : 0;
    const u = t.user_id ?? users[t.id];
    const hours = u ? r2(programs.reduce((n, g) => n + verifiedHours(g, u), 0)) : null;
    return [
      t.name,
      t.school,
      t.specialization ?? tr("ws19.pd_model.68"),
      needs.filter((n) => n.teacher_id === t.id).length,
      cur
        ? tr("ws19.pd_model.69", {
            p: String(PLAN_STATUS[cur.status]),
            version: String(cur.version),
          })
        : tr("ws19.pd_model.70"),
      cur
        ? tr("ws19.pd_model.71", {
            done: String(done),
            length: String(acts.length),
          })
        : tr("ws19.pd_model.68"),
      hours === null ? tr("ws19.pd_model.68") : hours,
    ];
  });
}
export const DEV_HEAD = lz(() => [
  tr("ws19.pd_model.72"),
  tr("ws19.pd_model.73"),
  tr("ws19.pd_model.74"),
  tr("ws19.pd_model.75"),
  tr("ws19.pd_model.76"),
  tr("ws19.pd_model.77"),
  tr("ws19.pd_model.78"),
]);
export const NEED_HEAD = lz(() => [
  tr("ws19.pd_model.72"),
  tr("ws19.pd_model.73"),
  tr("ws19.pd_model.79"),
  tr("ws19.pd_model.80"),
  tr("ws19.pd_model.81"),
  tr("ws19.pd_model.82"),
  tr("ws19.pd_model.83"),
  tr("ws19.pd_model.84"),
]);
export function needRows(n: Need[]): Cell[][] {
  return n.map((x) => [
    x.teacher,
    x.school,
    x.domain,
    NEED_SOURCE[x.source] ?? x.source,
    PRIORITY[x.priority] ?? x.priority,
    NEED_STATUS[x.status] ?? x.status,
    x.creator,
    riyadhDay(x.created_at),
  ]);
}
export const PROG_HEAD = lz(() => [
  tr("ws19.pd_model.85"),
  tr("ws19.pd_model.73"),
  tr("ws19.pd_model.82"),
  tr("ws19.pd_model.86"),
  tr("ws19.pd_model.87"),
  tr("ws19.pd_model.88"),
  tr("ws19.pd_model.78"),
]);
export function programRows(p: Program[]): Cell[][] {
  return p.map((g) => {
    const live = g.sessions.filter((s) => s.status === "scheduled");
    const pres = g.enrollments.reduce(
      (n, e) => n + e.attendance.filter((a) => a.status === "present").length,
      0,
    );
    return [
      g.title,
      g.school,
      PROG_STATUS[g.status] ?? g.status,
      live.length,
      g.enrollments.filter((e) => e.status === "registered").length,
      pres,
      r2(g.enrollments.reduce((n, e) => n + verifiedHours(g, e.user_id), 0)),
    ];
  });
}
export const MEET_HEAD = lz(() => [
  tr("ws19.pd_model.89"),
  tr("ws19.pd_model.73"),
  tr("ws19.pd_model.90"),
  tr("ws19.pd_model.91"),
  tr("ws19.pd_model.92"),
  tr("ws19.pd_model.93"),
  tr("ws19.pd_model.94"),
  tr("ws19.pd_model.95"),
  tr("ws19.pd_model.82"),
]);
const LINK_KIND: Record<string, string> = lz(() => ({
  plan: tr("ws19.pd_model.96"),
  need: tr("ws19.pd_model.97"),
  visit: tr("ws19.pd_model.98"),
  program: tr("ws19.pd_model.99"),
}));
/** Counts of linked items per kind, e.g. «خطة 2، زيارة 1»; «لا روابط» when none. */
export function linkSummary(l: { kind: string }[]): string {
  const c: Record<string, number> = {};
  for (const x of l) c[x.kind] = (c[x.kind] ?? 0) + 1;
  const out = ["plan", "need", "visit", "program"]
    .filter((k) => c[k])
    .map((k) => `${LINK_KIND[k]} ${c[k]}`);
  return out.length ? out.join(tr("ws19.pd_model.100")) : tr("ws19.pd_model.101");
}
export function meetingRows(m: PdMeeting[]): Cell[][] {
  return m.flatMap((x) => {
    const mn = x.minutes
      ? x.minutes.status === "confirmed"
        ? tr("ws19.pd_model.102", { version: String(x.minutes.version) })
        : tr("ws19.pd_model.103")
      : tr("ws19.pd_model.104");
    const ln = linkSummary(x.links);
    return x.tasks.length
      ? x.tasks.map((t) => [
          x.title,
          x.school,
          riyadhDay(x.starts_at),
          mn,
          ln,
          t.title,
          t.assignee,
          t.due ?? "—",
          t.status === "done" ? tr("ws19.pd_model.14") : tr("ws19.pd_model.105"),
        ])
      : [
          [
            x.title,
            x.school,
            riyadhDay(x.starts_at),
            mn,
            ln,
            tr("ws19.pd_model.106"),
            "—",
            "—",
            "—",
          ],
        ];
  });
}
