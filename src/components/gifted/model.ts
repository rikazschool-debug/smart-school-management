import { t as tr } from "@/i18n";
export type GtTab =
  "board" | "nominations" | "students" | "plans" | "programs" | "works" | "reports";
export type GtSearch = { tab?: GtTab; id?: string };
const TABS: GtTab[] = ["board", "nominations", "students", "plans", "programs", "works", "reports"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function gtSearch(s: Record<string, unknown>): GtSearch {
  const tab = TABS.includes(s["tab"] as GtTab) ? (s["tab"] as GtTab) : undefined;
  const id = typeof s["id"] === "string" && UUID.test(s["id"]) ? s["id"] : undefined;
  return { ...(tab ? { tab } : {}), ...(id ? { id } : {}) };
}
export const GT_DOMAINS: Record<string, string> = {
  get intellectual() {
    return tr("ws25.gift.model.1");
  },
  get academic() {
    return tr("ws25.gift.model.2");
  },
  get scientific() {
    return tr("ws25.gift.model.3");
  },
  get technology() {
    return tr("ws25.gift.model.4");
  },
  get creative() {
    return tr("ws25.gift.model.5");
  },
  get linguistic() {
    return tr("ws25.gift.model.6");
  },
  get artistic() {
    return tr("ws25.gift.model.7");
  },
  get leadership() {
    return tr("ws25.gift.model.8");
  },
  get sports() {
    return tr("ws25.gift.model.9");
  },
  get other() {
    return tr("ws25.gift.model.10");
  },
};
export const GT_SOURCES: Record<string, string> = {
  get teacher() {
    return tr("ws25.gift.model.11");
  },
  get coordinator() {
    return tr("ws25.gift.model.12");
  },
  get competition() {
    return tr("ws25.gift.model.13");
  },
  get family() {
    return tr("ws25.gift.model.14");
  },
  get self() {
    return tr("ws25.gift.model.15");
  },
};
export const GT_STATUS: Record<string, string> = {
  get draft() {
    return tr("ws25.gift.model.16");
  },
  get sent() {
    return tr("ws25.gift.model.17");
  },
  get review() {
    return tr("ws25.gift.model.18");
  },
  get needs_info() {
    return tr("ws25.gift.model.19");
  },
  get approved() {
    return tr("ws25.gift.model.20");
  },
  get rejected() {
    return tr("ws25.gift.model.21");
  },
};
export const GT_TONE: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-secondary",
  review: "bg-accent text-accent-foreground",
  needs_info: "bg-destructive/10 text-destructive",
  approved: "bg-primary/15 text-primary",
  rejected: "bg-muted text-muted-foreground line-through",
};
export type Indicator = {
  domain: string;
  note: string;
  date: string;
  added?: boolean;
};
export type Nomination = {
  id: string;
  no: number;
  student_id: string;
  student: string;
  csmart: string | null;
  grade: string | null;
  section: string | null;
  stage: string | null;
  domains: string[];
  indicators: Indicator[];
  indicator_count: number;
  source: string;
  status: string;
  request_note: string | null;
  decision_reason: string | null;
  nominator: string | null;
  mine: boolean;
  decider: string | null;
  decided_at: string | null;
  rev: number;
  updated_at: string;
  year: string | null;
};
export type GtMe = { coord: boolean; viewer: boolean; nominate: boolean };

/** Mirrors gt_nom_save: sending needs ≥1 domain and every indicator with ≥10 chars and a date not after today. */
export function nomIssues(domains: string[], ind: Indicator[], today: string): string[] {
  const out: string[] = [];
  if (!domains.length) out.push(tr("ws25.gift.model.22"));
  if (!ind.length) out.push(tr("ws25.gift.model.23"));
  ind.forEach((x, i) => {
    if (x.note.trim().length < 10) out.push(tr("ws25.gift.model.24", { p0: i + 1 }));
    if (!x.date) out.push(tr("ws25.gift.model.25", { p0: i + 1 }));
    else if (x.date > today) out.push(tr("ws25.gift.model.26", { p0: i + 1 }));
  });
  return out;
}
/** Mirrors gt_nom_act transitions. */
export function nomActions(status: string): ("review" | "needs_info" | "approve" | "reject")[] {
  if (status === "sent") return ["review", "needs_info", "approve", "reject"];
  if (status === "review") return ["needs_info", "approve", "reject"];
  return [];
}

export const PLAN_STATUS: Record<string, string> = {
  get draft() {
    return tr("ws25.gift.model.16");
  },
  get ready() {
    return tr("ws25.gift.model.27");
  },
  get running() {
    return tr("ws25.gift.model.28");
  },
  get review() {
    return tr("ws25.gift.model.29");
  },
  get closed() {
    return tr("ws25.gift.model.30");
  },
};
export const GOAL_STATUS: Record<string, string> = {
  get open() {
    return tr("ws25.gift.model.31");
  },
  get progress() {
    return tr("ws25.gift.model.32");
  },
  get achieved() {
    return tr("ws25.gift.model.33");
  },
  get not_achieved() {
    return tr("ws25.gift.model.34");
  },
};
export const ACT_TYPES: Record<string, string> = {
  get research() {
    return tr("ws25.gift.model.35");
  },
  get applied() {
    return tr("ws25.gift.model.36");
  },
  get workshop() {
    return tr("ws25.gift.model.37");
  },
  get challenge() {
    return tr("ws25.gift.model.38");
  },
  get enrichment() {
    return tr("ws25.gift.model.39");
  },
  get mentoring() {
    return tr("ws25.gift.model.40");
  },
  get other() {
    return tr("ws25.gift.model.41");
  },
};
export type Goal = {
  text: string;
  criteria: string;
  owner: string;
  due: string;
};
export type Activity = { type: string; title: string };
export type PlanStudent = {
  id: string;
  name: string;
  goal_status: Record<string, { status: string; evidence?: string; on?: string }>;
  acts_done: number[];
  last: string | null;
};
export type Followup = {
  id: string;
  student_id: string;
  on_date: string;
  feedback: string;
  student_note: string | null;
  changes: { goal: number; status: string; evidence?: string }[];
  by: string | null;
};
export type Plan = {
  id: string;
  no: number;
  kind: "individual" | "group";
  title: string;
  domain: string;
  strengths: string | null;
  need: string | null;
  resources: string | null;
  outputs: string | null;
  owner_name: string | null;
  start_date: string | null;
  end_date: string | null;
  goals: Goal[];
  activities: Activity[];
  status: string;
  close_result: string | null;
  rev: number;
  students: PlanStudent[];
  followups: Followup[];
};
export type PlanDraft = Pick<Plan, "kind" | "title" | "domain" | "goals" | "activities"> & {
  need: string;
  owner_name: string;
  start_date: string;
  end_date: string;
  strengths: string;
  resources: string;
  outputs: string;
  students: string[];
};

/** Mirrors private._gt_plan_check (required before ready/running). */
export function planIssues(p: PlanDraft): string[] {
  const o: string[] = [];
  if (p.title.trim().length < 3) o.push(tr("ws25.gift.model.42"));
  if (!p.students.length) o.push(tr("ws25.gift.model.43"));
  if (p.kind === "individual" && p.students.length > 1) o.push(tr("ws25.gift.model.44"));
  if (!p.need.trim()) o.push(tr("ws25.gift.model.45"));
  if (!p.owner_name.trim()) o.push(tr("ws25.gift.model.46"));
  if (!p.start_date || !p.end_date || p.end_date < p.start_date) o.push(tr("ws25.gift.model.47"));
  if (!p.goals.length) o.push(tr("ws25.gift.model.48"));
  if (
    p.goals.some((g) => g.text.trim().length < 5 || !g.criteria.trim() || !g.owner.trim() || !g.due)
  )
    o.push(tr("ws25.gift.model.49"));
  if (!p.activities.length) o.push(tr("ws25.gift.model.50"));
  return o;
}
/** Activities done and goals achieved are reported separately — finishing activities never marks a goal achieved. */
export function planProgress(
  p: Pick<Plan, "goals" | "activities">,
  s: Pick<PlanStudent, "goal_status" | "acts_done">,
) {
  const achieved = Object.values(s.goal_status).filter((g) => g.status === "achieved").length;
  return {
    goals: `${achieved}/${p.goals.length}`,
    acts: `${s.acts_done.length}/${p.activities.length}`,
    achieved,
    actsDone: s.acts_done.length,
  };
}
export function planActions(status: string): { a: string; label: string }[] {
  return (
    (
      {
        draft: [{ a: "ready", label: tr("ws25.gift.model.27") }],
        ready: [
          { a: "start", label: tr("ws25.gift.model.51") },
          { a: "draft", label: tr("ws25.gift.model.52") },
        ],
        running: [
          { a: "review", label: tr("ws25.gift.model.53") },
          { a: "close", label: tr("ws25.gift.model.54") },
        ],
        review: [
          { a: "resume", label: tr("ws25.gift.model.55") },
          { a: "close", label: tr("ws25.gift.model.54") },
        ],
      } as Record<string, { a: string; label: string }[]>
    )[status] ?? []
  );
}

export const PROG_STATUS: Record<string, string> = {
  get draft() {
    return tr("ws25.gift.model.16");
  },
  get open() {
    return tr("ws25.gift.model.56");
  },
  get closed() {
    return tr("ws25.gift.model.57");
  },
  get cancelled() {
    return tr("ws25.gift.model.58");
  },
};
export const PART_LABELS = {
  nom: {
    get nominated() {
      return tr("ws25.gift.model.59");
    },
    get approved() {
      return tr("ws25.gift.model.60");
    },
    get declined() {
      return tr("ws25.gift.model.61");
    },
  },
  reg: {
    get none() {
      return tr("ws25.gift.model.62");
    },
    get registered() {
      return tr("ws25.gift.model.63");
    },
    get withdrawn() {
      return tr("ws25.gift.model.64");
    },
  },
  att: {
    get none() {
      return tr("ws25.gift.model.65");
    },
    get attending() {
      return tr("ws25.gift.model.66");
    },
    get absent() {
      return tr("ws25.gift.model.67");
    },
  },
  done: {
    get none() {
      return tr("ws25.gift.model.65");
    },
    get completed() {
      return tr("ws25.gift.model.68");
    },
    get incomplete() {
      return tr("ws25.gift.model.69");
    },
  },
  consent: {
    get not_needed() {
      return tr("ws25.gift.model.70");
    },
    get pending() {
      return tr("ws25.gift.model.71");
    },
    get granted() {
      return tr("ws25.gift.model.72");
    },
    get refused() {
      return tr("ws25.gift.model.73");
    },
  },
} as const;
export type Participant = {
  student_id: string;
  name: string;
  grade: string | null;
  section: string | null;
  nom: string;
  reg: string;
  att: string;
  done: string;
  consent: string;
  consent_at: string | null;
  ack_at: string | null;
  note: string | null;
  rev: number;
};
export type Program = {
  id: string;
  no: number;
  kind: "school" | "external";
  title: string;
  domain: string;
  organizer: string | null;
  audience: string | null;
  description: string | null;
  owner_name: string | null;
  starts_on: string;
  ends_on: string | null;
  apply_by: string | null;
  seats: number | null;
  needs_consent: boolean;
  source_url: string | null;
  verified_on: string | null;
  status: string;
  rev: number;
  counts: {
    total: number;
    approved: number;
    registered: number;
    attending: number;
    completed: number;
    consent_pending: number;
  };
  participants: Participant[];
};

/** Mirrors gt_part_act registration rule. */
export function canRegister(
  p: Pick<Participant, "nom" | "consent" | "reg">,
  prog: Pick<Program, "status" | "seats" | "counts">,
): string | null {
  if (prog.status !== "open") return tr("ws25.gift.model.74");
  if (p.nom !== "approved") return tr("ws25.gift.model.75");
  if (!["granted", "not_needed"].includes(p.consent)) return tr("ws25.gift.model.76");
  if (prog.seats != null && prog.counts.registered >= prog.seats) return tr("ws25.gift.model.77");
  return null;
}
export type CalItem = {
  date: string;
  label: string;
  kind: "program" | "deadline" | "goal" | "plan_end";
  ref: string;
};
export function calendarItems(
  progs: Pick<Program, "id" | "title" | "starts_on" | "ends_on" | "apply_by" | "status">[],
  plans: Pick<Plan, "id" | "title" | "end_date" | "status" | "goals">[],
): CalItem[] {
  const out: CalItem[] = [];
  for (const p of progs) {
    if (p.status === "cancelled") continue;
    out.push({
      date: p.starts_on,
      label: tr("ws25.gift.model.78", { title: p.title }),
      kind: "program",
      ref: p.id,
    });
    if (p.apply_by)
      out.push({
        date: p.apply_by,
        label: tr("ws25.gift.model.79", { title: p.title }),
        kind: "deadline",
        ref: p.id,
      });
    if (p.ends_on && p.ends_on !== p.starts_on)
      out.push({
        date: p.ends_on,
        label: tr("ws25.gift.model.80", { title: p.title }),
        kind: "program",
        ref: p.id,
      });
  }
  for (const p of plans) {
    if (p.status === "closed") continue;
    if (p.end_date)
      out.push({
        date: p.end_date,
        label: tr("ws25.gift.model.81", { title: p.title }),
        kind: "plan_end",
        ref: p.id,
      });
    p.goals.forEach(
      (g, i) =>
        g.due &&
        out.push({
          date: g.due,
          label: tr("ws25.gift.model.82", { p0: i + 1, title: p.title }),
          kind: "goal",
          ref: p.id,
        }),
    );
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export const WORK_KIND: Record<string, string> = {
  get project() {
    return tr("ws25.gift.model.83");
  },
  get participation() {
    return tr("ws25.gift.model.84");
  },
  get achievement() {
    return tr("ws25.gift.model.85");
  },
};
export const WORK_LEVEL: Record<string, string> = {
  get school() {
    return tr("ws25.gift.model.86");
  },
  get district() {
    return tr("ws25.gift.model.87");
  },
  get region() {
    return tr("ws25.gift.model.88");
  },
  get national() {
    return tr("ws25.gift.model.89");
  },
  get international() {
    return tr("ws25.gift.model.90");
  },
};
export const VERIFY: Record<string, string> = {
  get pending() {
    return tr("ws25.gift.model.91");
  },
  get verified() {
    return tr("ws25.gift.model.92");
  },
  get rejected() {
    return tr("ws25.gift.model.93");
  },
};
export type Work = {
  id: string;
  no: number;
  kind: string;
  title: string;
  domain: string;
  description: string | null;
  supervisor: string | null;
  stages: { title: string; done?: boolean }[];
  outputs: string | null;
  event_name: string | null;
  organizer: string | null;
  event_date: string | null;
  level: string | null;
  result: string | null;
  program_id: string | null;
  program: string | null;
  links: { title: string; url: string }[];
  verify: string;
  verify_note: string | null;
  verifier: string | null;
  verified_at: string | null;
  by: string | null;
  rev: number;
  members: { student_id: string; name: string; role: string | null }[];
  files: {
    id: string;
    name: string;
    mime: string;
    path: string;
    title: string | null;
  }[];
};

/** Group achievements count once; per-student counts are a separate figure. */
export function workStats(ws: Pick<Work, "kind" | "verify" | "members">[]) {
  const ach = ws.filter((w) => w.kind === "achievement");
  return {
    achievements: ach.length,
    verified: ach.filter((w) => w.verify === "verified").length,
    participations: ws.filter((w) => w.kind === "participation").length,
    projects: ws.filter((w) => w.kind === "project").length,
    students: new Set(ach.flatMap((w) => w.members.map((m) => m.student_id))).size,
  };
}

// ---- Stage 5: board, reports, family ----
export type GtStudentRow = {
  id: string;
  name: string;
  csmart: string | null;
  grade: string | null;
  section: string | null;
  stage: string | null;
  domains: string[];
  care: string;
  last: string | null;
};
export const CARE_LABEL: Record<string, string> = {
  get nominated() {
    return tr("ws25.gift.model.94");
  },
  get approved() {
    return tr("ws25.gift.model.95");
  },
  get active() {
    return tr("ws25.gift.model.96");
  },
};
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

/** Board figures. Every student is counted once per figure; follow-up is due when a running plan has no follow-up for `gap` days. */
export function boardStats(
  plans: Pick<Plan, "status" | "start_date" | "students">[],
  progs: Pick<Program, "status" | "starts_on" | "apply_by">[],
  works: Pick<Work, "kind" | "verify" | "members">[],
  today: string,
  gap = 14,
) {
  const live = plans.filter((p) => p.status === "running" || p.status === "review");
  const inPlan = new Set(live.flatMap((p) => p.students.map((s) => s.id)));
  const due = new Set<string>();
  for (const p of live.filter((x) => x.status === "running"))
    for (const s of p.students) {
      const ref = s.last ?? p.start_date ?? today;
      if (ref <= addDays(today, -gap)) due.add(s.id);
    }
  const soon = addDays(today, gap);
  const near = progs.filter(
    (p) =>
      p.status === "open" && [p.apply_by, p.starts_on].some((d) => !!d && d >= today && d <= soon),
  ).length;
  const ver = works.filter((w) => w.verify === "verified");
  return {
    inPlan: inPlan.size,
    dueFollow: due.size,
    dueIds: [...due],
    near,
    participations: ver.filter((w) => w.kind === "participation").length,
    achievements: ver.filter((w) => w.kind === "achievement").length,
  };
}

/** Owner shown on the board = owner_name of the student's latest live plan. */
export function ownerOf(
  plans: Pick<Plan, "status" | "owner_name" | "start_date" | "students">[],
  sid: string,
): string | null {
  const p = plans
    .filter(
      (x) =>
        ["running", "review", "ready"].includes(x.status) && x.students.some((s) => s.id === sid),
    )
    .sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""))[0];
  return p?.owner_name ?? null;
}

export type ReportId =
  "inventory" | "plans" | "programs" | "attendance" | "participations" | "achievements";
export const REPORTS: Record<ReportId, { title: string; def: string }> = {
  inventory: {
    get title() {
      return tr("ws25.gift.model.97");
    },
    get def() {
      return tr("ws25.gift.model.98");
    },
  },
  plans: {
    get title() {
      return tr("ws25.gift.model.99");
    },
    get def() {
      return tr("ws25.gift.model.100");
    },
  },
  programs: {
    get title() {
      return tr("ws25.gift.model.101");
    },
    get def() {
      return tr("ws25.gift.model.102");
    },
  },
  attendance: {
    get title() {
      return tr("ws25.gift.model.103");
    },
    get def() {
      return tr("ws25.gift.model.104");
    },
  },
  participations: {
    get title() {
      return tr("ws25.gift.model.105");
    },
    get def() {
      return tr("ws25.gift.model.106");
    },
  },
  achievements: {
    get title() {
      return tr("ws25.gift.model.107");
    },
    get def() {
      return tr("ws25.gift.model.108");
    },
  },
};
type Cell = string | number;
export function buildReport(
  id: ReportId,
  d: {
    students: GtStudentRow[];
    plans: Plan[];
    progs: Program[];
    works: Work[];
  },
): { headers: string[]; rows: Cell[][]; summary: string } {
  const dom = (k: string) => GT_DOMAINS[k] ?? k;
  if (id === "inventory")
    return {
      headers: [
        tr("ws25.gift.model.109"),
        "C‑Smart",
        tr("ws25.gift.model.110"),
        tr("ws25.gift.model.111"),
        tr("ws25.gift.model.112"),
        tr("ws25.gift.model.113"),
        tr("ws25.gift.model.114"),
        tr("ws25.gift.model.115"),
      ],
      rows: d.students.map((s) => [
        s.name,
        s.csmart ?? "",
        s.stage ?? "",
        s.grade ?? "",
        s.section ?? "",
        s.domains.map(dom).join(tr("ws25.gift.model.116")),
        CARE_LABEL[s.care] ?? s.care,
        s.last ?? "",
      ]),
      summary: tr("ws25.gift.model.117", {
        size: new Set(d.students.map((s) => s.id)).size,
      }),
    };
  if (id === "plans")
    return {
      headers: [
        tr("ws25.gift.model.118"),
        tr("ws25.gift.model.119"),
        tr("ws25.gift.model.120"),
        tr("ws25.gift.model.121"),
        tr("ws25.gift.model.122"),
        tr("ws25.gift.model.123"),
        tr("ws25.gift.model.124"),
        tr("ws25.gift.model.125"),
        tr("ws25.gift.model.126"),
        tr("ws25.gift.model.127"),
      ],
      rows: d.plans.map((p) => [
        p.title,
        p.kind === "group" ? tr("ws25.gift.model.128") : tr("ws25.gift.model.129"),
        dom(p.domain),
        PLAN_STATUS[p.status] ?? p.status,
        p.owner_name ?? "",
        p.students.length,
        p.goals.length * p.students.length,
        p.students.reduce((n, s) => n + planProgress(p, s).achieved, 0),
        p.activities.length * p.students.length,
        p.students.reduce((n, s) => n + s.acts_done.length, 0),
      ]),
      summary: tr("ws25.gift.model.130", {
        length: d.plans.length,
        size: new Set(d.plans.flatMap((p) => p.students.map((s) => s.id))).size,
      }),
    };
  if (id === "programs")
    return {
      headers: [
        tr("ws25.gift.model.131"),
        tr("ws25.gift.model.119"),
        tr("ws25.gift.model.132"),
        tr("ws25.gift.model.133"),
        tr("ws25.gift.model.121"),
        tr("ws25.gift.model.134"),
        tr("ws25.gift.model.135"),
        tr("ws25.gift.model.136"),
        tr("ws25.gift.model.137"),
        tr("ws25.gift.model.138"),
        tr("ws25.gift.model.139"),
      ],
      rows: d.progs.map((p) => [
        p.title,
        p.kind === "external" ? tr("ws25.gift.model.140") : tr("ws25.gift.model.86"),
        p.organizer ?? "",
        p.starts_on,
        PROG_STATUS[p.status] ?? p.status,
        p.seats ?? "",
        p.counts.approved,
        p.counts.registered,
        p.counts.attending,
        p.counts.completed,
        p.counts.consent_pending,
      ]),
      summary: tr("ws25.gift.model.141", { length: d.progs.length }),
    };
  if (id === "attendance") {
    const rows = d.progs.flatMap((p) =>
      (p.participants ?? []).map(
        (s) =>
          [
            p.title,
            s.name,
            s.grade ?? "",
            s.section ?? "",
            PART_LABELS.nom[s.nom as keyof typeof PART_LABELS.nom] ?? s.nom,
            PART_LABELS.reg[s.reg as keyof typeof PART_LABELS.reg] ?? s.reg,
            PART_LABELS.att[s.att as keyof typeof PART_LABELS.att] ?? s.att,
            PART_LABELS.done[s.done as keyof typeof PART_LABELS.done] ?? s.done,
            PART_LABELS.consent[s.consent as keyof typeof PART_LABELS.consent] ?? s.consent,
          ] as Cell[],
      ),
    );
    return {
      headers: [
        tr("ws25.gift.model.131"),
        tr("ws25.gift.model.109"),
        tr("ws25.gift.model.111"),
        tr("ws25.gift.model.112"),
        tr("ws25.gift.model.142"),
        tr("ws25.gift.model.143"),
        tr("ws25.gift.model.144"),
        tr("ws25.gift.model.145"),
        tr("ws25.gift.model.146"),
      ],
      rows,
      summary: tr("ws25.gift.model.147", { length: rows.length }),
    };
  }
  const kind = id === "participations" ? "participation" : "achievement";
  const ws = d.works.filter((w) => w.kind === kind && w.verify === "verified");
  return {
    headers: [
      tr("ws25.gift.model.148"),
      tr("ws25.gift.model.149"),
      tr("ws25.gift.model.132"),
      tr("ws25.gift.model.150"),
      ...(kind === "achievement" ? [tr("ws25.gift.model.151"), tr("ws25.gift.model.152")] : []),
      tr("ws25.gift.model.123"),
      tr("ws25.gift.model.153"),
    ],
    rows: ws.map((w) => [
      w.title,
      w.event_name ?? "",
      w.organizer ?? "",
      w.event_date ?? "",
      ...(kind === "achievement" ? [WORK_LEVEL[w.level ?? ""] ?? "", w.result ?? ""] : []),
      w.members.map((m) => m.name).join(tr("ws25.gift.model.116")),
      w.members.length > 1 ? tr("ws25.gift.model.154") : tr("ws25.gift.model.155"),
    ]),
    summary: tr("ws25.gift.model.156", {
      length: ws.length,
      p1: kind === "achievement" ? tr("ws25.gift.model.85") : tr("ws25.gift.model.84"),
      size: new Set(ws.flatMap((w) => w.members.map((m) => m.student_id))).size,
    }),
  };
}

export type FamilyFile = {
  viewer: "student" | "guardian";
  domains: string[];
  can_send: boolean;
  plans: {
    id: string;
    title: string;
    kind: string;
    domain: string;
    status: string;
    start_date: string | null;
    end_date: string | null;
    owner_name: string | null;
    goals: { text: string; due: string; status: string }[];
    activities: { title: string; type: string; done: boolean }[];
    close_result: string | null;
  }[];
  programs: {
    id: string;
    title: string;
    kind: string;
    organizer: string | null;
    starts_on: string;
    ends_on: string | null;
    apply_by: string | null;
    status: string;
    needs_consent: boolean;
    source_url: string | null;
    verified_on: string | null;
    reg: string;
    att: string;
    done: string;
    consent: string;
    consent_at: string | null;
    ack_at: string | null;
  }[];
  works: {
    id: string;
    kind: string;
    title: string;
    domain: string;
    event_name: string | null;
    organizer: string | null;
    event_date: string | null;
    level: string | null;
    result: string | null;
    role: string | null;
    group: boolean;
  }[];
  notes: {
    id: string;
    kind: string;
    body: string;
    url: string | null;
    by_role: string;
    status: string;
    review_note: string | null;
    at: string;
  }[];
};
export const NOTE_STATUS: Record<string, string> = {
  get pending() {
    return tr("ws25.gift.model.157");
  },
  get accepted() {
    return tr("ws25.gift.model.158");
  },
  get rejected() {
    return tr("ws25.gift.model.159");
  },
};
/** Mirrors gt_family_note validation. */
export function familyNoteIssues(kind: string, body: string, url: string): string[] {
  const o: string[] = [];
  const b = body.trim();
  if (b.length < 10 || b.length > 2000) o.push(tr("ws25.gift.model.160"));
  if (kind === "evidence" && !/^https:\/\//.test(url.trim())) o.push(tr("ws25.gift.model.161"));
  else if (url.trim() && !/^https:\/\//.test(url.trim())) o.push(tr("ws25.gift.model.162"));
  return o;
}
/** Guardian may decide consent only when needed, still pending/decided-not-registered, and program open. */
export function consentOpen(
  p: Pick<FamilyFile["programs"][number], "needs_consent" | "status" | "reg">,
) {
  return p.needs_consent && p.status === "open" && p.reg !== "registered";
}
