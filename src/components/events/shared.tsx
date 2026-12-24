// Events (evt_*): every rule lives in SQL RPCs; these are display mirrors only.
import { useQuery } from "@tanstack/react-query";
import { rpc } from "@/components/hr/shared";
import {
  Pill,
  EXEC_STATUS,
  MEETING_STATUS,
  TASK_STATUS,
  dayName as adminDayName,
} from "@/components/admin/shared";
import { tr, localeOf, getLang } from "@/i18n";
import { lazyT } from "@/i18n/ws27";

export type Kind = "trip" | "general" | "course";
export type KindCaps = Record<string, boolean>;
export type EvtCaps = {
  owner: boolean;
  delegated: number;
  family: boolean;
  tpl_view: boolean;
  schools: {
    id: string;
    name: string;
    trip: KindCaps;
    general: KindCaps;
    course: KindCaps;
  }[];
};
export type AppCounts = {
  total: number;
  new: number;
  review: number;
  info_needed: number;
  accepted: number;
  rejected: number;
  cancelled: number;
};
export type EvtRow = {
  id: string;
  rev: number;
  kind: Kind;
  title: string;
  school_id: string;
  school: string;
  category: string | null;
  status: string;
  reg_open: boolean;
  reg_state: string;
  audience: "internal" | "external" | "both";
  capacity: number | null;
  location: string | null;
  mode: string;
  first_at: string | null;
  last_at: string | null;
  sessions: number;
  apps: AppCounts;
  consents: { approved: number; declined: number } | null;
  updated_at: string;
};
export type Session = {
  id?: string;
  seq?: number;
  title: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
};
export type EvtItem = EvtRow & {
  org_id: string;
  description: string | null;
  trainer: string | null;
  target: { all?: boolean; sections?: string[]; grades?: string[] };
  reg_opens: string | null;
  reg_closes: string | null;
  conditions: string | null;
  cancel_reason: string | null;
  consent_required: boolean;
  consent_deadline: string | null;
  need_emergency: boolean;
  need_medical: boolean;
  link_active: boolean;
  token: string | null;
  published_at: string | null;
  created_by: string;
  created_at: string;
  caps: Record<string, boolean>;
  form_version: number;
  targets: number | null;
  session_list: Session[];
  staff: { user_id: string; name: string; caps: string[] }[] | null;
  log: {
    action: string;
    at: string;
    by: string | null;
    details: Record<string, unknown>;
  }[];
  extra: Answers;
  extra_fields: Field[];
  core_labels: CoreLabels;
  tpl: TplLinkInfo;
  apply_tpl: TplLinkInfo | null;
};
export type CoreLabels = Record<string, { label?: string; help?: string }>;
export type TplLinkInfo = {
  version: number;
  latest: number;
  source: "group" | "school" | "default";
  outdated: boolean;
};
export type TplKind = Kind | "apply";
export const TPL_KIND: Record<TplKind, [string, string]> = lazyT(() => ({
  trip: [tr("w27.1048"), tr("w27.1049")],
  general: [tr("w27.1050"), tr("w27.1051")],
  course: [tr("w27.1052"), tr("w27.1053")],
  apply: [tr("w27.1054"), tr("w27.1055")],
}));
export const TPL_SOURCE: Record<string, string> = lazyT(() => ({
  group: tr("w27.1056"),
  school: tr("w27.1057"),
  default: tr("w27.1058"),
}));

export type FieldKind =
  | "section"
  | "text"
  | "textarea"
  | "number"
  | "date"
  | "phone"
  | "email"
  | "select"
  | "multi"
  | "checkbox"
  | "file";
export type Field = {
  id: string;
  kind: FieldKind;
  label: string;
  help?: string | undefined;
  placeholder?: string | undefined;
  required?: boolean | undefined;
  audience?: "all" | "internal" | "external" | undefined;
  options?: string[] | undefined;
  role?: "name" | "phone" | "email" | "birth_date" | "guardian_name" | undefined;
  min?: number | undefined;
  max?: number | undefined;
  maxlen?: number | undefined;
  accept?: ("pdf" | "image" | "doc" | "sheet")[] | undefined;
  max_mb?: number | undefined;
  max_files?: number | undefined;
};
export type Answers = Record<string, string | boolean | string[]>;

export const KIND: Record<Kind, string> = lazyT(() => ({
  trip: tr("w27.1059"),
  general: tr("w27.1060"),
  course: tr("w27.0710"),
}));
export const KIND_PLURAL: Record<Kind, string> = lazyT(() => ({
  trip: tr("w27.0164"),
  general: tr("w27.0165"),
  course: tr("w27.0166"),
}));
export const ITEM_STATUS: Record<string, [string, "muted" | "warn" | "ok" | "bad"]> = lazyT(() => ({
  draft: [tr("w27.0064"), "muted"],
  published: [tr("w27.0198"), "ok"],
  cancelled: [tr("w27.0200"), "bad"],
  completed: [tr("w27.0199"), "muted"],
  archived: [tr("w27.0201"), "muted"],
}));
export const REG_STATE: Record<string, string> = lazyT(() => ({
  open: tr("w27.1061"),
  closed: tr("w27.1062"),
  not_yet: tr("w27.1063"),
  ended: tr("w27.1064"),
  no_form: tr("w27.1065"),
  draft: tr("w27.0064"),
  cancelled: tr("w27.0200"),
}));
export const APP_STATUS: Record<string, [string, "muted" | "warn" | "ok" | "bad"]> = lazyT(() => ({
  new: [tr("w27.1066"), "warn"],
  review: [tr("w27.1067"), "warn"],
  info_needed: [tr("w27.1068"), "warn"],
  accepted: [tr("w27.0211"), "ok"],
  rejected: [tr("w27.0212"), "bad"],
  cancelled: [tr("w27.1069"), "muted"],
}));
export const AUDIENCE: Record<string, string> = lazyT(() => ({
  internal: tr("w27.1070"),
  external: tr("w27.1071"),
  both: tr("w27.1072"),
}));
export const MODE: Record<string, string> = lazyT(() => ({
  in_person: tr("w27.0728"),
  online: tr("w27.1073"),
  hybrid: tr("w27.1074"),
}));
export const ATT: Record<string, string> = lazyT(() => ({
  present: tr("w27.0384"),
  late: tr("w27.0386"),
  absent: tr("w27.0385"),
  excused: tr("w27.1075"),
}));
export const CATEGORY: Record<string, string> = lazyT(() => ({
  internal: tr("w27.0919"),
  external: tr("w27.0920"),
}));
export const SOURCE: Record<string, string> = lazyT(() => ({
  link: tr("w27.0873"),
  account: tr("w27.1076"),
  target: tr("w27.1077"),
}));
export const FIELD_KIND: Record<FieldKind, string> = lazyT(() => ({
  section: tr("w27.1078"),
  text: tr("w27.1079"),
  textarea: tr("w27.1080"),
  number: tr("w27.0694"),
  date: tr("w27.1081"),
  phone: tr("w27.1082"),
  email: tr("w27.1083"),
  select: tr("w27.1084"),
  multi: tr("w27.1085"),
  checkbox: tr("w27.1086"),
  file: tr("w27.1087"),
}));
export const ROLE: Record<string, string> = lazyT(() => ({
  name: tr("w27.1088"),
  phone: tr("w27.1089"),
  email: tr("w27.1090"),
  birth_date: tr("w27.1091"),
  guardian_name: tr("w27.1092"),
}));
export const STAFF_CAPS: Record<string, string> = lazyT(() => ({
  edit: tr("w27.1093"),
  apps: tr("w27.1094"),
  decide: tr("w27.1095"),
  attend: tr("w27.1096"),
}));
export const LOG: Record<string, string> = lazyT(() => ({
  create: tr("w27.1097"),
  edit: tr("w27.1098"),
  publish: tr("w27.0099"),
  open_reg: tr("w27.0865"),
  close_reg: tr("w27.0864"),
  cancel: tr("w27.0246"),
  complete: tr("w27.0867"),
  archive: tr("w27.0870"),
  link_enable: tr("w27.0880"),
  link_disable: tr("w27.0879"),
  link_renew: tr("w27.1099"),
  staff_set: tr("w27.1100"),
  staff_remove: tr("w27.1101"),
  form_publish: tr("w27.1102"),
  form_copy: tr("w27.1103"),
  consent: tr("w27.1104"),
  attend: tr("w27.1105"),
  submit: tr("w27.1106"),
  review: tr("w27.0932"),
  info: tr("w27.0935"),
  accept: tr("w27.0937"),
  reject: tr("w27.0538"),
  reconsider: tr("w27.1107"),
  reason: tr("w27.1108"),
  notify: tr("w27.1109"),
  withdraw: tr("w27.1110"),
  complete_info: tr("w27.1111"),
  file: tr("w27.0748"),
  file_remove: tr("w27.1112"),
  consent_reset: tr("w27.1113"),
  form_from_tpl: tr("w27.1114"),
  tpl_update: tr("w27.1115"),
}));

/** Ready-made fields the editor can add and then customize. */
export const SUGGESTED: Field[] = lazyT(() => [
  {
    id: "participant_name",
    kind: "text",
    label: tr("w27.1116"),
    required: true,
    role: "name",
    audience: "all",
  },
  {
    id: "birth_date",
    kind: "date",
    label: tr("w27.1091"),
    required: true,
    role: "birth_date",
    audience: "all",
  },
  {
    id: "age",
    kind: "number",
    label: tr("w27.1117"),
    min: 3,
    max: 25,
    audience: "all",
  },
  {
    id: "school_name",
    kind: "text",
    label: tr("w27.1118"),
    audience: "external",
  },
  {
    id: "grade",
    kind: "select",
    label: tr("w27.1119"),
    options: [
      tr("w27.1120"),
      tr("w27.1121"),
      tr("w27.1122"),
      tr("w27.1123"),
      tr("w27.1124"),
      tr("w27.1125"),
    ],
    audience: "all",
  },
  {
    id: "guardian_name",
    kind: "text",
    label: tr("w27.1092"),
    required: true,
    role: "guardian_name",
    audience: "external",
  },
  {
    id: "guardian_phone",
    kind: "phone",
    label: tr("w27.1126"),
    required: true,
    role: "phone",
    audience: "external",
  },
  {
    id: "contact_email",
    kind: "email",
    label: tr("w27.1127"),
    role: "email",
    audience: "all",
  },
  {
    id: "contact_way",
    kind: "select",
    label: tr("w27.1128"),
    options: [tr("w27.1129"), tr("w27.1130"), tr("w27.1083")],
    audience: "all",
  },
  { id: "notes", kind: "textarea", label: tr("w27.1131"), audience: "all" },
  {
    id: "agree_terms",
    kind: "checkbox",
    label: tr("w27.1132"),
    required: true,
    audience: "all",
  },
]);

export function StatusPill({ s }: { s: string }) {
  const [l, t] = ITEM_STATUS[s] ?? [s, "muted" as const];
  return <Pill tone={t}>{l}</Pill>;
}
export function AppPill({ s }: { s: string }) {
  const [l, t] = APP_STATUS[s] ?? [s, "muted" as const];
  return <Pill tone={t}>{l}</Pill>;
}

export const fmtDT = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString(localeOf(undefined, true), {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export const fmtD = (d?: string | null) =>
  d
    ? new Date(d).toLocaleDateString(localeOf(undefined, true), {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
      })
    : "—";
/** datetime-local value (Riyadh wall clock) ↔ ISO */
export const toLocal = (iso?: string | null) =>
  iso ? new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 16) : "";
export const fromLocal = (v: string) =>
  v ? new Date(Date.parse(v + ":00Z") - 3 * 3600e3).toISOString() : null;

export function useEvtCaps(org: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ["evt-caps", org],
    enabled: !!org && enabled,
    staleTime: 30_000,
    queryFn: () => rpc<EvtCaps>("evt_caps", { _org: org }),
  });
}
export const canAny = (c: EvtCaps | undefined, kind: Kind, action: string) =>
  !!c?.schools.some((s) => s[kind]?.[action]);
export const hasEvents = (c: EvtCaps | undefined) =>
  !!c && (c.schools.length > 0 || c.delegated > 0);

/** Fields the applicant of a category sees (same filter as the server). */
export const visibleFields = (fields: Field[], cat: "internal" | "external") =>
  fields.filter((f) => !f.audience || f.audience === "all" || f.audience === cat);

/** Human value of a stored answer, read against the field snapshot saved with the application. */
export function answerText(f: Field, v: unknown): string {
  if (v === undefined || v === null || v === "") return "—";
  if (f.kind === "checkbox") return v === true ? tr("w27.0055") : tr("w27.0326");
  if (f.kind === "file")
    return Array.isArray(v) && v.length ? tr("w27.1133", { p0: String(v.length) }) : "—";
  if (Array.isArray(v)) return v.join(tr("w27.0040"));
  return String(v);
}

export const newClientKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`;

export const ACCEPT: Record<string, string> = lazyT(() => ({
  pdf: "PDF",
  image: tr("w27.1134"),
  doc: "Word",
  sheet: "Excel",
}));
export const ACCEPT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  image: "image/png,image/jpeg,image/webp",
  doc: ".docx",
  sheet: ".xlsx",
};

// ws/27: locale adapters over the shared admin status maps. ar delegates to the
// originals unchanged; only the English output is new.
const EN_EXEC_STATUS: Record<string, string> = {
  pending: "Not documented",
  done: "Carried out",
  not_done: "Could not be carried out",
};
const EN_MEETING_STATUS: Record<string, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  cancelled: "Cancelled",
  held: "Held",
};
const EN_TASK_STATUS: Record<string, string> = {
  new: "New",
  in_progress: "In progress",
  awaiting_confirmation: "Awaiting confirmation",
  done: "Done",
  returned: "Returned for completion",
  cancelled: "Cancelled",
};
export const execStatusL = (s: string) =>
  getLang() === "ar" ? (EXEC_STATUS[s] ?? s) : (EN_EXEC_STATUS[s] ?? EXEC_STATUS[s] ?? s);
export const meetingStatusL = (s: string) =>
  getLang() === "ar" ? (MEETING_STATUS[s] ?? s) : (EN_MEETING_STATUS[s] ?? MEETING_STATUS[s] ?? s);
export const taskStatusL = (s: string) =>
  getLang() === "ar" ? (TASK_STATUS[s] ?? s) : (EN_TASK_STATUS[s] ?? TASK_STATUS[s] ?? s);
const EN_DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Weekday name for a yyyy-mm-dd string; ar delegates to the shared dayName(). */
export const dayNameL = (d: string) =>
  getLang() === "ar" ? adminDayName(d) : EN_DAY_NAMES[new Date(d + "T00:00:00Z").getUTCDay()]!;
