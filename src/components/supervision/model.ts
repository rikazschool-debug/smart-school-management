import { tr } from "@/i18n";
import { lc } from "@/i18n/ws19-locale";
import { lz } from "@/i18n/lazy";
// Educational supervision (sv_*) — shared client model. missingFields mirrors private._sv_missing on the server.
export type FieldType =
  | "text"
  | "textarea"
  | "date"
  | "datetime"
  | "number"
  | "select"
  | "goals"
  | "actions"
  | "recs"
  | "list"
  | "indicators"
  | "checks"
  | "table"
  | "participation"
  | "signature";
export type SvField = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  when?: { field: string; eq?: string; in?: string[] };
  help?: string;
  example?: string;
  items?: {
    code: string;
    label: string;
    look_for?: string;
    group?: string;
    weight?: number;
  }[];
  notes?: boolean;
  total?: boolean;
  score_mode?: "points";
  other?: boolean;
  other_label?: string;
  columns?: string[];
  rows?: number;
  cols?: number;
  levels?: string[];
  level_desc?: Record<string, string>;
  evidence?: "required" | "optional";
  private?: boolean;
};
export type SvSpec = {
  sections: { title: string; fields: SvField[] }[];
  teacher?: boolean;
  ack?: boolean;
  embedded?: boolean;
  create?: string[];
  approve?: string;
  autofill?: string[];
  sv3_plan?: boolean;
  steps?: boolean;
  print?: { section_breaks?: boolean; layout?: string };
};
export type SvRef = {
  kind: "saudi" | "intl" | "internal";
  issuer: string;
  title: string;
  version: string;
  url?: string;
  checked_on: string;
  use: string;
  limits: string;
};
export type SvSource = {
  type: "official" | "internal";
  issuer?: string;
  title?: string;
  version?: string;
  url?: string;
  checked_on?: string;
  limits?: string;
  note?: string;
  refs?: SvRef[];
};
export type SvForm = {
  access_school_ids?: string[] | null;
  id: string;
  org_id: string | null;
  school_id: string | null;
  school?: string | null;
  key: string;
  version: number;
  title: string;
  purpose: string;
  kind: string;
  source: SvSource;
  spec: SvSpec;
  roles: Record<string, string>;
  acceptance: string;
  outputs: string;
  status: "draft" | "review" | "published" | "archived";
  rev: number;
  creator: string;
  publisher: string | null;
  published_at: string | null;
  return_reason: string | null;
  can_edit: boolean;
  can_publish: boolean;
  created_by: string | null;
  is_template?: boolean;
  usable?: boolean;
  can_adopt?: boolean;
  adopter?: string | null;
  adopted_at?: string | null;
  based_on?: string | null;
};
export type SvSchool = {
  id: string;
  name: string;
  principal: boolean;
  can_assign: boolean;
  supervisor: boolean;
  teacher: boolean;
  dept_head: boolean;
  approver: boolean;
};
export type SvMe = {
  owner: boolean;
  forms_admin: boolean;
  schools: SvSchool[];
  live: {
    id: string;
    school_id: string;
    teacher_ids: string[];
    ends_at: string;
  }[];
  now: string;
};
export type Named = { id: string; name: string };
export type SvAssignment = {
  id: string;
  school_id: string;
  school: string;
  supervisor_id: string;
  supervisor: string;
  teacher_ids: string[];
  course_ids: string[];
  subject_ids: string[];
  teachers: Named[];
  courses: Named[];
  subjects: Named[];
  starts_at: string;
  ends_at: string;
  reason: string;
  cancel_reason: string | null;
  state: "current" | "future" | "ended" | "cancelled";
  rev: number;
  created_by_name: string;
  updated_by_name: string;
  can_manage: boolean;
  handover: number;
};
export type SvRecordStatus = "draft" | "submitted" | "needs_info" | "approved";
export type SvRecord = {
  id: string;
  school_id: string;
  school: string;
  form_key: string;
  form_version: number;
  title: string;
  author: string;
  author_id: string;
  handler: string | null;
  teacher: string | null;
  teacher_id: string | null;
  status: SvRecordStatus;
  needs_reason: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  approver: string | null;
  teacher_ack_at: string | null;
  teacher_comment: string | null;
  teacher_comment_at: string | null;
  rev: number;
  updated_at: string;
  can_work: boolean;
  can_approve: boolean;
  can_reopen: boolean;
  is_teacher: boolean;
  needs_handover: boolean;
  assignment_id: string | null;
};
export type SvRecordFull = SvRecord & {
  can_review?: boolean;
  data: Record<string, unknown>;
  form_snapshot: {
    title: string;
    purpose: string;
    spec: SvSpec;
    source: SvSource;
    acceptance: string;
  };
  missing: string[];
  private_hidden?: boolean;
  events: {
    action: string;
    actor: string;
    at: string;
    details: Record<string, unknown> | null;
  }[];
};
export type SvDelegation = {
  id: string;
  kind: "assign" | "forms" | "approve" | "read";
  school_id: string | null;
  school: string | null;
  delegate: string;
  granter?: string;
  form_key: string | null;
  record_id: string | null;
  assignment_id: string | null;
  starts_at: string;
  ends_at: string;
  reason: string;
  revoked_at: string | null;
  live: boolean;
};

export const REC_STATUS: Record<SvRecordStatus, string> = lz(() => ({
  draft: tr("ws19.model.1"),
  submitted: tr("ws19.model.2"),
  needs_info: tr("ws19.model.3"),
  approved: tr("ws19.model.4"),
}));
export const ASG_STATE: Record<SvAssignment["state"], string> = lz(() => ({
  current: tr("ws19.model.5"),
  future: tr("ws19.model.6"),
  ended: tr("ws19.model.7"),
  cancelled: tr("ws19.model.8"),
}));
export const FORM_STATUS: Record<SvForm["status"], string> = lz(() => ({
  draft: tr("ws19.model.1"),
  review: tr("ws19.model.9"),
  published: tr("ws19.model.10"),
  archived: tr("ws19.model.11"),
}));
export const DELEG_KIND: Record<SvDelegation["kind"], string> = lz(() => ({
  assign: tr("ws19.model.12"),
  forms: tr("ws19.model.13"),
  approve: tr("ws19.model.14"),
  read: tr("ws19.model.15"),
}));
export const ACTION_LABEL: Record<string, string> = lz(() => ({
  create: tr("ws19.model.16"),
  save: tr("ws19.model.17"),
  update: tr("ws19.model.18"),
  submit: tr("ws19.model.19"),
  request_info: tr("ws19.model.20"),
  approve: tr("ws19.model.21"),
  reopen: tr("ws19.model.22"),
  ack: tr("ws19.model.23"),
  comment: tr("ws19.model.24"),
  handover: tr("ws19.model.25"),
  end: tr("ws19.model.26"),
  cancel: tr("ws19.model.27"),
  grant: tr("ws19.model.28"),
  revoke: tr("ws19.model.27"),
  draft: tr("ws19.model.29"),
  review: tr("ws19.model.30"),
  return: tr("ws19.model.31"),
  publish: tr("ws19.model.32"),
  archive: tr("ws19.model.33"),
  adopt: tr("ws19.model.34"),
}));
export const NL = "nl",
  NA = "na";
/** Weighted total of numeric levels (skips «لم يُلاحظ»/«لا ينطبق» and unrated items). Mirrors nothing on the server: display only. */
export function indicatorTotal(
  f: SvField,
  v: unknown,
): { got: number; max: number; rated: number } {
  const m = (v ?? {}) as Record<string, { level?: string }>;
  const top = Math.max(0, ...(f.levels ?? []).map(Number).filter((n) => Number.isFinite(n)));
  let got = 0,
    max = 0,
    rated = 0;
  for (const it of f.items ?? []) {
    const n = Number(m[it.code]?.level);
    if (!m[it.code]?.level || !Number.isFinite(n)) continue;
    const w = it.weight ?? 1;
    got += f.score_mode === "points" ? n : n * w;
    max += (f.score_mode === "points" ? 1 : top) * w;
    rated++;
  }
  return {
    got: Math.round(got * 100) / 100,
    max: Math.round(max * 100) / 100,
    rated,
  };
}

const blank = (v: unknown) =>
  v === null ||
  v === undefined ||
  (typeof v === "string"
    ? v.trim() === ""
    : typeof v === "object"
      ? false
      : String(v).trim() === "");
const s = (v: unknown) =>
  typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v);
export function shown(f: SvField, data: Record<string, unknown>): boolean {
  if (!f.when) return true;
  const v = s(data[f.when.field]);
  return f.when.in ? f.when.in.includes(v) : v === (f.when.eq ?? "");
}
/** Missing required/conditional items, in server order and wording (private._sv_missing). Drafts may be incomplete; this gates submit. */
export function missingFields(spec: SvSpec, data: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const sec of spec.sections ?? [])
    for (const f of sec.fields ?? []) {
      if (!shown(f, data) || !f.required) continue;
      const v = data[f.key];
      const arr = Array.isArray(v) ? (v as Record<string, unknown>[]) : null;
      if (f.type === "goals") {
        if (!arr?.length) out.push(f.label);
        else
          arr.forEach((it, i) => {
            if (spec.sv3_plan) {
              if (!s(it["goal"]) || !s(it["indicator"]) || !s(it["owner"]) || !s(it["due"]))
                out.push(
                  tr("ws19.model.35", {
                    label: String(f.label),
                    p: String(i + 1),
                  }),
                );
            } else if (
              !s(it["goal"]) ||
              !s(it["indicator"]) ||
              !s(it["baseline"]) ||
              !s(it["target"])
            )
              out.push(
                tr("ws19.model.36", {
                  label: String(f.label),
                  p: String(i + 1),
                }),
              );
          });
      } else if (f.type === "actions") {
        if (!arr?.length) out.push(f.label);
        else
          arr.forEach((it, i) => {
            if (!s(it["action"]) || !s(it["owner"]) || !s(it["due"]) || !s(it["evidence"]))
              out.push(
                tr("ws19.model.37", {
                  label: String(f.label),
                  p: String(i + 1),
                }),
              );
          });
      } else if (f.type === "recs") {
        if (!arr?.length) out.push(f.label);
        else
          arr.forEach((it, i) => {
            if (!s(it["text"]) || !s(it["follow_due"]))
              out.push(
                tr("ws19.model.38", {
                  label: String(f.label),
                  p: String(i + 1),
                }),
              );
          });
      } else if (f.type === "list") {
        if (!Array.isArray(v) || !(v as unknown[]).some((x) => s(x) !== "")) out.push(f.label);
      } else if (f.type === "indicators") {
        const m = (v ?? {}) as Record<string, { level?: string; state?: string; reason?: string }>;
        for (const it of f.items ?? []) {
          const e = m[it.code];
          if (!e || (!s(e.level) && e.state !== NL && e.state !== NA))
            out.push(`${f.label}: ${it.label}`);
          else if (e.state === NA && !s(e.reason))
            out.push(
              tr("ws19.model.39", {
                label: String(f.label),
                label2: String(it.label),
              }),
            );
        }
      } else if (f.type === "checks") {
        const c = (v ?? {}) as { picked?: unknown[]; other?: string };
        if (!(Array.isArray(c.picked) && c.picked.length) && !s(c.other)) out.push(f.label);
      } else if (f.type === "table") {
        if (!arr?.some((r) => Object.values(r).some((x) => s(x) !== ""))) out.push(f.label);
      } else if (f.type === "participation") {
        const c = (v ?? {}) as { cells?: unknown[] };
        if (!(Array.isArray(c.cells) && c.cells.some((n) => Number(n) > 0))) out.push(f.label);
      } else if (f.type === "signature") {
        if (!s((v as { name?: string } | undefined)?.name)) out.push(f.label);
      } else if (blank(v)) out.push(f.label);
    }
  // linked observation per indicator item (server: tail of private._sv_missing) — independent of «required»
  for (const sec of spec.sections ?? [])
    for (const f of sec.fields ?? []) {
      if (f.type !== "indicators" || f.evidence !== "required" || !shown(f, data)) continue;
      const m = (data[f.key] ?? {}) as Record<string, { level?: string; evidence?: string }>;
      for (const it of f.items ?? []) {
        const e = m[it.code];
        if (e && typeof e === "object" && s(e.level) && !s(e.evidence))
          out.push(
            tr("ws19.model.40", {
              label: String(f.label),
              label2: String(it.label),
            }),
          );
      }
    }
  return out;
}

/** Which create roles the caller holds in a school, matching sv_rec_save. */
export function canCreate(spec: SvSpec, sc: SvSchool | undefined): boolean {
  if (!sc || spec.embedded) return false;
  const r = spec.create ?? [];
  return (
    (r.includes("supervisor") && sc.supervisor) ||
    (r.includes("principal") && sc.principal) ||
    (r.includes("teacher") && sc.teacher) ||
    (r.includes("dept_head") && sc.dept_head)
  );
}

/** Riyadh is UTC+3 all year (no DST). datetime-local values are shown and entered in Riyadh time. */
export function toRiyadhInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 3 * 3600_000);
  return d.toISOString().slice(0, 16);
}
export function fromRiyadhInput(v: string): string | null {
  return v ? new Date(`${v}:00+03:00`).toISOString() : null;
}
export function riyadhText(iso: string | null | undefined): string {
  if (!iso) return "—";
  return (
    new Intl.DateTimeFormat(lc("ar-SA-u-ca-gregory-nu-latn"), {
      timeZone: "Asia/Riyadh",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso)) + tr("ws19.model.41")
  );
}
export type SvTab =
  "records" | "assign" | "forms" | "deleg" | "work" | "pd" | "outcomes" | "resources" | "help";
export type SvSearch = {
  tab?: SvTab;
  id?: string;
  view?: "plans" | "visits" | "weekly";
  pd?: "teachers" | "devplans" | "programs";
  lo?: "measures" | "compare" | "mastery" | "actions" | "documents";
  rs?: "library" | "manage" | "portfolio" | "dashboard";
  use?: string;
};
export function svSearch(raw: Record<string, unknown>): SvSearch {
  const tab = [
    "records",
    "assign",
    "forms",
    "deleg",
    "work",
    "pd",
    "outcomes",
    "resources",
    "help",
  ].includes(String(raw["tab"]))
    ? (raw["tab"] as SvTab)
    : undefined;
  const id =
    typeof raw["id"] === "string" && /^[0-9a-f-]{36}$/i.test(raw["id"]) ? raw["id"] : undefined;
  const view =
    raw["view"] === "plans" || raw["view"] === "visits" || raw["view"] === "weekly"
      ? raw["view"]
      : undefined;
  const pd =
    raw["pd"] === "teachers" || raw["pd"] === "devplans" || raw["pd"] === "programs"
      ? raw["pd"]
      : undefined;
  const lo =
    raw["lo"] === "measures" ||
    raw["lo"] === "compare" ||
    raw["lo"] === "mastery" ||
    raw["lo"] === "actions" ||
    raw["lo"] === "documents"
      ? raw["lo"]
      : undefined;
  const rs =
    raw["rs"] === "library" ||
    raw["rs"] === "manage" ||
    raw["rs"] === "portfolio" ||
    raw["rs"] === "dashboard"
      ? raw["rs"]
      : undefined;
  const use =
    typeof raw["use"] === "string" && /^[a-z][a-z0-9_]{0,39}$/.test(raw["use"])
      ? raw["use"]
      : undefined;
  return {
    ...(use ? { use } : {}),
    ...(rs ? { rs } : {}),
    ...(tab ? { tab } : {}),
    ...(id ? { id } : {}),
    ...(view ? { view } : {}),
    ...(pd ? { pd } : {}),
    ...(lo ? { lo } : {}),
  };
}
