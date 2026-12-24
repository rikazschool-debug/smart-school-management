import type { SvField, SvRecordFull } from "./model";
import { ACTION_LABEL, REC_STATUS, indicatorTotal, riyadhText } from "./model";
import {
  EXECUTION,
  PLAN_KIND,
  REC_STATE,
  VISIT_STATE,
  impactLine,
  type Plan,
  type VisitFull,
} from "./work-model";
import { tr, tl } from "@/i18n";
import { lz } from "@/i18n/lazy";
const labels: Record<string, string> = lz(() => ({
  goal: tr("ws19.work_report.1"),
  indicator: tr("ws19.work_report.2"),
  baseline: tr("ws19.work_report.3"),
  target: tr("ws19.work_report.4"),
  owner: tr("ws19.work_report.5"),
  due: tr("ws19.work_report.6"),
  action: tr("ws19.work_report.7"),
  evidence: tr("ws19.work_report.8"),
  text: tr("ws19.work_report.9"),
  follow_due: tr("ws19.work_report.10"),
}));
const events: Record<string, string> = lz(() => ({
  ...ACTION_LABEL,
  schedule: tr("ws19.work_report.11"),
  reschedule: tr("ws19.work_report.12"),
  execute: tr("ws19.work_report.13"),
  recommendation: tr("ws19.work_report.14"),
  recommendation_state: tr("ws19.work_report.15"),
  attachment: tr("ws19.work_report.16"),
  followup: tr("ws19.work_report.17"),
  reflection: tr("ws19.work_report.18"),
}));

export function planReport(plan: Plan, record: SvRecordFull) {
  const rows: (string | number)[][] = [
    [tr("ws19.work_report.19"), tr("ws19.work_report.20"), PLAN_KIND[plan.kind]],
    [tr("ws19.work_report.19"), tr("ws19.work_report.21"), REC_STATUS[plan.status]],
    [
      tr("ws19.work_report.19"),
      tr("ws19.work_report.22"),
      EXECUTION[plan.execution] ?? plan.execution,
    ],
    [tr("ws19.work_report.19"), tr("ws19.work_report.23"), plan.form_version],
  ];
  for (const section of record.form_snapshot.spec.sections)
    for (const field of section.fields) {
      const value = record.data[field.key];
      if (Array.isArray(value))
        for (const [i, item] of value.entries()) {
          if (item && typeof item === "object")
            for (const [key, cell] of Object.entries(item))
              rows.push([field.label, `${i + 1}. ${labels[key] ?? key}`, String(cell ?? "")]);
          else rows.push([field.label, String(i + 1), String(item ?? "")]);
        }
      else rows.push([section.title, field.label, String(value ?? "—")]);
    }
  for (const event of record.events)
    rows.push([
      tr("ws19.work_report.24"),
      events[event.action] ?? event.action,
      `${event.actor} · ${riyadhText(event.at)}`,
    ]);
  return {
    meta: {
      title: tr("ws19.work_report.25", { title: String(plan.title) }),
      school: plan.school,
      filters: [PLAN_KIND[plan.kind]],
      note: tr("ws19.work_report.26"),
    },
    headers: [tr("ws19.work_report.27"), tr("ws19.work_report.28"), tr("ws19.work_report.29")],
    rows,
  };
}

// The detail RPC has already filtered reflections, actions and events for the caller.
// Never add a second privileged read, private file URLs or an internal form for a peer.
export function visitReport(v: VisitFull) {
  const rows: (string | number)[][] = [
    [tr("ws19.work_report.30"), tr("ws19.work_report.31"), v.teacher],
    [tr("ws19.work_report.30"), tr("ws19.work_report.32"), v.course],
    [tr("ws19.work_report.30"), tr("ws19.work_report.33"), v.purpose],
    [tr("ws19.work_report.30"), tr("ws19.work_report.34"), v.focus],
    [tr("ws19.work_report.30"), tr("ws19.work_report.6"), riyadhText(v.starts_at)],
    [tr("ws19.work_report.30"), tr("ws19.work_report.22"), VISIT_STATE[v.state]],
    [
      tr("ws19.work_report.30"),
      tr("ws19.work_report.35"),
      v.documentation_status
        ? REC_STATUS[v.documentation_status as keyof typeof REC_STATUS]
        : tr("ws19.work_report.36"),
    ],
    [
      tr("ws19.work_report.30"),
      tr("ws19.work_report.37"),
      v.teacher_ack_at ? riyadhText(v.teacher_ack_at) : tr("ws19.work_report.38"),
    ],
    [
      tr("ws19.work_report.30"),
      tr("ws19.work_report.39"),
      v.timetable_verified ? tr("ws19.work_report.40") : tr("ws19.work_report.41"),
    ],
  ];
  if (v.reason) rows.push([tr("ws19.work_report.30"), tr("ws19.work_report.42"), v.reason]);
  for (const r of v.recommendations)
    rows.push(
      [tr("ws19.work_report.43", { no: String(r.no) }), tr("ws19.work_report.7"), r.action],
      [
        tr("ws19.work_report.43", { no: String(r.no) }),
        tr("ws19.work_report.44"),
        `${r.due} · ${REC_STATE[r.state] ?? r.state}${r.overdue ? tr("ws19.work_report.45") : ""}`,
      ],
      [
        tr("ws19.work_report.43", { no: String(r.no) }),
        tr("ws19.work_report.46"),
        r.expected_evidence,
      ],
      [
        tr("ws19.work_report.43", { no: String(r.no) }),
        tr("ws19.work_report.47"),
        r.update_note ?? "—",
      ],
      [
        tr("ws19.work_report.43", { no: String(r.no) }),
        tr("ws19.work_report.48"),
        r.verification_note ?? "—",
      ],
    );
  for (const r of v.reflections) rows.push([tr("ws19.work_report.49"), r.teacher, r.reflection]);
  for (const e of v.events)
    rows.push([
      tr("ws19.work_report.24"),
      events[e.action] ?? e.action,
      `${e.actor} · ${riyadhText(e.at)}`,
    ]);
  return {
    meta: {
      title: tr("ws19.work_report.50", { teacher: String(v.teacher) }),
      school: v.school,
      filters: [riyadhText(v.starts_at), v.course],
      note: tr("ws19.work_report.51"),
    },
    headers: [tr("ws19.work_report.27"), tr("ws19.work_report.28"), tr("ws19.work_report.29")],
    rows,
  };
}

export type FollowupReportRow = {
  held_on: string;
  notes: string;
  evidence: string | null;
  impact: string;
  author: string;
};
export function fullVisitReport(
  v: VisitFull,
  record: SvRecordFull | null,
  sessions: FollowupReportRow[],
) {
  const report = visitReport(v);
  if (record) {
    for (const section of record.form_snapshot.spec.sections)
      for (const field of section.fields) {
        const value = record.data[field.key];
        if (field.type === "indicators" && value && typeof value === "object") {
          for (const item of field.items ?? []) {
            const entry = (
              value as Record<string, { state?: string; level?: string; reason?: string }>
            )[item.code];
            report.rows.push([
              tr("ws19.work_report.52"),
              item.label,
              entry?.state === "nl"
                ? tr("ws19.work_report.53")
                : entry?.state === "na"
                  ? tr("ws19.work_report.54", { p: String(entry.reason ?? "") })
                  : (entry?.level ?? "—"),
            ]);
          }
          if (field.total) {
            const t = indicatorTotal(field, value);
            report.rows.push([
              tr("ws19.work_report.52"),
              `${field.label} — ${tl("الإجمالي")}`,
              `${t.got} / ${t.max}`,
            ]);
          }
        } else if (
          field.type === "checks" ||
          field.type === "participation" ||
          field.type === "signature"
        )
          report.rows.push([tr("ws19.work_report.52"), field.label, plainValue(field, value)]);
        else if (field.type === "table" && Array.isArray(value))
          for (const [i, row] of value.entries())
            report.rows.push([
              tr("ws19.work_report.52"),
              `${field.label} ${i + 1}`,
              (field.columns ?? [])
                .map(
                  (c, ci) => `${c}: ${String((row as Record<string, string>)?.[`c${ci}`] ?? "")}`,
                )
                .join(" · "),
            ]);
        else if (Array.isArray(value))
          for (const [i, row] of value.entries())
            report.rows.push([
              tr("ws19.work_report.52"),
              `${field.label} ${i + 1}`,
              row && typeof row === "object"
                ? Object.entries(row)
                    .map(([k, v]) => `${labels[k] ?? k}: ${String(v ?? "")}`)
                    .join(" · ")
                : String(row),
            ]);
        else
          report.rows.push([
            tr("ws19.work_report.52"),
            field.label,
            field.type === "datetime"
              ? riyadhText(typeof value === "string" ? value : null)
              : String(value ?? "—"),
          ]);
      }
    if (record.teacher_comment)
      report.rows.push([
        tr("ws19.work_report.31"),
        tr("ws19.work_report.55"),
        record.teacher_comment,
      ]);
  }
  for (const s of sessions)
    report.rows.push([
      tr("ws19.work_report.17"),
      `${s.held_on} · ${s.author}`,
      `${s.notes} · ${impactLine(s.impact, s.evidence)}`,
    ]);
  return report;
}

/** One-line text for checks / participation chart / typed signature values (reports and exports). */
export function plainValue(f: SvField, v: unknown): string {
  if (!v || typeof v !== "object") return "—";
  if (f.type === "checks") {
    const c = v as { picked?: string[]; other?: string };
    const p = [
      ...(c.picked ?? []),
      ...(c.other ? [`${f.other_label ?? tl("أخرى")}: ${c.other}`] : []),
    ];
    return p.join(" · ") || "—";
  }
  if (f.type === "participation") {
    const cells = ((v as { cells?: number[] }).cells ?? []).map((n) => Number(n) || 0);
    const total = cells.reduce((a, b) => a + b, 0);
    return `${tl("مجموع المشاركات")}: ${total} · ${tl("طلاب شاركوا")}: ${cells.filter((n) => n > 0).length} / ${(f.rows ?? 5) * (f.cols ?? 6)}`;
  }
  if (f.type === "signature") {
    const g = v as { name?: string; date?: string };
    return g.name ? `${g.name}${g.date ? ` — ${g.date}` : ""}` : "—";
  }
  return "—";
}
