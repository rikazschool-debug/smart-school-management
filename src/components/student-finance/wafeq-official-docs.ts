import { brandHeaderHtml } from "@/lib/export-brand";
import {
  receiptFeeLines,
  receiptMoney,
  RECEIPT_FIELD,
  UNAVAILABLE,
  type OfficialReceipt,
  type OfficialStatementLine,
} from "@/lib/wafeq/official-documents";
const h = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
const G = "#1f5f4f";
const box = (
  title: string,
  rows: [string, unknown][],
) => `<div style="flex:1;border:1px solid #d9e2df;border-radius:10px;overflow:hidden"><div style="background:#eef4f2;color:${G};font-weight:700;font-size:12px;padding:6px 12px">${h(title)}</div>
<table style="width:100%;border-collapse:collapse;font-size:12px">${rows.map(([k, v]) => `<tr><td style="padding:5px 12px;color:#667;width:38%;border-top:1px solid #eef1f0">${h(k)}</td><td style="padding:5px 12px;font-weight:700;border-top:1px solid #eef1f0"><bdi>${h(v ?? UNAVAILABLE)}</bdi></td></tr>`).join("")}</table></div>`;
const TH = `padding:7px 10px;text-align:right;font-size:11px;background:${G};color:#fff`,
  TD = `padding:7px 10px;border-bottom:1px solid #e5ebe9;font-size:12px`;
/** Rikaz receipt design; every financial value is the Wafeq payment's own field. */
export function officialReceiptHtml(
  r: OfficialReceipt,
  o: { school: string; student: string; studentNumber: string | null },
) {
  if (r.identity)
    o = {
      school: r.identity.school ?? "",
      student: r.identity.student ?? "",
      studentNumber: r.identity.studentNumber,
    };
  const state = r.confirmed
    ? r.missing.length
      ? "مطابقة السند غير مكتملة"
      : "مؤكد في وافق"
    : "بانتظار تأكيد وافق";
  const detail = (title: string, rows: [string, unknown][]) =>
    `<section class="receipt-panel"><h3>${h(title)}</h3><dl>${rows.map(([label, value]) => `<div class="receipt-field"><dt>${h(label)}</dt><dd><bdi>${h(value ?? UNAVAILABLE)}</bdi></dd></div>`).join("")}</dl></section>`;
  const currency = r.currency === "SAR" ? "ريال سعودي" : r.currency;
  const feeLines = receiptFeeLines(r);
  return `<article class="receipt-paper" dir="rtl"><style>
  .receipt-paper{--receipt-green:#1f5f4f;--receipt-ink:#1f2a44;--receipt-muted:#64736e;--receipt-line:#dce6e1;font-family:Cairo,sans-serif;color:var(--receipt-ink);font-size:13px;line-height:1.8;overflow-wrap:anywhere;background:#fff}
  .receipt-paper *{box-sizing:border-box}.receipt-paper .receipt-title{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:20px 0;padding-bottom:14px;border-bottom:1px solid var(--receipt-line)}.receipt-paper h2{font-size:30px;line-height:1.4;font-weight:800;margin:0}.receipt-paper .receipt-state{border:1px solid var(--receipt-line);background:#f1f7f4;color:var(--receipt-green);border-radius:4px;padding:5px 12px;font-size:11px;font-weight:700;white-space:nowrap}.receipt-paper .receipt-state.pending{color:#92400e;background:#fff7ed;border-color:#fed7aa}
  .receipt-paper .receipt-amounts{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--receipt-line);border-radius:4px;overflow:hidden;margin:22px 0 18px;border-top:3px solid var(--receipt-green);break-inside:avoid}.receipt-paper .receipt-amount{padding:18px 24px;background:#f1f6f3;color:var(--receipt-ink)}.receipt-paper .receipt-remaining{background:#fff;color:var(--receipt-ink);border-inline-start:1px solid var(--receipt-line)}.receipt-paper .amount-label{font-size:14px;font-weight:700}.receipt-paper .amount-value{display:block;font-size:36px;line-height:1.5;font-weight:800;color:var(--receipt-green);font-variant-numeric:tabular-nums}.receipt-paper .receipt-remaining .amount-value{color:var(--receipt-green);font-size:34px}.receipt-paper .currency{font-size:12px}.receipt-paper .balance-note{font-size:10px;color:var(--receipt-muted);line-height:1.7;margin:8px 0 0}
  .receipt-paper .receipt-data{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px}.receipt-paper .receipt-panel{border:1px solid var(--receipt-line);border-radius:4px;overflow:hidden;break-inside:avoid}.receipt-paper h3{font-size:13px;font-weight:800;margin:0;padding:10px 16px;background:#fff;border-bottom:2px solid var(--receipt-line);color:var(--receipt-green)}.receipt-paper dl{margin:0;padding:2px 16px}.receipt-paper .receipt-field{display:grid;grid-template-columns:minmax(90px,35%) minmax(0,1fr);gap:12px;padding:9px 0;border-bottom:1px solid #edf1ef}.receipt-paper .receipt-field:last-child{border-bottom:0}.receipt-paper dt{font-size:11px;color:var(--receipt-muted)}.receipt-paper dd{margin:0;font-size:12px;font-weight:700;min-width:0}.receipt-paper .receipt-settlement{margin-bottom:20px;break-inside:avoid}
  .receipt-paper .receipt-fees{width:100%;border-collapse:collapse;margin-top:14px;border:1px solid var(--receipt-line);table-layout:fixed}.receipt-paper .receipt-fees th{background:#f1f6f3;color:var(--receipt-green);padding:10px 16px;text-align:right;font-size:12px;border-bottom:1px solid var(--receipt-line)}.receipt-paper .receipt-fees td{padding:10px 16px;border-bottom:1px solid var(--receipt-line);font-size:12px}.receipt-paper .receipt-fees th:last-child,.receipt-paper .receipt-fees td:last-child{width:28%;text-align:left;font-variant-numeric:tabular-nums}.receipt-paper .receipt-fees tbody tr:nth-child(even){background:#fafcfb}
  .receipt-paper .receipt-missing{font-size:11px;color:#92400e;background:#fff7ed;border:1px solid #fed7aa;border-radius:6px;padding:8px 12px;margin:14px 0}.receipt-paper .receipt-signatures{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:26px;break-inside:avoid}.receipt-paper .receipt-signature{min-height:112px;padding:12px 16px;border-top:2px solid var(--receipt-line);color:var(--receipt-muted);font-size:12px}.receipt-paper .receipt-stamp{border:1px dashed #afc3b9;border-radius:4px;text-align:center}.receipt-paper .signature-line{width:70%;border-bottom:1px solid var(--receipt-line);margin-top:56px}.receipt-paper .receipt-footer{border-top:1px solid var(--receipt-line);padding-top:10px;margin-top:18px;font-size:10px;color:var(--receipt-muted);text-align:center}
  .receipt-paper .receipt-title{padding:10px 0 18px;margin:14px 0 18px;border-bottom:2px solid var(--receipt-ink)}.receipt-paper h2{font-size:32px;letter-spacing:.2px}.receipt-paper .receipt-panel{border:0;border-radius:0}.receipt-paper h3{background:#f3f6f5;border-bottom:0;border-inline-start:3px solid var(--receipt-green);font-size:14px;padding:9px 14px}.receipt-paper dl{padding:4px 14px}.receipt-paper dt{font-size:12px}.receipt-paper dd{font-size:13px}.receipt-paper .receipt-student-column > .receipt-panel .receipt-field:first-child dd{font-size:16px}.receipt-paper .receipt-student-column{min-width:0;display:flex;flex-direction:column;gap:14px}.receipt-paper .receipt-settlement{margin-bottom:0}.receipt-paper .receipt-settlement dl{display:block}.receipt-paper .receipt-data{align-items:start}.receipt-paper .receipt-settlement .receipt-field:last-child{border-bottom:1px solid #edf1ef}.receipt-paper .receipt-description{margin:16px 0 14px;break-inside:avoid}.receipt-paper .receipt-description h3{background:#fff;color:var(--receipt-green);border:0;border-bottom:1px solid var(--receipt-line);border-inline-start:0;padding:0 0 8px;font-size:14px}.receipt-paper .receipt-fees{margin-top:0;border:0;border-top:1px solid #dce6e1;border-bottom:1px solid #dce6e1}.receipt-paper .receipt-fees th{background:#f3f6f5;color:var(--receipt-muted);font-size:12px;font-weight:700;padding:10px 16px;border-bottom:1px solid #e7eeea}.receipt-paper .receipt-fees td{font-size:15px;padding:14px 16px;font-weight:600;line-height:1.9;vertical-align:middle;border-bottom-color:#e7eeea}.receipt-paper .receipt-fees td:last-child{font-size:20px;font-weight:700;color:var(--receipt-green);border-inline-start:0;background:#fff;white-space:nowrap}.receipt-paper .receipt-fees tbody tr:nth-child(even){background:#fff}.receipt-paper .receipt-fees tr:last-child td{border-bottom:0}.receipt-paper .receipt-amounts{border:0;border-top:2px solid var(--receipt-ink);border-bottom:1px solid var(--receipt-line);border-radius:0}.receipt-paper .receipt-amount{background:#fff}.receipt-paper .receipt-amount:first-child{background:#f1f6f3}.receipt-paper .receipt-signature{font-size:13px;color:var(--receipt-ink)}
  @media screen and (max-width:600px){.receipt-paper .receipt-data{grid-template-columns:1fr;gap:14px}.receipt-paper .receipt-settlement dl{grid-template-columns:1fr}.receipt-paper .receipt-amounts{grid-template-columns:1fr}.receipt-paper .receipt-amount{padding:16px 20px}.receipt-paper .receipt-remaining{border-inline-start:0;border-top:1px solid var(--receipt-line)}.receipt-paper .receipt-title{margin:16px 0}.receipt-paper h2{font-size:26px}.receipt-paper .receipt-signatures{gap:14px}.receipt-paper .receipt-fees td,.receipt-paper .receipt-fees th{padding:9px 10px}}
  @media print{.receipt-paper{font-size:12px;print-color-adjust:exact}.receipt-paper .receipt-title{margin:16px 0}.receipt-paper .receipt-amounts{grid-template-columns:1fr 1fr}.receipt-paper .receipt-data{grid-template-columns:1fr 1fr}.receipt-paper .receipt-amount{padding:10px 18px}.receipt-paper .receipt-field{padding:6px 0}.receipt-paper h3{padding:8px 16px}.receipt-paper .receipt-data{gap:16px;margin-bottom:14px}.receipt-paper .receipt-amounts{margin-bottom:16px}.receipt-paper .receipt-signatures{margin-top:18px}.receipt-paper .receipt-signature{min-height:96px}.receipt-paper .signature-line{margin-top:42px}.receipt-paper .receipt-footer{margin-top:10px}.receipt-paper .receipt-description{margin:14px 0}.receipt-paper .receipt-fees td{padding:8px 14px;line-height:1.7}.receipt-paper .receipt-fees th{padding:8px 14px}.receipt-paper .receipt-title{padding-bottom:12px}.receipt-paper .receipt-signature{min-height:82px}.receipt-paper .signature-line{margin-top:32px}.receipt-paper .receipt-amounts{margin-top:16px}}
  </style>${brandHeaderHtml({ fallbackName: o.school, side: `رقم سند وافق: <bdi dir="ltr"><b>${h(r.confirmed ? (r.number ?? "") : "")}</b></bdi><br>التاريخ: <bdi dir="ltr">${h(r.date ?? "")}</bdi>` })}
  <div class="receipt-title"><h2>سند قبض</h2><span class="receipt-state${r.confirmed ? "" : " pending"}">${state}</span></div>
  <div class="receipt-data"><div class="receipt-student-column">${detail("بيانات الطالب", [
    ["اسم الطالب", o.student],
    ["رقم الطالب في ركاز", o.studentNumber ?? "—"],
    ["العميل في وافق", r.customer],
    ...(r.identity
      ? ([
          ["اسم ولي الأمر", r.identity.guardianName ?? "غير متاح من السجل المصرح به"],
          ["رقم هوية ولي الأمر", r.identity.guardianId ?? "غير متاح من السجل المصرح به"],
        ] as [string, unknown][])
      : []),
  ])}${
    r.settlement
      ? `<section class="receipt-settlement">${detail("بيانات المسدد والسداد", [
          [
            "وسيلة السداد",
            (
              {
                cash: "نقدًا",
                bank: "تحويل بنكي",
                mada: "مدى",
                credit_card: "بطاقة ائتمانية",
                electronic: "دفع إلكتروني",
                other: "أخرى",
              } as Record<string, string>
            )[r.settlement.method ?? ""] ??
              r.settlement.method ??
              "غير مسجلة",
          ],
          ["مرجع السداد", r.settlement.reference ?? "—"],
          ["ملاحظات السداد", r.settlement.notes ?? "—"],
        ])}</section>`
      : ""
  }</div>${detail("بيانات السداد من وافق", [
    ["رقم السند", r.confirmed ? r.number : ""],
    ["اسم المسدد", r.payerName ?? r.settlement?.payerName ?? "غير مسجل"],
    ["التاريخ", r.date],
    ["طريقة السداد", r.method],
    ["العملة", currency],
    ["المدرسة", o.school],
  ])}</div>
  ${r.identity?.guardianNotice ? `<p class="balance-note">${h(r.identity.guardianNotice)}</p>` : ""}
  <section class="receipt-description"><h3>البيان — المبلغ يخص</h3><table class="receipt-fees"><thead><tr><th>نوع الرسوم وتفاصيل السداد</th><th>المبلغ المسدد</th></tr></thead><tbody>${feeLines.map((l) => `<tr><td>${h(l.description)}</td><td><bdi dir="ltr">${h(receiptMoney(l.amount) ?? UNAVAILABLE)}</bdi></td></tr>`).join("")}</tbody></table></section>
  <div class="receipt-amounts"><div class="receipt-amount"><div class="amount-label">إجمالي السند</div><bdi dir="ltr" class="amount-value">${h(receiptMoney(r.amount) ?? UNAVAILABLE)}</bdi><div class="currency">${h(currency)}</div></div><div class="receipt-amount receipt-remaining"><div class="amount-label">المبلغ المتبقي على الفواتير</div><bdi dir="ltr" class="amount-value">${h(receiptMoney(r.remaining) ?? UNAVAILABLE)}</bdi><div class="currency">ريال سعودي</div><p class="balance-note">الرصيد الحالي حسب آخر قراءة من وافق، وليس الرصيد وقت إصدار السند</p></div></div>
  ${r.missing.length ? `<div class="receipt-missing">حقول غير متاحة من المصدر: ${h(r.missing.map((k) => RECEIPT_FIELD[k] ?? k).join("، "))}</div>` : ""}
  <div class="receipt-signatures"><div class="receipt-signature">التوقيع<div class="signature-line"></div></div><div class="receipt-signature receipt-stamp">مكان الختم</div></div>
  <footer class="receipt-footer">البيانات المالية من سند وافق المؤكد؛ التصميم لركاز.</footer></article>`;
}
/** Rikaz statement design over Wafeq movements; amounts are exact source strings. */
export function officialStatementHtml(o: {
  school: string;
  student: string;
  studentNumber: string | null;
  guardianName?: string | null;
  guardianNotice?: string | null;
  period: string;
  opening: string;
  closing: string;
  providerClosing: string;
  matched: boolean;
  lines: OfficialStatementLine[];
}) {
  const card = (k: string, v: string) =>
    `<div style="flex:1;border:1px solid #d9e2df;border-radius:10px;padding:8px 12px"><div style="font-size:11px;color:#667">${h(k)}</div><div style="font-size:15px;font-weight:700;color:#1f2a44"><bdi dir="ltr">${h(v)}</bdi></div></div>`;
  const s = `padding:6px 8px;border-bottom:1px solid #e5ebe9;font-size:11px;overflow-wrap:anywhere;white-space:pre-line`;
  return `${brandHeaderHtml({ fallbackName: o.school, side: `عدد الحركات: <b>${o.lines.length}</b>` })}
  <div style="margin:4px 0 14px;font-size:22px;font-weight:700;color:#1f2a44">كشف حساب الطالب — من وافق</div>
  <div style="display:flex;gap:12px;margin-bottom:14px">${box("بيانات الطالب", [
    ["اسم الطالب", o.student],
    ["رقم الطالب", o.studentNumber],
    ["اسم ولي الأمر", o.guardianName ?? "غير متاح من السجل المصرح به"],
    ["المدرسة", o.school],
  ])}${box("نطاق الكشف", [
    ["الفترة", o.period],
    ["العملة", "SAR"],
    ["المطابقة", o.matched ? "مطابق لرصيد مستندات وافق" : "غير مطابق — يلزم مراجعة"],
  ])}</div>
  ${o.guardianNotice ? `<p style="font-size:11px;color:#667">${h(o.guardianNotice)}</p>` : ""}
  <div style="display:flex;gap:10px;margin-bottom:14px">${card("الرصيد الافتتاحي", o.opening)}${card("الرصيد الختامي", o.closing)}${card("رصيد مستندات وافق", o.providerClosing)}</div>
  <table style="width:100%;border-collapse:collapse;border:1px solid #d9e2df"><thead><tr>${["#", "التاريخ", "نوع الحركة", "المرجع", "البيان", "مدين", "دائن", "الرصيد"].map((t) => `<th style="${TH}">${t}</th>`).join("")}</tr></thead>
  <tbody>${o.lines.map((l, i) => `<tr><td style="${s}">${i + 1}</td><td style="${s}" dir="ltr">${h(l.date)}</td><td style="${s}">${h(l.kind)}</td><td style="${s};max-width:150px"><bdi dir="ltr">${h(l.reference || UNAVAILABLE)}</bdi></td><td style="${s}">${h(l.description)}</td><td style="${s}" dir="ltr">${h(l.debit)}</td><td style="${s}" dir="ltr">${h(l.credit)}</td><td style="${s};font-weight:700" dir="ltr">${h(l.balance)}</td></tr>`).join("") || `<tr><td colspan="8" style="${s};text-align:center;color:#888">لا توجد حركات داخل الفترة</td></tr>`}</tbody></table>
  <div style="margin-top:10px;font-size:11px;color:#667">الحركات والأرصدة من حساب العميل في وافق؛ التصميم لركاز.</div>`;
}
