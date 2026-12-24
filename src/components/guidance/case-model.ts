import { tr } from "@/i18n";
import { lz } from "@/i18n/ws26";
/** Case rules mirror private.edu_case_check. */
export const CASE_STATUS: Record<string, string> = lz(() => ({
  draft: tr("ws26.guidance_model.297"),
  open: tr("ws26.guidance_cases.440"),
  following: tr("ws26.guidance_referrals.390"),
  closed: tr("ws26.guidance_model.302"),
}));
export const CASE_SOURCE: Record<string, string> = lz(() => ({
  referral: tr("ws26.guidance_case_model.645"),
  observation: tr("ws26.guidance_case_model.646"),
  guardian: tr("ws26.guidance_case_model.647"),
  self: tr("ws26.guidance_case_model.648"),
  administration: tr("ws26.guidance_case_model.649"),
  other: tr("ws26.classrooms_section_id.53"),
}));
export const CASE_TRACK: Record<string, string> = lz(() => ({
  school: tr("ws26.guidance_case_model.650"),
  specialist: tr("ws26.guidance_case_model.651"),
}));
export const CASE_OUTCOME: Record<string, string> = lz(() => ({
  improved: tr("ws26.guidance_case_model.652"),
  partial: tr("ws26.guidance_case_model.653"),
  no_change: tr("ws26.guidance_case_model.654"),
  referred_out: tr("ws26.guidance_case_model.655"),
}));
export type CaseGoal = {
  actions: string;
  owner: string;
  due: string;
  indicator: string;
};
export type CasePlan = {
  source?: string;
  referral_id?: string;
  facts?: string;
  statements?: string;
  assessment?: string;
  strengths?: string;
  supports?: string;
  track?: string;
  reports?: { source: string; date: string; recommendations: string }[];
  goal_details?: CaseGoal[];
  outcome?: string;
  close_reason?: string;
  reopen_reason?: string;
};
export function caseIssues(
  d: { description: string; goals: string[]; plan: CasePlan },
  status: string,
  old?: string,
): string[] {
  const o: string[] = [];
  const p = d.plan;
  if ((p.reports ?? []).some((r) => !r.source.trim() || !r.date))
    o.push(tr("ws26.guidance_case_model.656"));
  if (old === "closed" && status !== "closed" && (p.reopen_reason ?? "").trim().length < 3)
    o.push(tr("ws26.guidance_case_model.657"));
  if (status === "draft") return o;
  if (d.description.trim().length < 10) o.push(tr("ws26.guidance_case_model.658"));
  if ((p.assessment ?? "").trim().length < 10) o.push(tr("ws26.guidance_case_model.659"));
  if (!d.goals.length || (p.goal_details ?? []).length !== d.goals.length)
    o.push(tr("ws26.guidance_case_model.660"));
  (p.goal_details ?? []).forEach((g, i) => {
    if (!g.actions.trim() || !g.owner.trim() || !g.due || !g.indicator.trim())
      o.push(tr("ws26.guidance_case_model.661", { p0: i + 1 }));
  });
  if (status === "closed" && (!p.outcome || (p.close_reason ?? "").trim().length < 3))
    o.push(tr("ws26.guidance_case_model.662"));
  return o;
}
export const SESSION_STATUS: Record<string, string> = lz(() => ({
  planned: tr("ws26.guidance_agenda.594"),
  done: tr("ws26.guidance_case_model.663"),
  missed: tr("ws26.guidance_case_model.664"),
  cancelled: tr("ws26.guidance_case_model.665"),
}));
export const SESSION_MODE: Record<string, string> = lz(() => ({
  individual: tr("ws26.guidance_case_model.666"),
  group: tr("ws26.guidance_case_model.667"),
}));
export const PROGRESS: Record<string, string> = lz(() => ({
  in_progress: tr("ws26.guidance_case_model.668"),
  partial: tr("ws26.guidance_case_model.669"),
  achieved: tr("ws26.guidance_case_model.670"),
  not_achieved: tr("ws26.guidance_case_model.671"),
}));
export const DOC_TYPE: Record<string, string> = lz(() => ({
  report: tr("ws26.guidance_case_model.672"),
  observation: tr("ws26.guidance_case_model.673"),
  work_sample: tr("ws26.guidance_case_model.674"),
  correspondence: tr("ws26.guidance_case_model.675"),
  other: tr("ws26.classrooms_section_id.53"),
}));
/** Mirrors private.edu_case_follow: activity never counts as improvement. */
export function followIssues(f: { goal: string; progress: string; note: string }): string[] {
  const o: string[] = [];
  const n = f.note.trim();
  if (f.goal !== "" && !PROGRESS[f.progress]) o.push(tr("ws26.guidance_case_model.676"));
  if (n.length < 3) o.push(tr("ws26.guidance_case_model.677"));
  if (f.goal !== "" && f.progress === "achieved" && n.length < 15)
    o.push(tr("ws26.guidance_case_model.678"));
  return o;
}
/** Mirrors private.edu_case_session_save date/topic rules. */
export function sessionIssues(
  s: {
    mode: string;
    caseCount: number;
    status: string;
    date: string;
    topic: string;
    activity: string;
  },
  today: string,
): string[] {
  const o: string[] = [];
  if (s.mode === "individual" && s.caseCount !== 1) o.push(tr("ws26.guidance_case_model.679"));
  if (s.mode === "group" && (s.caseCount < 2 || s.caseCount > 30))
    o.push(tr("ws26.guidance_case_model.680"));
  if (s.mode === "group" && s.topic.trim().length < 2) o.push(tr("ws26.guidance_case_model.681"));
  if (!s.date) o.push(tr("ws26.guidance_case_model.682"));
  else if (s.status === "planned" && s.date < today) o.push(tr("ws26.guidance_case_model.683"));
  else if (s.status === "done" && s.date > today) o.push(tr("ws26.guidance_case_model.684"));
  if (s.activity.trim().length < 2) o.push(tr("ws26.guidance_case_model.685"));
  return o;
}
export const PROGRAM_KIND: Record<string, string> = lz(() => ({
  preventive: tr("ws26.guidance_case_model.686"),
  developmental: tr("ws26.guidance_case_model.687"),
  remedial: tr("ws26.guidance_case_model.688"),
}));
export const PROGRAM_DOMAIN: Record<string, string> = lz(() => ({
  academic: tr("ws26.guidance_case_model.689"),
  behavioral: tr("ws26.guidance_case_model.690"),
  social: tr("ws26.guidance_case_model.691"),
  psychological: tr("ws26.guidance_case_model.692"),
  health: tr("ws26.guidance_case_model.693"),
  vocational: tr("ws26.guidance_case_model.694"),
  other: tr("ws26.classrooms_section_id.53"),
}));
export const PROGRAM_STATUS: Record<string, string> = lz(() => ({
  planned: tr("ws26.guidance_case_model.695"),
  in_progress: tr("ws26.guidance_case_model.696"),
  done: tr("ws26.guidance_case_model.697"),
  cancelled: tr("ws26.guidance_case_model.698"),
}));
export type Program = {
  id: string;
  kind: string;
  domain: string;
  title: string;
  target: string;
  objectives: string;
  activities: string;
  indicator: string;
  start_date: string;
  end_date: string;
  status: string;
  outcome: string;
  participants: number | null;
  reason: string;
  rev: number;
  owner_name: string;
  events: { action: string; created_at: string; actor_name: string }[];
};
/** Mirrors private._edu_prog_check. */
export function programIssues(p: {
  kind: string;
  domain: string;
  title: string;
  objectives: string;
  indicator: string;
  start_date: string;
  end_date: string;
}): string[] {
  const o: string[] = [];
  if (!PROGRAM_KIND[p.kind]) o.push(tr("ws26.guidance_case_model.699"));
  if (!PROGRAM_DOMAIN[p.domain]) o.push(tr("ws26.guidance_case_model.700"));
  if (p.title.trim().length < 3) o.push(tr("ws26.guidance_case_model.701"));
  if (p.objectives.trim().length < 10) o.push(tr("ws26.guidance_case_model.702"));
  if (p.indicator.trim().length < 3) o.push(tr("ws26.guidance_case_model.703"));
  if (!p.start_date || !p.end_date || p.end_date < p.start_date)
    o.push(tr("ws26.guidance_case_model.704"));
  else if ((Date.parse(p.end_date) - Date.parse(p.start_date)) / 86400000 > 366)
    o.push(tr("ws26.guidance_case_model.705"));
  return o;
}
/** School year window (Sep 1 → Aug 31) containing the given date. */
export function schoolYear(today: string): { from: string; to: string } {
  const y = Number(today.slice(0, 4));
  const start = today.slice(5) >= "09-01" ? y : y - 1;
  return { from: `${start}-09-01`, to: `${start + 1}-08-31` };
}
/** Statistics hide small counts (-1) for non-counselor viewers. */
export const countLabel = (n: number) =>
  n === -1 ? tr("ws26.guidance_case_model.706") : String(n);
