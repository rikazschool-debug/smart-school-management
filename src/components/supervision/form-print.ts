// A4 Arabic print of a supervision record or a blank form version. The same HTML feeds the on-screen preview (iframe)
// and the print / «Save as PDF�� dialog, so preview, PDF and print always match. No signatures are generated.
import { brandHeaderHtml, getExportBrand } from "@/lib/export-brand";
import { NA, NL, riyadhText, shown, type SvField, type SvSpec } from "./model";
import { printable, recordNo } from "./forms-model";
import { tr, isRtlLang, getLang } from "@/i18n";
import { lz } from "@/i18n/lazy";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const txt = (v: unknown) => { const t = typeof v === "string" || typeof v === "number" ? String(v) : ""; return t.trim() ? `<div class="v">${esc(t)}</div>` : `<div class="v empty">—</div>`; };
type Row = Record<string, string>;
const COLS: Record<string, [string, string][]> = lz(() => ({
  goals: [["goal", tr("ws19.form_print.1")], ["indicator", tr("ws19.form_print.2")], ["baseline", tr("ws19.form_print.3")], ["target", tr("ws19.form_print.4")]],
  actions: [["action", tr("ws19.form_print.5")], ["owner", tr("ws19.form_print.6")], ["due", tr("ws19.form_print.7")], ["evidence", tr("ws19.form_print.8")]],
  recs: [["text", tr("ws19.form_print.9")], ["follow_due", tr("ws19.form_print.10")]],
}));
function value(f: SvField, v: unknown, blank: boolean): string {
  if (blank) {
    if (f.type === "indicators") return tr("ws19.form_print.11", { p: String((f.items ?? []).map((i) => tr("ws19.form_print.26", { p: String(esc(i.label)), p2: String(i.look_for ? `<div class="hint">${esc(i.look_for)}</div>` : ""), p3: String(esc((f.levels ?? []).join(" / "))) })).join("")) });
    if (COLS[f.type]) return `<table><thead><tr>${COLS[f.type]!.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>${[1, 2].map(() => `<tr>${COLS[f.type]!.map(() => "<td>&nbsp;</td>").join("")}</tr>`).join("")}</tbody></table>`;
    if (f.type === "select") return `<div class="v hint">${esc((f.options ?? []).join(" / "))}</div>`;
    return `<div class="v line${f.type === "textarea" ? " tall" : ""}"></div>`;
  }
  if (f.type === "datetime") return txt(typeof v === "string" && v ? riyadhText(v) : "");
  if (f.type === "list") { const a = (Array.isArray(v) ? v : []).filter((x) => String(x).trim()); return a.length ? `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : txt(""); }
  if (COLS[f.type]) { const rows = (Array.isArray(v) ? v : []) as Row[]; if (!rows.length) return txt("");
    return `<table><thead><tr><th style="width:5%">#</th>${COLS[f.type]!.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td>${COLS[f.type]!.map(([k]) => `<td>${esc(r[k] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`; }
  if (f.type === "indicators") { const m = (v ?? {}) as Record<string, { level?: string; state?: string; reason?: string; evidence?: string }>;
    return tr("ws19.form_print.12", { p: String((f.items ?? []).map((i) => { const e = m[i.code] ?? {};
      const lvl = e.state === NL ? tr("ws19.form_print.27") : e.state === NA ? tr("ws19.form_print.28", { p: String(e.reason ?? "") }) : e.level || "—";
      return `<tr><td>${esc(i.label)}</td><td><b>${esc(lvl)}</b>${e.level && f.level_desc?.[e.level] ? `<div class="hint">${esc(f.level_desc[e.level])}</div>` : ""}</td><td>${esc(e.evidence ?? "")}</td></tr>`; }).join("")) }); }
  return txt(v);
}

export type PrintMeta = { title: string; version: number; branch: string; recordId?: string; teacher?: string | null; author?: string; status?: string; period?: string; source: string;
  actions?: { label: string; who: string; at: string }[]; teacherCopy?: boolean; blank?: boolean };

export function formPrintHtml(spec0: SvSpec, data: Record<string, unknown>, m: PrintMeta): string {
  const spec = printable(spec0, !!m.teacherCopy); const brand = getExportBrand();
  const side = [m.recordId ? tr("ws19.form_print.13", { p: String(recordNo(m.recordId)) }) : tr("ws19.form_print.14"), tr("ws19.form_print.15", { version: String(m.version) }), m.period ? tr("ws19.form_print.16", { p: String(esc(m.period)) }) : ""].filter(Boolean).join("<br>");
  const facts: [string, string | null | undefined][] = [[tr("ws19.form_print.17"), m.branch], [tr("ws19.form_print.18"), m.teacher], [tr("ws19.form_print.19"), m.author], [tr("ws19.form_print.20"), m.status]];
  const secs = spec.sections.map((sec, i) => {
    const fields = sec.fields.filter((f) => m.blank || shown(f, data));
    return `<section class="sec${spec.print?.section_breaks && i > 0 ? " brk" : ""}"><h2>${i + 1}. ${esc(sec.title)}</h2>${fields.map((f) => `<div class="f"><div class="l">${esc(f.label)}${f.required ? " *" : ""}${m.blank && f.when ? tr("ws19.form_print.21", { p: String(esc(f.when.in ? f.when.in.join(tr("ws19.form_print.29")) : f.when.eq)) }) : ""}${m.blank && f.private ? tr("ws19.form_print.22") : ""}</div>${value(f, data[f.key], !!m.blank)}</div>`).join("")}</section>`;
  }).join("");
  const acts = (m.actions ?? []).length ? tr("ws19.form_print.23", { p: String(m.actions!.map((a) => `<tr><td>${esc(a.label)}</td><td>${esc(a.who)}</td><td>${esc(a.at)}</td></tr>`).join("")) }) : "";
  return tr("ws19.form_print.24", { p: String(esc(m.title)), p2: String(brandHeaderHtml({ fallbackName: brand.name || m.branch, side })), p3: String(esc(m.title)), p4: String(m.teacherCopy ? tr("ws19.form_print.30") : ""), p5: String(facts.filter(([, v]) => v).map(([k, v]) => `<div><b>${k}:</b> ${esc(v)}</div>`).join("")), secs: String(secs), acts: String(acts), dir: isRtlLang() ? "rtl" : "ltr", lang: getLang(), p6: String(esc(m.source)) });
}

/** Print the exact HTML shown in the preview frame (the user may choose «Save as PDF»). */
export function printFrame(frame: HTMLIFrameElement | null) { const w = frame?.contentWindow; if (!w) throw new Error(tr("ws19.form_print.25")); w.focus(); w.print(); }
