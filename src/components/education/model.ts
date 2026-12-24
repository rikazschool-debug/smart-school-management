import { t as tr } from "@/i18n";
export type EduKind =
  "case" | "referral" | "talent" | "student_plan" | "teacher_plan" | "supervision";
export const EDU_LABELS: Record<EduKind, string> = {
  get case() {
    return tr("ws25.edu.model.1");
  },
  get referral() {
    return tr("ws25.edu.model.2");
  },
  get talent() {
    return tr("ws25.edu.model.3");
  },
  get student_plan() {
    return tr("ws25.edu.model.4");
  },
  get teacher_plan() {
    return tr("ws25.edu.model.5");
  },
  get supervision() {
    return tr("ws25.edu.model.6");
  },
};
export const EDU_STATUS: Record<string, string> = {
  get open() {
    return tr("ws25.edu.model.7");
  },
  get following() {
    return tr("ws25.edu.model.8");
  },
  get completed() {
    return tr("ws25.edu.model.9");
  },
  get closed() {
    return tr("ws25.edu.model.10");
  },
};
export const EDU_PRIORITY: Record<string, string> = {
  get low() {
    return tr("ws25.edu.model.11");
  },
  get normal() {
    return tr("ws25.edu.model.12");
  },
  get high() {
    return tr("ws25.edu.model.13");
  },
  get urgent() {
    return tr("ws25.edu.model.14");
  },
};
export const EDU_LEVELS: Record<string, string> = {
  get school() {
    return tr("ws25.edu.model.15");
  },
  get district() {
    return tr("ws25.edu.model.16");
  },
  get national() {
    return tr("ws25.edu.model.17");
  },
  get international() {
    return tr("ws25.edu.model.18");
  },
};
/** Must match private.edu_options(kind,'category') on the server. */
export const EDU_CATEGORIES: Record<EduKind, Record<string, string>> = {
  case: {
    get social() {
      return tr("ws25.edu.model.19");
    },
    get psychological() {
      return tr("ws25.edu.model.20");
    },
    get behavioral() {
      return tr("ws25.edu.model.21");
    },
    get borderline() {
      return tr("ws25.edu.model.22");
    },
    get academic() {
      return tr("ws25.edu.model.23");
    },
    get attendance() {
      return tr("ws25.edu.model.24");
    },
  },
  referral: {
    get academic() {
      return tr("ws25.edu.model.25");
    },
    get behavioral() {
      return tr("ws25.edu.model.26");
    },
    get attendance() {
      return tr("ws25.edu.model.24");
    },
    get social() {
      return tr("ws25.edu.model.27");
    },
    get psychological() {
      return tr("ws25.edu.model.28");
    },
    get health() {
      return tr("ws25.edu.model.29");
    },
    get other() {
      return tr("ws25.edu.model.30");
    },
  },
  talent: {
    get inventory() {
      return tr("ws25.edu.model.31");
    },
    get care_plan() {
      return tr("ws25.edu.model.32");
    },
    get program() {
      return tr("ws25.edu.model.33");
    },
    get achievement() {
      return tr("ws25.edu.model.34");
    },
  },
  student_plan: {
    get reading() {
      return tr("ws25.edu.model.35");
    },
    get writing() {
      return tr("ws25.edu.model.36");
    },
    get math() {
      return tr("ws25.edu.model.37");
    },
    get comprehension() {
      return tr("ws25.edu.model.38");
    },
    get skills() {
      return tr("ws25.edu.model.39");
    },
    get learning_behavior() {
      return tr("ws25.edu.model.40");
    },
  },
  teacher_plan: {
    get planning() {
      return tr("ws25.edu.model.41");
    },
    get classroom() {
      return tr("ws25.edu.model.42");
    },
    get strategies() {
      return tr("ws25.edu.model.43");
    },
    get assessment() {
      return tr("ws25.edu.model.44");
    },
    get technology() {
      return tr("ws25.edu.model.45");
    },
    get content() {
      return tr("ws25.edu.model.46");
    },
  },
  supervision: {
    get classroom() {
      return tr("ws25.edu.model.47");
    },
    get supervision() {
      return tr("ws25.edu.model.48");
    },
    get exchange() {
      return tr("ws25.edu.model.49");
    },
    get followup() {
      return tr("ws25.edu.model.50");
    },
    get model_lesson() {
      return tr("ws25.edu.model.51");
    },
  },
};
/** Must match private.edu_options(kind,'area'). */
export const EDU_AREAS: Record<EduKind, { label: string; options: Record<string, string> }> = {
  case: {
    get label() {
      return tr("ws25.edu.model.52");
    },
    options: {
      get individual() {
        return tr("ws25.edu.model.53");
      },
      get group() {
        return tr("ws25.edu.model.54");
      },
      get family() {
        return tr("ws25.edu.model.55");
      },
      get external() {
        return tr("ws25.edu.model.56");
      },
      get observation() {
        return tr("ws25.edu.model.57");
      },
    },
  },
  referral: {
    get label() {
      return tr("ws25.edu.model.58");
    },
    options: {
      get teacher() {
        return tr("ws25.edu.model.59");
      },
      get guardian() {
        return tr("ws25.edu.model.60");
      },
      get administration() {
        return tr("ws25.edu.model.61");
      },
      get self() {
        return tr("ws25.edu.model.62");
      },
    },
  },
  talent: {
    get label() {
      return tr("ws25.edu.model.63");
    },
    options: {
      get intellectual() {
        return tr("ws25.edu.model.64");
      },
      get academic() {
        return tr("ws25.edu.model.65");
      },
      get creative() {
        return tr("ws25.edu.model.66");
      },
      get leadership() {
        return tr("ws25.edu.model.67");
      },
      get artistic() {
        return tr("ws25.edu.model.68");
      },
      get sports() {
        return tr("ws25.edu.model.69");
      },
      get technology() {
        return tr("ws25.edu.model.70");
      },
    },
  },
  student_plan: {
    get label() {
      return tr("ws25.edu.model.71");
    },
    options: {
      get individual() {
        return tr("ws25.edu.model.72");
      },
      get small_group() {
        return tr("ws25.edu.model.73");
      },
      get peer() {
        return tr("ws25.edu.model.74");
      },
      get home() {
        return tr("ws25.edu.model.75");
      },
      get digital() {
        return tr("ws25.edu.model.76");
      },
    },
  },
  teacher_plan: {
    get label() {
      return tr("ws25.edu.model.77");
    },
    options: {
      get workshop() {
        return tr("ws25.edu.model.78");
      },
      get peer_visit() {
        return tr("ws25.edu.model.79");
      },
      get model_lesson() {
        return tr("ws25.edu.model.51");
      },
      get reading() {
        return tr("ws25.edu.model.80");
      },
      get coaching() {
        return tr("ws25.edu.model.81");
      },
    },
  },
  supervision: {
    get label() {
      return tr("ws25.edu.model.82");
    },
    options: {
      get planning() {
        return tr("ws25.edu.model.83");
      },
      get delivery() {
        return tr("ws25.edu.model.84");
      },
      get classroom() {
        return tr("ws25.edu.model.42");
      },
      get assessment() {
        return tr("ws25.edu.model.85");
      },
      get differentiation() {
        return tr("ws25.edu.model.86");
      },
      get technology() {
        return tr("ws25.edu.model.87");
      },
    },
  },
};
export const EDU_TEXT: Record<
  EduKind,
  { description: string; actions: string; goals: string; hint: string }
> = {
  case: {
    get description() {
      return tr("ws25.edu.model.88");
    },
    get actions() {
      return tr("ws25.edu.model.89");
    },
    get goals() {
      return tr("ws25.edu.model.90");
    },
    get hint() {
      return tr("ws25.edu.model.91");
    },
  },
  referral: {
    get description() {
      return tr("ws25.edu.model.92");
    },
    get actions() {
      return tr("ws25.edu.model.93");
    },
    get goals() {
      return tr("ws25.edu.model.94");
    },
    get hint() {
      return tr("ws25.edu.model.95");
    },
  },
  talent: {
    get description() {
      return tr("ws25.edu.model.96");
    },
    get actions() {
      return tr("ws25.edu.model.97");
    },
    get goals() {
      return tr("ws25.edu.model.98");
    },
    get hint() {
      return tr("ws25.edu.model.99");
    },
  },
  student_plan: {
    get description() {
      return tr("ws25.edu.model.100");
    },
    get actions() {
      return tr("ws25.edu.model.101");
    },
    get goals() {
      return tr("ws25.edu.model.102");
    },
    get hint() {
      return tr("ws25.edu.model.103");
    },
  },
  teacher_plan: {
    get description() {
      return tr("ws25.edu.model.104");
    },
    get actions() {
      return tr("ws25.edu.model.105");
    },
    get goals() {
      return tr("ws25.edu.model.106");
    },
    get hint() {
      return tr("ws25.edu.model.107");
    },
  },
  supervision: {
    get description() {
      return tr("ws25.edu.model.108");
    },
    get actions() {
      return tr("ws25.edu.model.109");
    },
    get goals() {
      return tr("ws25.edu.model.94");
    },
    get hint() {
      return tr("ws25.edu.model.110");
    },
  },
};
export type Follow = {
  id: string;
  goal_index: number | null;
  completed: boolean | null;
  note: string;
  actor_name: string;
  created_at: string;
  mark?: "activity" | "mastery";
};
export type Session = {
  id: string;
  goal_index: number | null;
  session_date: string;
  activity: string;
  achieved: string;
  note: string;
  actor_name: string;
  created_at: string;
};
export type Measure = {
  id: string;
  goal_index: number | null;
  phase: "pre" | "formative" | "post";
  scale: "count" | "scale";
  score: number | null;
  total: number | null;
  level: string;
  scale_label: string;
  tool: string;
  sample: number | null;
  measured_on: string;
  note: string;
  actor_name: string;
  created_at: string;
};
export type Evidence = {
  id: string;
  goal_index: number | null;
  session_id: string | null;
  title: string;
  note: string;
  kind: "upload" | "link";
  link_type: "homework" | "exam" | null;
  link_id: string | null;
  link_title?: string | null;
  shared: boolean;
  actor_name: string;
  created_at: string;
  files: {
    id: string;
    name: string;
    mime: string;
    size: number;
    path: string;
  }[];
};
export type EduEvent = {
  action: string;
  details: Record<string, unknown>;
  created_at: string;
  actor_name: string;
};
export type EduRecord = {
  id: string;
  kind: EduKind;
  category: string;
  student_id: string | null;
  teacher_id: string | null;
  course_id: string | null;
  person: string;
  course?: string;
  title: string;
  description: string;
  record_date: string;
  goals: string[];
  shared: boolean;
  status: string;
  rev: number;
  can_edit: boolean;
  can_ack?: boolean;
  priority: string;
  due_date: string | null;
  area: string;
  actions: string;
  level: string;
  rating: number | null;
  goals_done?: number;
  followups?: Follow[];
  acks?: { name: string; user_id: string; created_at: string }[];
  plan?: PlanData;
  sessions?: Session[];
  measures?: Measure[];
  events?: EduEvent[];
  evidence?: Evidence[];
  guardian_view?: boolean;
  owner_name?: string;
  skill?: string;
  responsible?: string;
  section_label?: string | null;
  next_date?: string | null;
  last_session?: string | null;
  mastered?: number;
  attention?: boolean;
  can_self_note?: boolean;
  self_notes?: {
    id: string;
    note: string;
    goal_index: number | null;
    created_at: string;
    name: string;
  }[];
  visit?: {
    id?: string;
    title?: string;
    record_date?: string;
    visible: boolean;
  } | null;
  can_home_note?: boolean;
  progress?: { activity: boolean; mastery: boolean; latest: string | null }[];
  home_notes?: { id: string; note: string; created_at: string; name: string }[];
};
export type EduStats = {
  total: number;
  open: number;
  overdue: number;
  urgent: number;
  this_month: number;
  shared: number;
  avg_rating: number | null;
  goals_total: number;
  goals_done: number;
  people: number;
  by_status: Record<string, number>;
  by_category: Record<string, number>;
  by_priority: Record<string, number>;
  by_area: Record<string, number>;
  by_month: { month: string; n: number }[];
  top_people: { name: string; n: number }[];
  goals_mastered?: number;
  active?: number;
  attention?: number;
  closed?: number;
  mine?: number;
  by_outcome?: Record<string, number>;
};
export type EduFilter = {
  q: string;
  category: string;
  area: string;
  status: string;
  priority: string;
  from: string;
  to: string;
  overdue: boolean;
};
export const EMPTY_FILTER: EduFilter = {
  q: "",
  category: "",
  area: "",
  status: "",
  priority: "",
  from: "",
  to: "",
  overdue: false,
};
export function goalDone(
  followups: Follow[],
  index: number,
  mark: "activity" | "mastery" = "activity",
) {
  return (
    followups.filter((f) => f.goal_index === index && (f.mark ?? "activity") === mark).at(-1)
      ?.completed === true
  );
}
export function goalMark(followups: Follow[], index: number, mark: "activity" | "mastery") {
  return followups.filter((f) => f.goal_index === index && (f.mark ?? "activity") === mark).at(-1);
}
export function planProgress(goals: string[], followups: Follow[]) {
  return {
    done: goals.filter((_, i) => goalDone(followups, i)).length,
    total: goals.length,
  };
}
export function isOverdue(r: Pick<EduRecord, "due_date" | "status">, today: string) {
  return !!r.due_date && r.due_date < today && r.status !== "completed" && r.status !== "closed";
}
export function filterLabels(kind: EduKind, f: EduFilter) {
  return [
    f.q && tr("ws25.edu.model.111", { q: f.q }),
    f.category && EDU_CATEGORIES[kind][f.category],
    f.area && EDU_AREAS[kind].options[f.area],
    f.status && statusOptions(kind)[f.status],
    f.priority && tr("ws25.edu.model.112", { p0: EDU_PRIORITY[f.priority] ?? "" }),
    f.from && tr("ws25.edu.model.113", { from: f.from }),
    f.to && tr("ws25.edu.model.114", { to: f.to }),
    f.overdue && tr("ws25.edu.model.115"),
  ].filter(Boolean) as string[];
}

/** Plan statuses for student_plan/teacher_plan; must match public._edu_validate. Overdue is derived from due_date, never a status. */
export const PLAN_STATUS: Record<string, string> = {
  get draft() {
    return tr("ws25.edu.model.116");
  },
  get ready() {
    return tr("ws25.edu.model.117");
  },
  get active() {
    return tr("ws25.edu.model.118");
  },
  get review() {
    return tr("ws25.edu.model.119");
  },
  get closed() {
    return tr("ws25.edu.model.120");
  },
};
export const isPlanKind = (k: EduKind) => k === "student_plan" || k === "teacher_plan";
/** Referral statuses mirror public._edu_validate (see src/components/guidance/model.ts REF_STATUS). */
export const REFERRAL_STATUS: Record<string, string> = {
  get draft() {
    return tr("ws25.edu.model.116");
  },
  get sent() {
    return tr("ws25.edu.model.121");
  },
  get triage() {
    return tr("ws25.edu.model.122");
  },
  get accepted() {
    return tr("ws25.edu.model.123");
  },
  get needs_info() {
    return tr("ws25.edu.model.124");
  },
  get closed() {
    return tr("ws25.edu.model.120");
  },
};
export const statusOptions = (k: EduKind) =>
  isPlanKind(k) ? PLAN_STATUS : k === "referral" ? REFERRAL_STATUS : EDU_STATUS;
/** Must match private.edu_plan_check evidence list. */
export const EVIDENCE_SOURCES: Record<string, string> = {
  get diagnostic() {
    return tr("ws25.edu.model.125");
  },
  get prior_test() {
    return tr("ws25.edu.model.126");
  },
  get homework() {
    return tr("ws25.edu.model.127");
  },
  get observation() {
    return tr("ws25.edu.model.128");
  },
  get work_sample() {
    return tr("ws25.edu.model.129");
  },
};
export const OUTCOMES: Record<string, string> = {
  get achieved() {
    return tr("ws25.edu.model.130");
  },
  get partial() {
    return tr("ws25.edu.model.131");
  },
  get revise() {
    return tr("ws25.edu.model.132");
  },
};
export type Baseline = {
  type: "" | "count" | "scale";
  score?: string;
  total?: string;
  level?: string;
  scale?: string;
};
export type GoalDetail = {
  skill: string;
  baseline: string;
  target: string;
  mastery: string;
  activity: string;
  strategy: string;
  resources: string;
  owner: string;
  start: string;
  review: string;
  end: string;
  verify: string;
  evidence: string;
};
export type PlanData = {
  skills: string[];
  unit: string;
  strengths: string;
  evidence: string[];
  baseline: Baseline;
  notes: string;
  goal_details: GoalDetail[];
  outcome?: string;
  outcome_note?: string;
  next_step?: string;
  share_intent?: boolean;
  home_activities?: string;
  share?: Share;
  source?: string;
  visit_id?: string;
  opportunity?: string;
  support_notes?: string;
};
/** What the guardian sees; must match private._edu_share defaults (goals, dates on). */
export type Share = {
  goals: boolean;
  home: boolean;
  dates: boolean;
  progress: boolean;
  home_notes: boolean;
};
export const DEFAULT_SHARE: Share = {
  goals: true,
  home: false,
  dates: true,
  progress: false,
  home_notes: false,
};
export const SHARE_LABELS: Record<keyof Share, string> = {
  get goals() {
    return tr("ws25.edu.model.133");
  },
  get home() {
    return tr("ws25.edu.model.134");
  },
  get dates() {
    return tr("ws25.edu.model.135");
  },
  get progress() {
    return tr("ws25.edu.model.136");
  },
  get home_notes() {
    return tr("ws25.edu.model.137");
  },
};
export const EMPTY_GOAL: GoalDetail = {
  skill: "",
  baseline: "",
  target: "",
  mastery: "",
  activity: "",
  strategy: "",
  resources: "",
  owner: "",
  start: "",
  review: "",
  end: "",
  verify: "",
  evidence: "",
};
export const emptyPlan = (): PlanData => ({
  skills: [],
  unit: "",
  strengths: "",
  evidence: [],
  baseline: { type: "" },
  notes: "",
  goal_details: [],
});
export function baselineText(b: Baseline | undefined) {
  if (!b?.type) return "";
  return b.type === "count"
    ? tr("ws25.edu.model.138", { p0: b.score ?? "", p1: b.total ?? "" })
    : `${b.level ?? ""}${b.scale ? ` (${b.scale})` : ""}`;
}
/** Client mirror of private.edu_plan_check: issues that block leaving draft. Empty list = ready. */
export function planIssues(
  p: { description: string; goals: string[]; plan: PlanData },
  status: string,
): string[] {
  const out: string[] = [];
  const b = p.plan.baseline;
  if (b.type === "count") {
    const s = Number(b.score),
      t = Number(b.total);
    if (
      b.score === "" ||
      b.total === "" ||
      !Number.isFinite(s) ||
      !Number.isFinite(t) ||
      t <= 0 ||
      s < 0 ||
      s > t
    )
      out.push(tr("ws25.edu.model.139"));
  }
  if (status === "draft") return out;
  if (!p.plan.skills.length) out.push(tr("ws25.edu.model.140"));
  if (!p.description.trim()) out.push(tr("ws25.edu.model.141"));
  if (!p.plan.evidence.length) out.push(tr("ws25.edu.model.142"));
  if (!b.type || (b.type === "scale" && !b.level?.trim())) out.push(tr("ws25.edu.model.143"));
  if (!p.goals.length) out.push(tr("ws25.edu.model.144"));
  if (p.plan.goal_details.length !== p.goals.length) out.push(tr("ws25.edu.model.145"));
  p.plan.goal_details.forEach((g, i) => {
    if (!g.target.trim() || !g.mastery.trim() || !g.activity.trim() || !g.verify.trim())
      out.push(tr("ws25.edu.model.146", { p0: i + 1 }));
    if (g.start && g.end && g.end < g.start) out.push(tr("ws25.edu.model.147", { p0: i + 1 }));
  });
  if (
    status === "closed" &&
    (!p.plan.outcome || !OUTCOMES[p.plan.outcome] || !p.plan.outcome_note?.trim())
  )
    out.push(tr("ws25.edu.model.148"));
  return out;
}
/** Editable starting points per category — never auto-applied targets or mastery thresholds. */
export const GOAL_TEMPLATES: Record<string, { goal: string; activity: string; verify: string }[]> =
  {
    reading: [
      {
        get goal() {
          return tr("ws25.edu.model.149");
        },
        get activity() {
          return tr("ws25.edu.model.150");
        },
        get verify() {
          return tr("ws25.edu.model.151");
        },
      },
    ],
    writing: [
      {
        get goal() {
          return tr("ws25.edu.model.152");
        },
        get activity() {
          return tr("ws25.edu.model.153");
        },
        get verify() {
          return tr("ws25.edu.model.154");
        },
      },
    ],
    math: [
      {
        get goal() {
          return tr("ws25.edu.model.155");
        },
        get activity() {
          return tr("ws25.edu.model.156");
        },
        get verify() {
          return tr("ws25.edu.model.157");
        },
      },
    ],
    comprehension: [
      {
        get goal() {
          return tr("ws25.edu.model.158");
        },
        get activity() {
          return tr("ws25.edu.model.159");
        },
        get verify() {
          return tr("ws25.edu.model.160");
        },
      },
    ],
    skills: [
      {
        get goal() {
          return tr("ws25.edu.model.161");
        },
        get activity() {
          return tr("ws25.edu.model.162");
        },
        get verify() {
          return tr("ws25.edu.model.163");
        },
      },
    ],
    learning_behavior: [
      {
        get goal() {
          return tr("ws25.edu.model.164");
        },
        get activity() {
          return tr("ws25.edu.model.165");
        },
        get verify() {
          return tr("ws25.edu.model.166");
        },
      },
    ],
  };

export const PHASES: Record<string, string> = {
  get pre() {
    return tr("ws25.edu.model.167");
  },
  get formative() {
    return tr("ws25.edu.model.168");
  },
  get post() {
    return tr("ws25.edu.model.169");
  },
};
export function measureText(
  m: Pick<Measure, "scale" | "score" | "total" | "level" | "scale_label">,
) {
  return m.scale === "count"
    ? tr("ws25.edu.model.170", { p0: Number(m.score), p1: Number(m.total) })
    : `${m.level}${m.scale_label ? ` (${m.scale_label})` : ""}`;
}
/** Start vs latest for one goal. Change is shown only when both use the same count scale, total and tool; a percentage only with a pre measure and a later one on that same basis. */
export function compareMeasures(ms: Measure[]): {
  start?: Measure;
  latest?: Measure;
  change?: string;
  reason?: string;
} {
  const sorted = [...ms].sort((a, b) =>
    (a.measured_on + a.created_at).localeCompare(b.measured_on + b.created_at),
  );
  const start = sorted.find((m) => m.phase === "pre") ?? sorted[0];
  const latest = sorted.at(-1);
  if (!start || !latest) return { reason: tr("ws25.edu.model.171") };
  if (start === latest) return { start, latest, reason: tr("ws25.edu.model.172") };
  if (start.scale !== "count" || latest.scale !== "count")
    return { start, latest, reason: tr("ws25.edu.model.173") };
  if (Number(start.total) !== Number(latest.total) || start.tool.trim() !== latest.tool.trim())
    return { start, latest, reason: tr("ws25.edu.model.174") };
  const d = Number(latest.score) - Number(start.score);
  const pts = tr("ws25.edu.model.175", {
    p0: d > 0 ? "+" : "",
    d,
    p2: Number(start.total),
  });
  return {
    start,
    latest,
    change:
      start.phase === "pre"
        ? tr("ws25.edu.model.176", {
            pts,
            p1: d > 0 ? "+" : "",
            p2: Math.round((d / Number(start.total)) * 100),
          })
        : pts,
  };
}

/** Teacher improvement plans (supervisor-owned); must match private.edu_tplan_check. */
export const TEACHER_SOURCES: Record<string, string> = {
  get visit() {
    return tr("ws25.edu.model.48");
  },
  get observation() {
    return tr("ws25.edu.model.177");
  },
  get results() {
    return tr("ws25.edu.model.178");
  },
  get self() {
    return tr("ws25.edu.model.179");
  },
  get other() {
    return tr("ws25.edu.model.30");
  },
};
export type TGoal = {
  indicator: string;
  support: string;
  owner: string;
  start: string;
  review: string;
  end: string;
  evidence: string;
  feedback: string;
  impact: string;
};
export const EMPTY_TGOAL: TGoal = {
  indicator: "",
  support: "",
  owner: "",
  start: "",
  review: "",
  end: "",
  evidence: "",
  feedback: "",
  impact: "",
};
export function tPlanIssues(
  p: {
    description?: string;
    goals: string[];
    plan: {
      source?: string;
      opportunity?: string;
      goal_details?: Partial<TGoal>[];
    };
  },
  status: string,
): string[] {
  if (status === "draft") return [];
  const out: string[] = [];
  const d = p.plan.goal_details ?? [];
  if (!p.plan.source) out.push(tr("ws25.edu.model.180"));
  if (!p.plan.opportunity?.trim()) out.push(tr("ws25.edu.model.181"));
  if (p.description !== undefined && !p.description.trim()) out.push(tr("ws25.edu.model.182"));
  if (!p.goals.length) out.push(tr("ws25.edu.model.144"));
  if (d.length !== p.goals.length) out.push(tr("ws25.edu.model.145"));
  d.forEach((g, i) => {
    if (!g.indicator?.trim() || !g.support?.trim())
      out.push(tr("ws25.edu.model.183", { p0: i + 1 }));
    if (g.start && g.end && g.end < g.start) out.push(tr("ws25.edu.model.147", { p0: i + 1 }));
  });
  return out;
}

/** Plan dashboard filters; keys match private.edu_match (tab/stage/grade/section/course/teacher). */
export type PlanTab = "" | "mine" | "active" | "attention" | "closed";
export const PLAN_TABS: Record<Exclude<PlanTab, "">, string> = {
  get mine() {
    return tr("ws25.edu.model.184");
  },
  get active() {
    return tr("ws25.edu.model.185");
  },
  get attention() {
    return tr("ws25.edu.model.186");
  },
  get closed() {
    return tr("ws25.edu.model.187");
  },
};
export type PlanFilter = EduFilter & {
  tab: PlanTab;
  stage: string;
  grade: string;
  section: string;
  course: string;
  teacher: string;
};
export const EMPTY_PLAN_FILTER: PlanFilter = {
  ...EMPTY_FILTER,
  tab: "active",
  stage: "",
  grade: "",
  section: "",
  course: "",
  teacher: "",
};
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
