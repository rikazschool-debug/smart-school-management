import { brandHeaderHtml } from "@/lib/export-brand";
import { RECEIPT_FIELD, UNAVAILABLE, type OfficialReceipt, type OfficialStatementLine } from "@/lib/wafeq/official-documents";
const h = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const G = "#1f5f4f";
const box = (title: string, rows: [string, unknown][]) => `<div style="flex:1;border:1px solid #d9e2df;border-radius:10px;overflow:hidden"><div style="background:#eef4f2;color:${G};font-weight:700;font-size:12px;padding:6px 12px">${h(title)}</div>
<table style="width:100%;border-collapse:collapse;font-size:12px">${rows.map(([k, v]) => `<tr><td style="padding:5px 12px;color:#667;width:38%;border-top:1px solid #eef1f0">${h(k)}</td><td style="padding:5px 12px;font-weight:700;border-top:1px solid #eef1f0"><bdi>${h(v ?? UNAVAILABLE)}</bdi></td></tr>`).join("")}</table></div>`;
const TH = `padding:7px 10px;text-align:right;font-size:11px;background:${G};color:#fff`, TD = `padding:7px 10px;border-bottom:1px solid #e5ebe9;font-size:12px`;
/** Rikaz receipt design; every financial value is the Wafeq payment's own field. */
export function officialReceiptHtml(r: OfficialReceipt, o: { school: string; student: string; studentNumber: string | null }) {
  const state = r.confirmed ? "مؤكد في وافق" : "بانتظار تأكيد وافق";
  return `<article class="receipt-paper"><style>.receipt-paper{font-family:Cairo,sans-serif;overflow-wrap:anywhere}.receipt-paper .receipt-data{display:flex;gap:12px;margin-bottom:14px}@media screen and (max-width:600px){.receipt-paper .receipt-data{flex-direction:column}}</style>${brandHeaderHtml({ fallbackName: o.school, side: `رقم سند وافق: <bdi dir="ltr"><b>${h(r.confirmed ? r.number ?? "" : "")}</b></bdi><br>التاريخ: <bdi dir="ltr">${h(r.date ?? "")}</bdi>` })}
  <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0 14px"><div style="font-size:22px;font-weight:700;color:#1f2a44">سند قبض</div>
  <div style="border:2px solid ${r.confirmed ? G : "#b54708"};color:${r.confirmed ? G : "#b54708"};border-radius:999px;padding:4px 16px;font-weight:700;font-size:12px">${state}</div></div>
  <div class="receipt-data">
  ${box("بيانات الطالب", [["اسم الطالب", o.student], ["رقم الطالب في ركاز", o.studentNumber ?? "—"], ["العميل في وافق", r.customer], ...(r.payerName ? [["المسدد في وافق", r.payerName] as [string, unknown]] : [])])}
  ${box("بيانات السداد من وافق", [["رقم السند", r.confirmed ? r.number : ""], ["التاريخ", r.date], ["طريقة السداد", r.method], ["العملة", r.currency === 'SAR' ? 'ريال سعودي' : r.currency], ["المدرسة", o.school]])}</div>
  <table style="width:100%;border-collapse:collapse;border:1px solid #d9e2df"><thead><tr><th style="${TH};width:40px">#</th><th style="${TH}">الفاتورة</th><th style="${TH};text-align:left">المبلغ المخصص</th></tr></thead>
  <tbody>${r.allocations.map((a, i) => `<tr><td style="${TD}">${i + 1}</td><td style="${TD}"><bdi dir="ltr">${h(a.invoice)}</bdi></td><td style="${TD};text-align:left;font-weight:700"><bdi dir="ltr">${h(a.amount ?? UNAVAILABLE)}</bdi></td></tr>`).join("") || `<tr><td colspan="3" style="${TD};text-align:center;color:#888">لم يُرجع وافق تخصيصات لهذا السند</td></tr>`}</tbody>
  <tfoot><tr><td colspan="2" style="padding:9px 10px;font-weight:700;background:#eef4f2">إجمالي السند</td><td style="padding:9px 10px;font-weight:700;background:#eef4f2;text-align:left;color:${G};font-size:20px"><bdi dir="ltr">${h(r.amount ?? UNAVAILABLE)}</bdi><div style="font-size:11px">${h(r.currency === 'SAR' ? 'ريال سعودي' : r.currency ?? '')}</div></td></tr></tfoot></table>
  ${r.missing.length ? `<div style="margin-top:10px;font-size:12px;color:#b54708">حقول غير متاحة من المصدر: ${h(r.missing.map(k => RECEIPT_FIELD[k] ?? k).join("، "))}</div>` : ""}
  <div style="margin-top:10px;font-size:11px;color:#667">البيانات المالية من سند وافق المؤكد؛ التصميم لركاز.</div></article>`;
}
/** Rikaz statement design over Wafeq movements; amounts are exact source strings. */
export function officialStatementHtml(o: { school: string; student: string; studentNumber: string | null; period: string; opening: string; closing: string; providerClosing: string; matched: boolean; lines: OfficialStatementLine[] }) {
  const card = (k: string, v: string) => `<div style="flex:1;border:1px solid #d9e2df;border-radius:10px;padding:8px 12px"><div style="font-size:11px;color:#667">${h(k)}</div><div style="font-size:15px;font-weight:700;color:#1f2a44"><bdi dir="ltr">${h(v)}</bdi></div></div>`;
  const s = `padding:6px 8px;border-bottom:1px solid #e5ebe9;font-size:11px;overflow-wrap:anywhere;white-space:pre-line`;
  return `${brandHeaderHtml({ fallbackName: o.school, side: `عدد الحركات: <b>${o.lines.length}</b>` })}
  <div style="margin:4px 0 14px;font-size:22px;font-weight:700;color:#1f2a44">كشف حساب الطالب — من وافق</div>
  <div style="display:flex;gap:12px;margin-bottom:14px">${box("بيانات الطالب", [["اسم الطالب", o.student], ["رقم الطالب", o.studentNumber], ["المدرسة", o.school]])}${box("نطاق الكشف", [["الفترة", o.period], ["العملة", "SAR"], ["المطابقة", o.matched ? "مطابق لرصيد مستندات وافق" : "غير مطابق — يلزم مراجعة"]])}</div>
  <div style="display:flex;gap:10px;margin-bottom:14px">${card("الرصيد الافتتاحي", o.opening)}${card("الرصيد الختامي", o.closing)}${card("رصيد مستندات وافق", o.providerClosing)}</div>
  <table style="width:100%;border-collapse:collapse;border:1px solid #d9e2df"><thead><tr>${["#", "التاريخ", "نوع الحركة", "المرجع", "البيان", "مدين", "دائن", "الرصيد"].map(t => `<th style="${TH}">${t}</th>`).join("")}</tr></thead>
  <tbody>${o.lines.map((l, i) => `<tr><td style="${s}">${i + 1}</td><td style="${s}" dir="ltr">${h(l.date)}</td><td style="${s}">${h(l.kind)}</td><td style="${s};max-width:150px"><bdi dir="ltr">${h(l.reference || UNAVAILABLE)}</bdi></td><td style="${s}">${h(l.description)}</td><td style="${s}" dir="ltr">${h(l.debit)}</td><td style="${s}" dir="ltr">${h(l.credit)}</td><td style="${s};font-weight:700" dir="ltr">${h(l.balance)}</td></tr>`).join("") || `<tr><td colspan="8" style="${s};text-align:center;color:#888">لا توجد حركات داخل الفترة</td></tr>`}</tbody></table>
  <div style="margin-top:10px;font-size:11px;color:#667">الحركات والأرصدة من حساب العميل في وافق؛ التصميم لركاز.</div>`;
}
