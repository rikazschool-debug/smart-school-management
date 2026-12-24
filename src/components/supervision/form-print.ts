// A4 Arabic print of a supervision record or a blank form version. The same HTML feeds the on-screen preview (iframe)
// and the print / «Save as PDF» dialog, so preview, PDF and print always match. No signatures are generated.
import { brandHeaderHtml, getExportBrand } from "@/lib/export-brand";
import { indicatorTotal, NA, NL, riyadhText, shown, type SvField, type SvSpec } from "./model";
import { printable, recordNo } from "./forms-model";
import { tr, tl, isRtlLang, getLang } from "@/i18n";
import { lz } from "@/i18n/lazy";
import { isSupportSection, supportHasData } from "./support-details";

const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
const txt = (v: unknown) => {
  const t = typeof v === "string" || typeof v === "number" ? String(v) : "";
  return t.trim() ? `<div class="v">${esc(t)}</div>` : `<div class="v empty">—</div>`;
};
type Row = Record<string, string>;
const COLS: Record<string, [string, string][]> = lz(() => ({
  goals: [
    ["goal", tr("ws19.form_print.1")],
    ["indicator", tr("ws19.form_print.2")],
    ["baseline", tr("ws19.form_print.3")],
    ["target", tr("ws19.form_print.4")],
  ],
  actions: [
    ["action", tr("ws19.form_print.5")],
    ["owner", tr("ws19.form_print.6")],
    ["due", tr("ws19.form_print.7")],
    ["evidence", tr("ws19.form_print.8")],
  ],
  recs: [
    ["text", tr("ws19.form_print.9")],
    ["follow_due", tr("ws19.form_print.10")],
  ],
}));
function value(f: SvField, v: unknown, blank: boolean): string {
  const extra = valueExtra(f, v, blank);
  if (extra !== null) return extra;
  if (blank) {
    if (f.type === "indicators")
      return tr("ws19.form_print.11", {
        p: String(
          (f.items ?? [])
            .map((i) =>
              tr("ws19.form_print.26", {
                p: String(esc(i.label)),
                p2: String(i.look_for ? `<div class="hint">${esc(i.look_for)}</div>` : ""),
                p3: String(esc((f.levels ?? []).join(" / "))),
              }),
            )
            .join(""),
        ),
      });
    if (COLS[f.type])
      return `<table><thead><tr>${COLS[f.type]!.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>${[1, 2].map(() => `<tr>${COLS[f.type]!.map(() => "<td>&nbsp;</td>").join("")}</tr>`).join("")}</tbody></table>`;
    if (f.type === "select")
      return `<div class="v hint">${esc((f.options ?? []).join(" / "))}</div>`;
    return `<div class="v line${f.type === "textarea" ? " tall" : ""}"></div>`;
  }
  if (f.type === "datetime") return txt(typeof v === "string" && v ? riyadhText(v) : "");
  if (f.type === "list") {
    const a = (Array.isArray(v) ? v : []).filter((x) => String(x).trim());
    return a.length ? `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : txt("");
  }
  if (COLS[f.type]) {
    const rows = (Array.isArray(v) ? v : []) as Row[];
    if (!rows.length) return txt("");
    return `<table><thead><tr><th style="width:5%">#</th>${COLS[f.type]!.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td>${COLS[f.type]!.map(([k]) => `<td>${esc(r[k] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  return txt(v);
}

/** Card-style printing for numeric scales (levels as columns), checks, tables, the participation chart and signatures. */
function valueExtra(f: SvField, v: unknown, blank: boolean): string | null {
  if (f.type === "indicators") {
    const m = (blank ? {} : (v ?? {})) as Record<
      string,
      {
        level?: string;
        state?: string;
        reason?: string;
        evidence?: string;
        note?: string;
      }
    >;
    if (f.score_mode === "points") {
      const rows = (f.items ?? [])
        .map((i, ix) => {
          const e = m[i.code] ?? {};
          const st =
            e.state === NL
              ? tr("ws19.form_print.27")
              : e.state === NA
                ? tr("ws19.form_print.28", { p: String(e.reason ?? "") })
                : "";
          const note = [st, e.evidence, e.note].filter(Boolean).map(esc).join(" — ");
          return `<tr><td style="width:4%">${ix + 1}</td><td>${esc(i.label)}${i.look_for ? `<div class="hint">${esc(i.look_for)}</div>` : ""}</td><td style="text-align:center;width:10%">${blank ? "" : esc(e.level ?? "")}</td><td style="text-align:center;width:10%">${i.weight ?? 1}</td><td style="width:22%">${note}</td></tr>`;
        })
        .join("");
      const t = f.total && !blank ? indicatorTotal(f, m) : null;
      return `<table><thead><tr><th>${esc(tl("م"))}</th><th>${esc(tl("المؤشر والممارسات الشارحة"))}</th><th>${esc(tl("التقييم الفعلي"))}</th><th>${esc(tl("قيمة المؤشر"))}</th><th>${esc(tl("ملاحظات"))}</th></tr></thead><tbody>${rows}${f.total ? `<tr><td colspan="2"><b>${esc(tl("الإجمالي"))}</b></td><td><b>${t ? t.got : "&nbsp;"}</b></td><td><b>${t ? t.max : "&nbsp;"}</b></td><td></td></tr>` : ""}</tbody></table>`;
    }
    const lv = f.levels ?? [];
    let last: string | undefined;
    const rows = (f.items ?? [])
      .map((i, ix) => {
        const e = m[i.code] ?? {};
        const g =
          i.group && i.group !== last
            ? `<tr><td colspan="${lv.length + 3}" style="background:#f3f4f6;font-weight:700">${esc(i.group)}</td></tr>`
            : "";
        last = i.group;
        const st =
          e.state === NL
            ? tr("ws19.form_print.27")
            : e.state === NA
              ? tr("ws19.form_print.28", { p: String(e.reason ?? "") })
              : "";
        const note = [st, e.evidence, e.note].filter(Boolean).map(esc).join(" — ");
        return `${g}<tr><td style="width:4%">${ix + 1}</td><td>${esc(i.label)}${f.total && (i.weight ?? 1) !== 1 ? ` <small>(${esc(tl("الوزن"))} ${i.weight})</small>` : ""}${i.look_for ? `<div class="hint">${esc(i.look_for)}</div>` : ""}</td>${lv.map((l) => `<td style="text-align:center;width:5%">${e.level === l ? "✓" : ""}</td>`).join("")}<td style="width:22%">${note}</td></tr>`;
      })
      .join("");
    const t = f.total && !blank ? indicatorTotal(f, m) : null;
    const foot = f.total
      ? `<tr><td colspan="2"><b>${esc(tl("الإجمالي"))}</b></td><td colspan="${lv.length + 1}"><b>${t ? `${t.got} / ${t.max}` : "&nbsp;"}</b></td></tr>`
      : "";
    const legend = f.level_desc
      ? `<div class="hint">${lv.map((l) => `${esc(l)} ${esc(f.level_desc?.[l] ?? "")}`).join(" · ")}</div>`
      : "";
    return `<table><thead><tr><th>${esc(tl("م"))}</th><th>${esc(tl("عناصر التقويم"))}</th>${lv.map((l) => `<th>${esc(l)}</th>`).join("")}<th>${esc(tl("ملاحظات"))}</th></tr></thead><tbody>${rows}${foot}</tbody></table>${legend}`;
  }
  if (f.type === "checks") {
    const c = (blank ? {} : (v ?? {})) as { picked?: string[]; other?: string };
    const p = c.picked ?? [];
    return `<div class="v">${(f.options ?? []).map((o) => `<span style="display:inline-block;margin-inline-end:14px">${p.includes(o) ? "☑" : "☐"} ${esc(o)}</span>`).join("")}${f.other ? `<div>${esc(f.other_label ?? tl("أخرى"))}: ${c.other ? esc(c.other) : "........................"}</div>` : ""}</div>`;
  }
  if (f.type === "table") {
    const cols = f.columns ?? [];
    const rows = (blank ? [{}, {}] : Array.isArray(v) ? v : []) as Record<string, string>[];
    return `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${(rows.length ? rows : [{}]).map((r) => `<tr>${cols.map((_, i) => `<td>${esc(r[`c${i}`] ?? "") || "&nbsp;"}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  if (f.type === "participation") {
    const R = f.rows ?? 5,
      C = f.cols ?? 6;
    const cells = ((blank ? {} : (v ?? {})) as { cells?: number[] }).cells ?? [];
    const grid = Array.from(
      { length: R },
      (_, r) =>
        `<tr>${Array.from({ length: C }, (_, c) => {
          const n = Number(cells[r * C + c] ?? 0) || 0;
          return `<td style="height:28px;text-align:center;width:${Math.floor(100 / C)}%">${n ? "●".repeat(Math.min(n, 6)) + (n > 6 ? ` ${n}` : "") : ""}</td>`;
        }).join("")}</tr>`,
    ).join("");
    const total = cells.reduce((a, b) => a + (Number(b) || 0), 0);
    return `<div class="hint" style="text-align:center">${esc(tl("السبورة"))}</div><table>${grid}</table>${blank ? "" : `<div class="hint">${esc(tl("مجموع المشاركات"))}: ${total}</div>`}`;
  }
  if (f.type === "signature") {
    const g = (blank ? {} : (v ?? {})) as { name?: string; date?: string };
    return `<table><tr><td style="width:40%">${esc(tl("الاسم"))}: ${esc(g.name ?? "")}</td><td style="width:30%">${esc(tl("التوقيع"))}:</td><td>${esc(tl("التاريخ"))}: ${esc(g.date ?? "")}</td></tr></table>`;
  }
  return null;
}

export type PrintMeta = {
  title: string;
  version: number;
  branch: string;
  recordId?: string;
  teacher?: string | null;
  author?: string;
  status?: string;
  period?: string;
  source: string;
  actions?: { label: string; who: string; at: string }[];
  teacherCopy?: boolean;
  blank?: boolean;
};

export function formPrintHtml(spec0: SvSpec, data: Record<string, unknown>, m: PrintMeta): string {
  const spec = printable(spec0, !!m.teacherCopy);
  const brand = getExportBrand();
  // Card profile (بطاقة متابعة أداء المعلم): the reference is two pages — page 1 carries the identification
  // rows and the observation tables, page 2 starts at the results/recommendations section and carries the
  // participation chart and the signatures. The break is therefore placed before the section that holds the
  // recommendations, and short fields sit two per row so page 1 holds the whole observation block.
  const card = spec.print?.layout === "card";
  const recsIdx = card
    ? spec.sections.findIndex((s) => s.fields.some((f) => f.type === "recs"))
    : -1;
  const short = (f: SvField) => ["text", "select", "date", "number", "datetime"].includes(f.type);
  const side = [
    m.recordId
      ? tr("ws19.form_print.13", { p: String(recordNo(m.recordId)) })
      : tr("ws19.form_print.14"),
    tr("ws19.form_print.15", { version: String(m.version) }),
    m.period ? tr("ws19.form_print.16", { p: String(esc(m.period)) }) : "",
  ]
    .filter(Boolean)
    .join("<br>");
  const facts: [string, string | null | undefined][] = [
    [tr("ws19.form_print.17"), m.branch],
    [tr("ws19.form_print.18"), m.teacher],
    [tr("ws19.form_print.19"), m.author],
    [tr("ws19.form_print.20"), m.status],
  ];
  const secs = spec.sections
    .map((sec, i) => {
      if (!m.blank && isSupportSection(sec) && !supportHasData(sec, data, !!m.teacherCopy))
        return "";
      const fields = sec.fields.filter((f) => m.blank || shown(f, data));
      const body = fields
        .map(
          (f) =>
            `<div class="f${card && !short(f) ? " full" : ""}"><div class="l">${esc(f.label)}${f.required ? " *" : ""}${m.blank && f.when ? tr("ws19.form_print.21", { p: String(esc(f.when.in ? f.when.in.join(tr("ws19.form_print.29")) : f.when.eq)) }) : ""}${m.blank && f.private ? tr("ws19.form_print.22") : ""}</div>${value(f, data[f.key], !!m.blank)}</div>`,
        )
        .join("");
      return `<section class="sec${(spec.print?.section_breaks && i > 0) || i === recsIdx ? " brk" : ""}"><h2>${i + 1}. ${esc(sec.title)}</h2><div class="grid">${body}</div></section>`;
    })
    .join("");
  const acts = (m.actions ?? []).length
    ? tr("ws19.form_print.23", {
        p: String(
          m
            .actions!.map(
              (a) => `<tr><td>${esc(a.label)}</td><td>${esc(a.who)}</td><td>${esc(a.at)}</td></tr>`,
            )
            .join(""),
        ),
      })
    : "";
  return tr("ws19.form_print.24", {
    p: String(esc(m.title)),
    p2: String(brandHeaderHtml({ fallbackName: brand.name || m.branch, side })),
    p3: String(esc(m.title)),
    p4: String(m.teacherCopy ? tr("ws19.form_print.30") : ""),
    p5: String(
      facts
        .filter(([, v]) => v)
        .map(([k, v]) => `<div><b>${k}:</b> ${esc(v)}</div>`)
        .join(""),
    ),
    secs: String(card ? `<div class="card">${secs}</div>` : secs),
    acts: String(acts),
    dir: isRtlLang() ? "rtl" : "ltr",
    lang: getLang(),
    p6: String(esc(m.source)),
  });
}

/** Print the exact HTML shown in the preview frame (the user may choose «Save as PDF»). */
export function printFrame(frame: HTMLIFrameElement | null) {
  const w = frame?.contentWindow;
  if (!w) throw new Error(tr("ws19.form_print.25"));
  w.focus();
  w.print();
}
