import { tr } from "@/i18n";
import { lz } from "@/i18n/lazy";
// Stage 5 improvement actions — client mirror only. The server (sv5_act_*) decides scope, approval, execution and impact.
export const ACT_STATUS: Record<string, string> = lz(() => ({
  draft: tr("ws19.act_model.1"),
  submitted: tr("ws19.act_model.2"),
  needs_info: tr("ws19.act_model.3"),
  approved: tr("ws19.act_model.4"),
  running: tr("ws19.act_model.5"),
  done: tr("ws19.act_model.6"),
  cancelled: tr("ws19.act_model.7"),
}));
export const IMPACT: Record<string, string> = lz(() => ({
  not_measured: tr("ws19.act_model.8"),
  met: tr("ws19.act_model.9"),
  partial: tr("ws19.act_model.10"),
  not_met: tr("ws19.act_model.11"),
  not_comparable: tr("ws19.act_model.12"),
}));
export const TARGET: Record<string, string> = lz(() => ({
  measure: tr("ws19.act_model.13"),
  sections: tr("ws19.act_model.14"),
  students: tr("ws19.act_model.15"),
}));
export const LINK_KIND: Record<string, string> = lz(() => ({
  sv_plan: tr("ws19.act_model.16"),
  dev_plan: tr("ws19.act_model.17"),
  remedial: tr("ws19.act_model.18"),
}));
export const LOG_KIND: Record<string, string> = lz(() => ({
  create: tr("ws19.act_model.19"),
  edit: tr("ws19.act_model.20"),
  submit: tr("ws19.act_model.21"),
  return: tr("ws19.act_model.3"),
  approve: tr("ws19.act_model.22"),
  start: tr("ws19.act_model.23"),
  followup: tr("ws19.act_model.24"),
  done: tr("ws19.act_model.25"),
  cancel: tr("ws19.act_model.26"),
  impact: tr("ws19.act_model.27"),
  link: tr("ws19.act_model.28"),
  unlink: tr("ws19.act_model.29"),
}));

export type Indicator = {
  label: string;
  baseline: string;
  target: string;
  unit?: string;
};
export type ActDraft = {
  evidence: string;
  target_kind: string;
  section_ids: string[];
  student_ids?: string[];
  student_count?: number;
  goals: string;
  indicators: Indicator[];
  due_on: string | null;
  owner_id: string | null;
};
export type Action = ActDraft & {
  id: string;
  school_id: string;
  school: string;
  measure_id: string;
  measure: {
    title: string;
    kind: string;
    measured_on: string;
    period: string;
    grade: string;
    scale_max: number;
  };
  subject: string;
  teacher: string | null;
  title: string;
  result_snapshot: Record<string, unknown> & {
    targeted: number;
    present: number;
    absent: number;
    exempt: number;
    missing: number;
    mean: number | null;
    mean_pct: number | null;
    small_sample: boolean;
    mastery: {
      title: string;
      version: number;
      levels: { label: string; min_pct: number; n: number }[];
    } | null;
  };
  sections: string[];
  student_count: number;
  owner: string | null;
  status: string;
  review_note: string | null;
  reviewer: string | null;
  reviewed_at: string | null;
  impact_status: string;
  impact_measure_id: string | null;
  impact_snapshot: {
    compare: {
      comparable: boolean;
      reasons: string[];
      warnings: string[];
      point_diff: number | null;
      pct_change: number | null;
      paired: number;
      a: { title: string; mean: number | null; present: number };
      b: { title: string; mean: number | null; present: number };
    };
    values: (Indicator & { actual: string })[];
  } | null;
  impact_note: string | null;
  impact_by: string | null;
  impact_at: string | null;
  creator: string;
  mine: boolean;
  rev: number;
  created_at: string;
  updated_at: string;
  missing: string[];
  links: number;
  can_edit: boolean;
  can_review: boolean;
  can_progress: boolean;
  can_impact: boolean;
  can_link: boolean;
  can_cancel: boolean;
};
export type ActionDetail = Action & {
  students: { id: string; name: string; section: string | null }[];
  link_list: {
    id: string;
    kind: string;
    ref_id: string;
    at: string;
    by: string;
    title: string | null;
  }[];
  log: { kind: string; note: string | null; by: string; at: string }[];
  impact_choices: {
    id: string;
    title: string;
    kind: string;
    measured_on: string;
  }[];
};

/** Mirrors private._sv5_act_missing: what must be filled before submitting (drafts may be incomplete). */
export function actMissing(a: ActDraft): string[] {
  const r: string[] = [];
  const t = (s: string | undefined | null) => (s ?? "").trim();
  if (t(a.evidence).length < 10) r.push(tr("ws19.act_model.30"));
  if (a.target_kind === "sections" && !a.section_ids.length) r.push(tr("ws19.act_model.31"));
  if (a.target_kind === "students" && !(a.student_ids?.length ?? a.student_count ?? 0))
    r.push(tr("ws19.act_model.32"));
  if (t(a.goals).length < 5) r.push(tr("ws19.act_model.33"));
  if (
    !a.indicators.length ||
    a.indicators.some((i) => !t(i.label) || !t(i.baseline) || !t(i.target))
  )
    r.push(tr("ws19.act_model.34"));
  if (!a.due_on) r.push(tr("ws19.act_model.35"));
  if (!a.owner_id) r.push(tr("ws19.act_model.36"));
  return r;
}
/** An action is overdue only by its date while execution is open — never a stored status. */
export function overdue(a: Pick<Action, "status" | "due_on">, today: string): boolean {
  return !!a.due_on && a.due_on < today && ["approved", "running"].includes(a.status);
}
/** Evidence text proposed from the frozen analysis; the writer edits it. Missing results are never zero. */
export function evidenceText(s: Action["result_snapshot"], scale: number): string {
  const parts = [
    tr("ws19.act_model.37", {
      targeted: String(s.targeted),
      present: String(s.present),
      absent: String(s.absent),
      exempt: String(s.exempt),
      missing: String(s.missing),
    }),
  ];
  if (s.present)
    parts.push(
      tr("ws19.act_model.38", {
        mean: String(s.mean),
        scale: String(scale),
        mean_pct: String(s.mean_pct),
      }),
    );
  if (s.mastery)
    parts.push(
      s.mastery.levels.map((l) => `${l.label}: ${l.n}`).join(tr("ws19.act_model.39")) +
        tr("ws19.act_model.40", {
          title: String(s.mastery.title),
          version: String(s.mastery.version),
        }),
    );
  if (s.small_sample) parts.push(tr("ws19.act_model.41"));
  return parts.join(" · ");
}
