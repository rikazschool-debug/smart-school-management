import { tl } from "@/i18n";
// Shared export helpers.
// XLSX: SheetJS, every user value written as an explicit string/number cell (never a formula), so "=..." stays text
//        and leading zeros (IDs, phones) are preserved.
// PDF:  direct download. Pages are laid out as HTML (browser shapes Arabic + RTL with the Cairo font), rendered to
//        images with html-to-image and assembled by jsPDF — no popup needed. Text in the PDF is an image (not selectable).
// Print: optional separate path (browser print dialog).
// Callers pass only already-permitted rows (fetched with the RLS-bound client) — never secrets or private file URLs.
import * as XLSX from "xlsx";
import { brandHeaderHtml, getExportBrand } from "@/lib/export-brand";

/** details: labelled lines for a single-person document (replaces the «الفلاتر» line); count: false hides «عدد السجلات». */
/** totals: append a «الإجمالي» row summing every column whose cells are all riyal amounts (string[] = headers never summed). */
export type ExportMeta = {
  title: string;
  school?: string | undefined;
  filters: string[];
  note?: string | undefined;
  details?: string[] | undefined;
  count?: boolean | undefined;
  totals?: boolean | string[] | undefined;
};
type Cell = string | number | null | undefined;

const stamp = () =>
  new Date().toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
    timeZone: "Asia/Riyadh",
  });
const fileName = (t: string, ext: string) =>
  `${t.replace(/[\\/:*?"<>|]/g, "-")}-${new Date().toISOString().slice(0, 10)}.${ext}`;
const metaLines = (m: ExportMeta, n: number) => [
  `${tl("الجهة")}: ${m.school ?? "—"}`,
  `${tl("تاريخ التصدير")}: ${stamp()}`,
  ...(m.details ?? [`${tl("الفلاتر")}: ${m.filters.join("، ") || tl("بدون")}`]),
  ...(m.note ? [m.note] : []),
  ...(m.count === false ? [] : [`${tl("عدد السجلات")}: ${n}`]),
];

/** "٥٬٠٠٠٫٠٠ ر.س" / "-1,250.50 ر.س" → 5000 / -1250.5; anything without the riyal sign stays text (IDs, phones). */
export function moneyValue(v: string): number | null {
  if (!/ر\.س/.test(v)) return null;
  const t = v
    .replace(/ر\.س/g, "")
    .replace(/[\u200e\u200f\u061c\s]/g, "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/٬|,/g, "")
    .replace(/٫/g, ".")
    .replace(/[−–]/g, "-");
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

const TOTAL = "الإجمالي";
const NEVER_SUM = ["الرصيد", "مبلغ السند", "القيمة السابقة", "القيمة الجديدة", "قبل", "بعد"];
const riyal = (n: number) =>
  `${n.toLocaleString("ar-SA-u-nu-latn", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ر.س`;
/** The exported rows plus (when meta.totals) one totals row over the same rows — sums of the shown amounts, nothing recomputed. */
export function withTotals(meta: ExportMeta, headers: string[], rows: Cell[][]): Cell[][] {
  if (!meta.totals || !rows.length) return rows;
  // running balances, receipt face values (a receipt may span years) and before/after values are never added up
  const skip = [...NEVER_SUM, ...(Array.isArray(meta.totals) ? meta.totals : [])];
  const t: Cell[] = headers.map(() => "");
  let any = false;
  headers.forEach((h, i) => {
    if (i === 0 || skip.includes(h)) return;
    const vals = rows
      .map((r) => r[i])
      .filter((v) => v !== null && v !== undefined && v !== "" && v !== "—");
    const nums = vals.map((v) => (typeof v === "string" ? moneyValue(v) : null));
    if (!vals.length || nums.some((n) => n === null)) return;
    t[i] = riyal(Math.round((nums as number[]).reduce((a, n) => a + n, 0) * 100) / 100);
    any = true;
  });
  if (!any) return rows;
  t[0] = TOTAL;
  return [...rows, t];
}

/** Builds the worksheet with typed cells: numbers stay numbers, everything else is a literal string cell. */
export function buildSheet(meta: ExportMeta, headers: string[], rows: Cell[][]) {
  const bn = getExportBrand().name || meta.school;
  const aoa: Cell[][] = [
    ...(bn ? [[bn]] : []),
    [meta.title],
    ...metaLines(meta, rows.length).map((l) => [l]),
    [],
    headers,
    ...withTotals(meta, headers, rows),
  ];
  const ws: XLSX.WorkSheet = {};
  aoa.forEach((r, ri) =>
    r.forEach((v, ci) => {
      if (v === null || v === undefined || v === "") return;
      const m = typeof v === "string" ? moneyValue(v) : null; // money stays summable in Excel
      ws[XLSX.utils.encode_cell({ r: ri, c: ci })] =
        typeof v === "number"
          ? { t: "n", v }
          : m !== null
            ? { t: "n", v: m, z: '#,##0.00 "ر.س"' }
            : { t: "s", v: String(v) };
    }),
  );
  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: aoa.length - 1, c: Math.max(0, headers.length - 1) },
  });
  ws["!cols"] = headers.map((h, i) => ({
    wch: Math.min(48, Math.max(h.length, ...rows.map((r) => String(r[i] ?? "").length)) + 2),
  }));
  return ws;
}

export function exportXlsx(meta: ExportMeta, headers: string[], rows: Cell[][]) {
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, buildSheet(meta, headers, rows), tl("البيانات"));
  XLSX.writeFile(wb, fileName(meta.title, "xlsx"));
}

const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
const CSS = `font-family:Cairo,sans-serif;color:#111;direction:rtl;background:#fff`;
const TABLE = `width:100%;border-collapse:collapse;font-size:11px`;
const TD = `border:1px solid #bbb;padding:4px 6px;text-align:right;vertical-align:top;word-break:break-word;white-space:normal`;

/** Shared print stylesheet. The print window used to style only <body>, so a caller that passed a plain
 *  <table> printed it borderless and at its content width — collapsed into one half of the page.
 *  Every printed document (a list or a one-page record) now gets the same table, heading and page-break rules;
 *  a caller's own inline styles still win over these defaults. */
const PRINT_CSS = `*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
table{width:100%;border-collapse:collapse;font-size:11.5px;margin-top:8px}
th,td{border:1px solid #bbb;padding:4px 6px;text-align:right;vertical-align:top;word-break:break-word;white-space:normal}
th{background:#eef3f1;font-weight:700}
thead{display:table-header-group}
tr{break-inside:avoid}
h1{font-size:18px;margin:10px 0 4px}h2{font-size:16px;margin:12px 0 6px}h3{font-size:13px;margin:14px 0 6px}
p{margin:4px 0;font-size:11px}ul{margin:4px 0;padding-inline-start:18px;font-size:11px}
img{max-width:100%}`;

function headerHtml(meta: ExportMeta, n: number) {
  return (
    brandHeaderHtml({ fallbackName: meta.school }) +
    `<div style="font-size:18px;font-weight:700;margin-bottom:4px">${esc(meta.title)}</div>` +
    metaLines(meta, n)
      .map((l) => `<div style="font-size:11px;color:#444">${esc(l)}</div>`)
      .join("")
  );
}
const theadHtml = (headers: string[]) =>
  `<thead><tr>${headers.map((h) => `<th style="${TD};background:#eef3f1;font-weight:700">${esc(h)}</th>`).join("")}</tr></thead>`;
const rowHtml = (r: Cell[], total = false) =>
  `<tr>${r.map((c) => `<td style="${TD}${total ? ";font-weight:700;background:#eef3f1" : ""}">${esc(c)}</td>`).join("")}</tr>`;

/** Direct PDF download (no popup). Landscape automatically for wide tables (> 6 columns). */
export async function exportPdf(meta: ExportMeta, headers: string[], shownRows: Cell[][]) {
  const rows = withTotals(meta, headers, shownRows),
    n = shownRows.length,
    totalAt = rows.length > n ? n : -1;
  const [{ toPng }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  await ensureCairo();
  const landscape = headers.length > 6;
  const W = landscape ? 1123 : 794,
    H = landscape ? 794 : 1123,
    PAD = 40,
    FOOT = 28;
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${W}px;${CSS}`;
  document.body.appendChild(host);
  try {
    // measure every row once inside a full-width table
    host.innerHTML = `<div style="padding:${PAD}px">${headerHtml(meta, n)}<table style="${TABLE};margin-top:10px">${theadHtml(headers)}<tbody>${rows.map((r, i) => rowHtml(r, i === totalAt)).join("")}</tbody></table></div>`;
    const headBlock = (host.querySelector("table") as HTMLElement).offsetTop;
    const theadH = (host.querySelector("thead") as HTMLElement).offsetHeight;
    const heights = [...host.querySelectorAll("tbody tr")].map(
      (tr) => (tr as HTMLElement).offsetHeight,
    );
    const pages: number[][] = [];
    let cur: number[] = [],
      used = headBlock + theadH;
    heights.forEach((h, i) => {
      const limit = H - PAD - FOOT;
      if (cur.length && used + h > limit) {
        pages.push(cur);
        cur = [];
        used = PAD + theadH;
      }
      cur.push(i);
      used += h;
    });
    pages.push(cur);
    const pdf = new jsPDF({
      orientation: landscape ? "landscape" : "portrait",
      unit: "px",
      format: [W, H],
      hotfixes: ["px_scaling"],
    });
    for (let p = 0; p < pages.length; p++) {
      const idx = pages[p]!;
      const body = idx.length
        ? idx.map((i) => rowHtml(rows[i]!, i === totalAt)).join("")
        : `<tr><td colspan="${headers.length}" style="${TD};text-align:center;padding:24px">${tl("لا توجد سجلات مطابقة للفلاتر المحددة")}</td></tr>`;
      host.innerHTML = `<div style="width:${W}px;height:${H}px;box-sizing:border-box;padding:${PAD}px;position:relative;${CSS}">
        ${p === 0 ? headerHtml(meta, n) : `<div style="font-size:11px;color:#444">${esc(meta.title)} — ${tl("تابع")}</div>`}
        <table style="${TABLE};margin-top:10px">${theadHtml(headers)}<tbody>${body}</tbody></table>
        <div style="position:absolute;bottom:14px;left:0;right:0;text-align:center;font-size:10px;color:#555">${tl("صفحة")} ${p + 1} ${tl("من")} ${pages.length}</div></div>`;
      const png = await toPng(host.firstElementChild as HTMLElement, {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        width: W,
        height: H,
      });
      if (p > 0) pdf.addPage([W, H], landscape ? "landscape" : "portrait");
      pdf.addImage(png, "PNG", 0, 0, W, H);
    }
    pdf.setProperties({ title: meta.title });
    pdf.save(fileName(meta.title, "pdf"));
    return pages.length;
  } finally {
    host.remove();
  }
}

export type LetterPdf = {
  org: string;
  title: string;
  ref: string;
  issued: string;
  body: string;
  void?: string | null;
};

/** Direct A4 PDF of one frozen letter (multi-page, RTL, Cairo). Built in the browser from text the server already allowed —
 *  never uploaded or stored, so nothing outside the session can read it. Paragraphs are measured and split across pages. */
export async function exportLetterPdf(l: LetterPdf) {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  await ensureCairo();
  const W = 794,
    H = 1123,
    PX = 68,
    PT = 72,
    FOOT = 70;
  const head =
    brandHeaderHtml({
      fallbackName: l.org,
      side: `الرقم المرجعي: <bdi dir="ltr">${esc(l.ref)}</bdi><br>تاريخ الإصدار: <bdi dir="ltr">${esc(l.issued)}</bdi>`,
    }) +
    `<div style="font-size:17px;font-weight:700;margin:6px 0 16px">${esc(l.title)}</div>
    ${l.void ? `<div style="color:#b00;font-weight:700;border:2px solid #b00;padding:4px 10px;display:inline-block;margin-bottom:12px">${esc(l.void)} — غير صالح للاستخدام</div>` : ""}`;
  const P = `font-size:15px;line-height:2.1;white-space:pre-wrap;word-break:break-word;margin:0;min-height:1em`;
  const paras = l.body.replace(/\r/g, "").split("\n");
  // escaped text; Latin dates/codes isolated LTR so RTL does not reverse them (e.g. 2023-09-01)
  const para = (t: string | undefined) =>
    String(t ?? "")
      .split(/([A-Za-z0-9][A-Za-z0-9\-/.:]*[A-Za-z0-9])/)
      .map((x, i) => (i % 2 ? `<bdi dir="ltr">${esc(x)}</bdi>` : esc(x)))
      .join("");
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${W}px;${CSS}`;
  document.body.appendChild(host);
  try {
    host.innerHTML = `<div style="padding:${PT}px ${PX}px 0">${head}<div data-lb>${paras.map((p) => `<p style="${P}">${para(p)}</p>`).join("")}</div></div>`;
    const headH = (host.querySelector("[data-lb]") as HTMLElement).offsetTop;
    const hs = [...host.querySelectorAll("p")].map((p) => (p as HTMLElement).offsetHeight);
    const pages: number[][] = [];
    let cur: number[] = [],
      used = headH;
    hs.forEach((h, i) => {
      if (cur.length && used + h > H - FOOT) {
        pages.push(cur);
        cur = [];
        used = PT + 30;
      }
      cur.push(i);
      used += h;
    });
    pages.push(cur);
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "px",
      format: [W, H],
      hotfixes: ["px_scaling"],
    });
    for (let p = 0; p < pages.length; p++) {
      const body = pages[p]!.map((i) => `<p style="${P}">${para(paras[i])}</p>`).join("");
      host.innerHTML = `<div style="width:${W}px;height:${H}px;box-sizing:border-box;padding:${PT}px ${PX}px 0;position:relative;${CSS}">
        ${p === 0 ? head : `<div style="font-size:11px;color:#444;margin-bottom:12px">${esc(l.title)} — <bdi dir="ltr">${esc(l.ref)}</bdi> — ${tl("تابع")}</div>`}
        <div>${body}</div>
        <div style="position:absolute;bottom:22px;left:${PX}px;right:${PX}px;border-top:1px solid #ccc;padding-top:6px;font-size:10px;color:#555;display:flex;justify-content:space-between">
          <span>صادر من نظام ركاز. لا يتضمن توقيعًا أو ختمًا إلكترونيًا موثقًا من جهة خارجية.</span><span>صفحة ${p + 1} من ${pages.length}</span></div></div>`;
      const img = await toJpeg(host.firstElementChild as HTMLElement, {
        quality: 0.9,
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        width: W,
        height: H,
      });
      if (p > 0) pdf.addPage([W, H], "portrait");
      pdf.addImage(img, "JPEG", 0, 0, W, H, undefined, "FAST");
    }
    pdf.setProperties({ title: `${l.title} ${l.ref}` });
    pdf.save(`${`${l.title}-${l.ref}`.replace(/[\\/:*?"<>|\s]+/g, "-")}.pdf`);
    return pages.length;
  } finally {
    host.remove();
  }
}

async function ensureCairo() {
  if (!document.querySelector('link[href*="family=Cairo"]')) {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap";
    document.head.appendChild(l);
  }
  await Promise.all([
    document.fonts.load("400 12px Cairo", "عربي"),
    document.fonts.load("700 12px Cairo", "عربي"),
  ]).catch(() => undefined);
}

/** Optional: browser print dialog (user may choose «Save as PDF»). */
export function printReport(meta: ExportMeta, headers: string[], shownRows: Cell[][]) {
  const rows = withTotals(meta, headers, shownRows),
    n = shownRows.length;
  const w = window.open("", "_blank");
  if (!w) throw new Error(tl("اسمح بالنوافذ المنبثقة للطباعة"));
  w.opener = null;
  w.document
    .write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(meta.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap" rel="stylesheet">
<style>@page{size:A4;margin:14mm 10mm 16mm;@bottom-center{content:"${tl("صفحة")} " counter(page) " ${tl("من")} " counter(pages);font:10px Cairo}}
body{${CSS};margin:0}${PRINT_CSS}</style></head><body>
${headerHtml(meta, n)}<table style="${TABLE};margin-top:10px">${theadHtml(headers)}<tbody>${rows.map((r, i) => rowHtml(r, i >= n)).join("")}</tbody></table>
<script>Promise.all([document.fonts.ready,...Array.from(document.images,img=>img.decode().catch(()=>{}))]).then(()=>print())</script></body></html>`);
  w.document.close();
}

/** One-page A4 document whose inner HTML the caller built from already-escaped values (e.g. a receipt). */
export async function exportPagePdf(title: string, html: string) {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  await ensureCairo();
  const W = 794,
    H = 1123;
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${W}px;${CSS}`;
  host.innerHTML = `<div style="width:${W}px;min-height:${H}px;box-sizing:border-box;padding:40px 44px;${CSS}">${html}</div>`;
  document.body.appendChild(host);
  try {
    const el = host.firstElementChild as HTMLElement;
    const h = Math.max(H, el.offsetHeight);
    const img = await toJpeg(el, {
      quality: 0.92,
      pixelRatio: 2,
      backgroundColor: "#ffffff",
      width: W,
      height: h,
    });
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "px",
      format: [W, h],
      hotfixes: ["px_scaling"],
    });
    pdf.addImage(img, "JPEG", 0, 0, W, h, undefined, "FAST");
    pdf.setProperties({ title });
    pdf.save(`${title.replace(/[\\/:*?"<>|\s]+/g, "-")}.pdf`);
  } finally {
    host.remove();
  }
}

/** Browser print of the same one-page document. */
export function printPage(title: string, html: string) {
  const w = window.open("", "_blank");
  if (!w) throw new Error(tl("اسمح بالنوافذ المنبثقة للطباعة"));
  w.document
    .write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap" rel="stylesheet">
<style>@page{size:A4;margin:12mm}body{${CSS};margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}${PRINT_CSS}</style></head><body>${html}
<script>document.fonts.ready.then(()=>setTimeout(()=>print(),300))</script></body></html>`);
  w.document.close();
}
