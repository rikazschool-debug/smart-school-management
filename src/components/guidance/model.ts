import { tr } from "@/i18n";
import { lz } from "@/i18n/ws26";
/** Referral rules. Statuses must match public._edu_validate (kind referral); refIssues mirrors private._edu_ref_check. */
export const REF_STATUS: Record<string, string> = lz(() => ({
  draft: tr("ws26.guidance_model.297"),
  sent: tr("ws26.guidance_model.298"),
  triage: tr("ws26.guidance_model.299"),
  accepted: tr("ws26.guidance_model.300"),
  needs_info: tr("ws26.guidance_model.301"),
  closed: tr("ws26.guidance_model.302"),
}));
export const REF_TONE: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-primary/10 text-primary",
  triage: "bg-secondary text-secondary-foreground",
  accepted: "bg-primary/15 text-primary",
  needs_info: "bg-accent text-accent-foreground",
  closed: "bg-muted text-muted-foreground",
};
export const REF_CONTEXT: Record<string, string> = lz(() => ({
  class: tr("ws26.guidance_model.303"),
  break: tr("ws26.guidance_model.304"),
  online: tr("ws26.guidance_model.305"),
  activity: tr("ws26.guidance_model.306"),
  other: tr("ws26.guidance_model.307"),
}));
export const REF_FREQUENCY: Record<string, string> = lz(() => ({
  once: tr("ws26.guidance_model.308"),
  repeated: tr("ws26.guidance_model.309"),
  ongoing: tr("ws26.guidance_model.310"),
}));
export const REF_EVENT: Record<string, string> = lz(() => ({
  create: tr("ws26.guidance_model.311"),
  update: tr("ws26.guidance_model.312"),
  ref_triage: tr("ws26.guidance_model.313"),
  ref_accept: tr("ws26.guidance_model.314"),
  ref_needs_info: tr("ws26.guidance_model.315"),
  ref_close: tr("ws26.homework_id.161"),
  ref_reopen: tr("ws26.guidance_model.316"),
  ref_tips: tr("ws26.guidance_model.317"),
  ref_open_case: tr("ws26.guidance_model.318"),
}));
export type RefPlan = {
  observed_on?: string;
  context?: string;
  frequency?: string;
  prior_support?: string;
  class_tips?: string;
  request_note?: string;
  close_reason?: string;
  case_id?: string;
};
export type RefDraft = { description: string; plan: RefPlan };

/** Issues that block sending (drafts may be saved with any of these open). */
export function refIssues(d: RefDraft, today: string): string[] {
  const out: string[] = [];
  if (d.description.trim().length < 10) out.push(tr("ws26.guidance_model.319"));
  if (!d.plan.observed_on) out.push(tr("ws26.guidance_model.320"));
  else if (d.plan.observed_on > today) out.push(tr("ws26.guidance_model.321"));
  return out;
}
/** Which counselor actions the server allows from a status (mirrors private.edu_ref_act). */
export function refActions(status: string, hasCase: boolean): string[] {
  const a: string[] = [];
  if (status === "sent") a.push("triage");
  if (status === "sent" || status === "triage") a.push("accept", "needs_info");
  if (!hasCase && ["sent", "triage", "accepted"].includes(status)) a.push("open_case");
  if (!["draft", "closed"].includes(status)) a.push("tips", "close");
  if (status === "closed") a.push("reopen");
  return a;
}
