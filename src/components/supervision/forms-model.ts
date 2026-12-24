// Forms library — pure helpers (filters, version comparison, fill progress). Tested in src/test/supervision-forms.test.ts.
import { missingFields, shown, type SvField, type SvForm, type SvSpec } from "./model";
import { tr, tl } from "@/i18n";
import { lc } from "@/i18n/ws19-locale";
import { lz } from "@/i18n/lazy";

export const DOMAINS: Record<string, string> = lz(() => ({
  teaching: tr("ws19.forms_model.1"),
  planning: tr("ws19.forms_model.2"),
  pd: tr("ws19.forms_model.3"),
  outcomes: tr("ws19.forms_model.4"),
  meetings: tr("ws19.forms_model.5"),
  reports: tr("ws19.forms_model.6"),
}));
const KIND: Record<string, { domain: keyof typeof DOMAINS; purpose: string }> = lz(() => ({
  observation: { domain: "teaching", purpose: tr("ws19.forms_model.7") },
  review: { domain: "teaching", purpose: tr("ws19.forms_model.8") },
  ack: { domain: "teaching", purpose: tr("ws19.forms_model.9") },
  plan: { domain: "planning", purpose: tr("ws19.forms_model.10") },
  followup: { domain: "planning", purpose: tr("ws19.forms_model.11") },
  action: { domain: "planning", purpose: tr("ws19.forms_model.11") },
  need: { domain: "pd", purpose: tr("ws19.forms_model.12") },
  pd_plan: { domain: "pd", purpose: tr("ws19.forms_model.10") },
  program: { domain: "pd", purpose: tr("ws19.forms_model.13") },
  program_eval: { domain: "pd", purpose: tr("ws19.forms_model.14") },
  trainer_eval: { domain: "pd", purpose: tr("ws19.forms_model.14") },
  impact: { domain: "pd", purpose: tr("ws19.forms_model.15") },
  portfolio: { domain: "pd", purpose: tr("ws19.forms_model.16") },
  analysis: { domain: "outcomes", purpose: tr("ws19.forms_model.17") },
  minutes: { domain: "meetings", purpose: tr("ws19.forms_model.18") },
  bulletin: { domain: "meetings", purpose: tr("ws19.forms_model.19") },
  report: { domain: "reports", purpose: tr("ws19.forms_model.20") },
}));
export const formDomain = (kind: string) => KIND[kind]?.domain ?? "reports";
export const formPurpose = (kind: string) => KIND[kind]?.purpose ?? tr("ws19.forms_model.21");
export const PURPOSES = [...new Set(Object.values(KIND).map((k) => k.purpose))];

export type Approval = "adopted" | "template" | "pending" | "branch";
export const APPROVAL: Record<Approval, string> = lz(() => ({
  adopted: tr("ws19.forms_model.22"),
  template: tr("ws19.forms_model.23"),
  pending: tr("ws19.forms_model.24"),
  branch: tr("ws19.forms_model.25"),
}));

/** One card per key: the org's live version first (branch copy shown separately), else the newest template. */
export type FormCard = {
  key: string;
  main: SvForm;
  versions: SvForm[];
  pending: SvForm[];
  template: SvForm | undefined;
  newerTemplate: SvForm | undefined;
  approval: Approval;
};
export function formCards(all: SvForm[]): FormCard[] {
  const by = new Map<string, SvForm[]>();
  for (const f of all) by.set(f.key, [...(by.get(f.key) ?? []), f]);
  return [...by.entries()]
    .map(([key, vs]) => {
      const sorted = [...vs].sort((a, b) => b.version - a.version);
      const template = sorted.find((v) => !v.org_id && v.status === "published");
      const orgPub = sorted.find((v) => v.org_id && !v.school_id && v.status === "published");
      const pending = sorted.filter(
        (v) => v.org_id && (v.status === "draft" || v.status === "review"),
      );
      const main =
        orgPub ??
        sorted.find((v) => v.org_id && v.school_id && v.status === "published") ??
        template ??
        sorted[0]!;
      const basedOn = orgPub ? vs.find((v) => v.id === orgPub.based_on) : undefined;
      const newerTemplate =
        orgPub &&
        template &&
        template.id !== orgPub.based_on &&
        (!basedOn || basedOn.org_id || template.version > basedOn.version)
          ? template
          : undefined;
      const approval: Approval = orgPub
        ? "adopted"
        : main.org_id && main.school_id
          ? "branch"
          : pending.length
            ? "pending"
            : "template";
      return {
        key,
        main,
        versions: sorted,
        pending,
        template,
        newerTemplate,
        approval,
      };
    })
    .sort((a, b) => a.main.title.localeCompare(b.main.title, lc("ar")));
}

export type FormFilter = {
  q: string;
  domain: string;
  purpose: string;
  approval: string;
};
export function filterCards(cards: FormCard[], f: FormFilter): FormCard[] {
  const q = f.q.trim().toLowerCase();
  return cards.filter(
    (c) =>
      (!f.domain || formDomain(c.main.kind) === f.domain) &&
      (!f.purpose || formPurpose(c.main.kind) === f.purpose) &&
      (!f.approval ||
        c.approval === f.approval ||
        (f.approval === "pending" && c.pending.length > 0)) &&
      (!q || `${c.main.title} ${c.main.purpose}`.toLowerCase().includes(q)),
  );
}

/** Usable for new records only when the org (or the branch) has a published copy — never a template. */
export const canUse = (f: SvForm) => !!f.org_id && f.status === "published" && !f.spec.embedded;

// ---- version comparison -------------------------------------------------
export type Change = {
  kind: "added" | "removed" | "changed";
  where: string;
  detail: string;
};
const flat = (s: SvSpec) => {
  const m = new Map<string, { f: SvField; sec: string }>();
  for (const sec of s.sections ?? [])
    for (const f of sec.fields ?? []) m.set(f.key, { f, sec: sec.title });
  return m;
};
const TYPE: Record<string, string> = lz(() => ({
  text: tr("ws19.forms_model.26"),
  textarea: tr("ws19.forms_model.27"),
  date: tr("ws19.forms_model.28"),
  datetime: tr("ws19.forms_model.29"),
  number: tr("ws19.forms_model.30"),
  select: tr("ws19.forms_model.31"),
  goals: tr("ws19.forms_model.32"),
  actions: tr("ws19.forms_model.33"),
  recs: tr("ws19.forms_model.34"),
  list: tr("ws19.forms_model.35"),
  indicators: tr("ws19.forms_model.36"),
  checks: tl("اختيارات متعددة"),
  table: tl("جدول"),
  participation: tl("مخطط مشاركات الطلاب"),
  signature: tl("توقيع"),
}));
export const fieldType = (t: string) => TYPE[t] ?? t;
const list = (a?: string[]) => (a ?? []).join(tr("ws19.forms_model.37")) || "—";
const cond = (f: SvField) =>
  f.when
    ? `${f.when.field} = ${f.when.in ? f.when.in.join(tr("ws19.forms_model.38")) : f.when.eq}`
    : tr("ws19.forms_model.39");

/** Human-readable differences from version a (older) to b (newer). Pure and order-stable. */
export function diffSpecs(a: SvSpec, b: SvSpec): Change[] {
  const out: Change[] = [];
  const A = flat(a),
    B = flat(b);
  const secA = (a.sections ?? []).map((s) => s.title),
    secB = (b.sections ?? []).map((s) => s.title);
  for (const t of secB)
    if (!secA.includes(t))
      out.push({
        kind: "added",
        where: tr("ws19.forms_model.40", { t: String(t) }),
        detail: tr("ws19.forms_model.41"),
      });
  for (const t of secA)
    if (!secB.includes(t))
      out.push({
        kind: "removed",
        where: tr("ws19.forms_model.40", { t: String(t) }),
        detail: tr("ws19.forms_model.42"),
      });
  for (const [k, { f, sec }] of B) {
    const o = A.get(k);
    if (!o) {
      out.push({
        kind: "added",
        where: f.label,
        detail: tr("ws19.forms_model.43", {
          p: String(fieldType(f.type)),
          sec: String(sec),
          p2: String(f.required ? tr("ws19.forms_model.63") : ""),
          p3: String(f.private ? tr("ws19.forms_model.64") : ""),
        }),
      });
      continue;
    }
    const p = o.f;
    const d: string[] = [];
    if (p.label !== f.label)
      d.push(
        tr("ws19.forms_model.44", {
          label: String(p.label),
          label2: String(f.label),
        }),
      );
    if (p.type !== f.type)
      d.push(
        tr("ws19.forms_model.45", {
          p: String(fieldType(p.type)),
          p2: String(fieldType(f.type)),
        }),
      );
    if (!!p.required !== !!f.required)
      d.push(f.required ? tr("ws19.forms_model.46") : tr("ws19.forms_model.47"));
    if (o.sec !== sec) d.push(tr("ws19.forms_model.48", { sec: String(o.sec), sec2: String(sec) }));
    if (cond(p) !== cond(f))
      d.push(tr("ws19.forms_model.49", { p: String(cond(p)), p2: String(cond(f)) }));
    if (list(p.options) !== list(f.options))
      d.push(
        tr("ws19.forms_model.50", {
          p: String(list(p.options)),
          p2: String(list(f.options)),
        }),
      );
    if (list(p.levels) !== list(f.levels))
      d.push(
        tr("ws19.forms_model.51", {
          p: String(list(p.levels)),
          p2: String(list(f.levels)),
        }),
      );
    for (const it of f.items ?? []) {
      const x = (p.items ?? []).find((y) => y.code === it.code);
      if (!x) d.push(tr("ws19.forms_model.52", { label: String(it.label) }));
      else if (x.label !== it.label)
        d.push(
          tr("ws19.forms_model.53", {
            label: String(x.label),
            label2: String(it.label),
          }),
        );
    }
    for (const it of p.items ?? [])
      if (!(f.items ?? []).some((y) => y.code === it.code))
        d.push(tr("ws19.forms_model.54", { label: String(it.label) }));
    if ((p.evidence ?? "") !== (f.evidence ?? ""))
      d.push(
        f.evidence === "required"
          ? tr("ws19.forms_model.55")
          : f.evidence
            ? tr("ws19.forms_model.56")
            : tr("ws19.forms_model.57"),
      );
    if (!!p.private !== !!f.private)
      d.push(f.private ? tr("ws19.forms_model.58") : tr("ws19.forms_model.59"));
    if ((p.help ?? "") !== (f.help ?? "")) d.push(tr("ws19.forms_model.60"));
    if (d.length)
      out.push({
        kind: "changed",
        where: f.label,
        detail: d.join(tr("ws19.forms_model.61")),
      });
  }
  for (const [k, { f }] of A)
    if (!B.has(k))
      out.push({
        kind: "removed",
        where: f.label,
        detail: tr("ws19.forms_model.62"),
      });
  return out;
}

// ---- fill progress ------------------------------------------------------
export type SecProgress = { title: string; required: number; missing: number };
/** Per-section count of required items still missing, using the same rule as submit (missingFields). */
export function sectionProgress(spec: SvSpec, data: Record<string, unknown>): SecProgress[] {
  const miss = missingFields(spec, data);
  return (spec.sections ?? []).map((sec) => {
    const req = sec.fields.filter(
      (f) =>
        shown(f, data) && (f.required || (f.type === "indicators" && f.evidence === "required")),
    );
    const missing = req.filter((f) =>
      miss.some((m) => m === f.label || m.startsWith(f.label + " ") || m.startsWith(f.label + ":")),
    ).length;
    return { title: sec.title, required: req.length, missing };
  });
}

/** Printed record number: stable, derived from the record id (no separate sequence). */
export const recordNo = (id: string) => `SV-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
/** Fields the given copy may print: teacher copy never includes internal fields. */
export const printable = (spec: SvSpec, teacherCopy: boolean): SvSpec =>
  teacherCopy
    ? {
        ...spec,
        sections: spec.sections
          .map((s) => ({ ...s, fields: s.fields.filter((f) => !f.private) }))
          .filter((s) => s.fields.length),
      }
    : spec;
