import { useState } from "react";
import { useYearStructure } from "@/components/year-structure";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { SF_KEY, num } from "@/lib/student-finance/labels";
import { TRANSPORT_LABEL, TRANSPORT_TYPES, money, lazyMap, fy, fmtStamp } from "./sf-i18n";
import { amountInWords } from "@/lib/student-finance/words";
import { exportPagePdf, exportPdf, exportXlsx, printPage, printReport } from "@/lib/export";
import { brandHeaderHtml, getExportBrand, resolveExportBrand, type ExportBrand } from "@/lib/export-brand";
import { useSchoolLogo } from "@/components/school-logo";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StudentFinance } from "./student-finance";
import { useStudentSearch } from "./search";
import { useRowSelect } from "./row-select";
import { Eye } from "lucide-react";
import { t as tx, tl, useT } from "@/i18n";
import { PreviousDetail, type PrevTarget } from "./previous-detail";
import { gatewayPayment, receiptIssuer, receiptReferences } from "@/lib/student-finance/gateway-payment";
import { receiptAcademicYears, receiptInReadableYears, receiptYearLabel } from '@/lib/student-finance/receipt-history';

const STATE: Record<string, string> = lazyMap(() => ({ new: tx("sf.230"), exists: tx("sf.231"), partial: tx("sf.232"), no_price: tx("sf.233") }));


/** «تهيئة مستحقات الطلاب»: server preview first; creation only after the owner confirms (sf_bulk_apply). */
export function BulkSetup({ schoolId, yearId }: { schoolId: string; yearId: string }) { const tx = useT();
  const qc = useQueryClient();
  const [grade, setGrade] = useState("");
  // grade choices follow the year's offered structure (same source as the academic setup)
  const structure = useYearStructure(schoolId, yearId);
  const grades = { data: (structure.data?.grades ?? []).map((g) => ({ id: g.id, name: g.name, stages: { name: structure.data?.stages.find((st) => st.id === g.stage_id)?.name } })) as Row[] };
  const pv = useQuery({ enabled: !!yearId, queryKey: [...SF_KEY, "bulk", schoolId, yearId, grade], queryFn: async () => { const { data, error } = await db.rpc("sf_bulk_preview", { _school: schoolId, _year: yearId, _grade: grade || null, _students: null }); if (error) throw error; return data as Row; }, retry: false });
  const [busy, setBusy] = useState(false);
  const rows = (pv.data?.["rows"] ?? []) as Row[];
  const newCount = rows.filter((r) => r["state"] === "new").length;
  const apply = async () => {
    if (!(await ask(tx("sf.t23", { p0: newCount, p1: money(pv.data?.["new_total"]) })))) return;
    setBusy(true); const { data, error } = await db.rpc("sf_bulk_apply", { _school: schoolId, _year: yearId, _grade: grade || null, _students: null }); setBusy(false);
    if (error) toast.error(arabicError(error)); else { toast.success(tx("sf.t24", { p0: (data as Row)["obligations"], p1: (data as Row)["students"] })); void qc.invalidateQueries({ queryKey: SF_KEY }); }
  };
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{tx("sf.228")}</h2>
      <div className="flex flex-wrap gap-2">
        <select aria-label={tx("sf.124")} className={selectCls("min-w-40", true)} value={grade} onChange={(e) => setGrade(e.target.value)}><option value="">{tx("sf.342")}</option>{(grades.data ?? []).map((g) => <option key={g["id"]} value={g["id"]}>{g["stages"]?.name} — {g["name"]}</option>)}</select>
      </div>
      {pv.error ? <p className="text-sm text-muted-foreground">{arabicError(pv.error)}</p> : pv.data && <>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {[[tx("sf.234"), String(pv.data["selected"])], [tx("sf.235"), String(pv.data["existing"])], [tx("sf.236"), String(pv.data["no_price"])], [tx("sf.237"), String(newCount)], [tx("sf.238"), money(pv.data["new_total"])]].map(([l, v]) => <div key={l} className="rounded-xl border bg-card p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 font-bold">{v}</div></div>)}
        </div>
        <p className="text-xs text-muted-foreground">{pv.data["note"]} {tx("sf.m_nochange")}</p>
        <div className="max-h-80 overflow-auto rounded-2xl border bg-card">
          <table className="w-full text-sm"><thead className="sticky top-0 bg-muted/80 text-xs"><tr>{[tx("sf.000"), tx("sf.124"), tx("sf.239"), tx("sf.240"), tx("sf.241"), tx("sf.242")].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r) => <tr key={r["student_id"]} className="border-t"><td className="p-2">{r["name"]}</td><td className="p-2">{r["grade"]}</td><td className="p-2">{r["section"]}</td><td className="p-2">{(r["terms"] as number[]).map((t) => t === 1 ? tx("sf.119") : tx("sf.120")).join(tx("sf.011")) || "—"}</td><td className="p-2">{money(r["price"])}</td><td className="p-2">{STATE[r["state"]]}</td></tr>)}</tbody></table>
          {!rows.length && <p className="p-6 text-center text-sm text-muted-foreground">{tx("sf.343")}</p>}
        </div>
        <Button disabled={!newCount || busy} onClick={apply}>{tx("sf.m06", { p0: newCount })}</Button>
      </>}
    </section>
  );
}

/** Bus seats per direction from the actual subscriptions (sf_bus_occupancy). */
export function BusOccupancy({ schoolId, yearId }: { schoolId: string; yearId: string }) { const tx = useT();
  const [term, setTerm] = useState(1); const [bus, setBus] = useState<Row | null>(null);
  const q = useQuery({ enabled: !!yearId, queryKey: [...SF_KEY, "buses", schoolId, yearId, term], queryFn: async () => { const { data, error } = await db.rpc("sf_bus_occupancy", { _school: schoolId, _year: yearId, _term: term }); if (error) throw error; return data as Row[]; }, retry: false });
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{tx("sf.344")}</h2>
      <div className="flex flex-wrap gap-2">
        <select aria-label={tx("sf.113")} className={selectCls("min-w-32", true)} value={term} onChange={(e) => setTerm(Number(e.target.value))}><option value={1}>{tx("sf.095")}</option><option value={2}>{tx("sf.096")}</option></select>
      </div>
      {q.error ? <p className="text-sm text-muted-foreground">{arabicError(q.error)}</p> : <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm"><thead className="bg-muted/50 text-xs"><tr>{[tx("sf.243"), tx("sf.244"), tx("sf.034"), tx("sf.245"), tx("sf.246"), tx("sf.247"), tx("sf.248"), tx("sf.249"), tx("sf.250")].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
          <tbody>{(q.data ?? []).map((b) => <tr key={b["bus_id"]} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => setBus(b)}><td className="p-2">{b["code"]} <span className="text-xs text-muted-foreground">{b["plate"]}</span></td><td className="p-2">{b["capacity"]}</td><td className="p-2">{b["students"]}</td><td className="p-2">{b["round_trip"]}</td><td className="p-2">{b["outbound"]}</td><td className="p-2">{b["return"]}</td><td className="p-2">{b["free_out"]}</td><td className="p-2">{b["free_ret"]}</td><td className="p-2 font-semibold">{b["occupancy"]}%</td></tr>)}</tbody></table>
        {!q.isLoading && !(q.data ?? []).length && <p className="p-6 text-center text-sm text-muted-foreground">{tx("sf.345")}</p>}
      </div>}
      {bus && <BusRoster bus={bus} yearId={yearId} term={term} onClose={() => setBus(null)} />}
    </section>
  );
}

const METHOD_AR: Record<string, string> = lazyMap(() => ({ cash: tx("sf.251"), bank: tx("sf.252"), mada: tx("sf.253"), credit_card: tx("sf.254"), electronic: tx("sf.255"), other: tx("sf.256") }));
const TERM_AR = (t: number) => (t === 1 ? tx("sf.095") : tx("sf.096"));
const KIND_AR: Record<string, string> = lazyMap(() => ({ tuition: tx("sf.052"), transport: tx("sf.257") }));

const gatewayReceiptRows = (s: Row): [string, string][] => {
  const p = gatewayPayment(s);
  return p ? [["بوابة الدفع", p.name], ["تاريخ تأكيد السداد", fmtStamp(p.confirmedAt, "short")], ["العملة", p.currency]] : [];
};
const receiptReferenceRows = (s: Row): [string, string][] => receiptReferences(s).map((ref) => [
  ref.source === "gateway" ? "مرجع معاملة بوابة الدفع" : gatewayPayment(s) ? "الرقم المرجعي لسجل السداد" : tx("sf.264"),
  ref.value,
]);

/** Receipt lines from the snapshot frozen at issue time — later fee changes never alter it. */
export function receiptLines(r: Row): [string, string][] {
  const s = r["snapshot"] as Row; const after = (s["after"] ?? {}) as Row; const st = (s["student"] ?? {}) as Row;
  const cls = [st["stage"], st["grade"], st["section"] && tx("sf.t25", { p0: st["section"] })].filter(Boolean).join(" — ");
  return [
    [tx("sf.085"), r["number"]], [tx("sf.258"), s["paid_at"]], [tx("sf.259"), issuedAt(r)],
    [tx("sf.077"), s["school"]], [tx("sf.000"), st["name"]], [tx("sf.260"), st["national_id"] ?? "—"], ...(st["csmart_no"] ? [[tx("sf.261"), st["csmart_no"]]] : []),
    ...(cls ? [[tx("sf.124"), cls]] : []), ...(st["guardian"] ? [[tx("sf.262"), st["guardian"]]] : []),
    [tx("sf.063"), s["year"] ? receiptYearLabel(s["year"]) : "—"],
    ...allocs(s).map((a) => [a.label, money(a.amount)] as [string, string]),
    [tx("sf.087"), money(s["amount"])], [tx("sf.263"), amountInWords(s["amount"])], [tx("sf.088"), METHOD_AR[s["method"]] ?? s["method"]], ...receiptReferenceRows(s),
    ...gatewayReceiptRows(s), ...(receiptIssuer(s) === null ? [] : [[tx("sf.265"), receiptIssuer(s)]]), [tx("sf.266"), money(after["recorded"])], [tx("sf.267"), money(after["remaining"])],
    [tx("sf.160"), s["notes"] || "—"], [tx("sf.268"), r["status"] === "cancelled" ? tx("sf.090") : tx("sf.269")],
  ].map(([a, b]) => [String(a), String(b ?? "—")]);
}
const issuedAt = (r: Row) => fmtStamp(r["issued_at"], "medium");
const allocs = (s: Row) => ((s["allocations"] ?? []) as Row[]).map((a) => ({ label: `${KIND_AR[a["kind"]] ?? a["kind"]} — ${TERM_AR(a["term"])}`, prev: a["year"] && a["year"] !== s["year"] ? tx("sf.t26", { p0: fy(a["year"]) }) : "", year: a["year"] ? receiptYearLabel(a["year"]) : "—", amount: a["amount"] }));
const h = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Printable receipt: letterhead, title band, student / payment sections, a simple items table and totals. Built only from the frozen snapshot. */
export function receiptHtml(r: Row, explicitBrand?: ExportBrand) {
  const s = r["snapshot"] as Row; const after = (s["after"] ?? {}) as Row; const st = (s["student"] ?? {}) as Row;
  const school = String(s["school"] ?? "");
  const currentBrand = getExportBrand();
  const receiptBrand = explicitBrand ?? { name: school, logo: currentBrand.name === school ? currentBrand.logo : null };
  const cancelled = r["status"] === "cancelled"; const G = "#1f5f4f";
  const box = (title: string, rows: [string, unknown][]) => `<div style="flex:1;border:1px solid #d9e2df;border-radius:10px;overflow:hidden">
    <div style="background:#eef4f2;color:${G};font-weight:700;font-size:12px;padding:6px 12px">${h(title)}</div>
    <table style="width:100%;border-collapse:collapse;font-size:12px">${rows.map(([k, v]) => `<tr><td style="padding:5px 12px;color:#667;width:38%;border-top:1px solid #eef1f0">${h(k)}</td><td style="padding:5px 12px;font-weight:700;border-top:1px solid #eef1f0">${h(v || "—")}</td></tr>`).join("")}</table></div>`;
  const items = allocs(s);
  const TH = `padding:7px 10px;text-align:right;font-size:11px;background:${G};color:#fff`, TDc = `padding:7px 10px;border-bottom:1px solid #e5ebe9;font-size:12px`;
  return `<article class="receipt-paper"><style>@media print{.receipt-paper{font-size:12px;line-height:1.45;break-inside:avoid}.receipt-paper table{margin-top:0}.receipt-paper td{overflow-wrap:anywhere}.receipt-paper img{max-height:24mm}}</style>${brandHeaderHtml({ brand: receiptBrand, side: `${tx("sf.e00")}<bdi dir="ltr"><b>${h(r["number"])}</b></bdi><br>${tx("sf.346")}<bdi dir="ltr">${h(s["paid_at"])}</bdi>` })}
  <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0 14px">
    <div><div style="font-size:22px;font-weight:700;color:#1f2a44">${tx("sf.347")}</div></div>
    <div style="border:2px solid ${cancelled ? "#b42318" : G};color:${cancelled ? "#b42318" : G};border-radius:999px;padding:4px 16px;font-weight:700;font-size:12px">${cancelled ? tx("sf.e01") : tx("sf.269")}</div></div>
  <div style="display:flex;gap:12px;margin-bottom:14px">
    ${box(tx("sf.e02"), [[tx("sf.086"), st["name"]], [tx("sf.260"), st["national_id"]], [tx("sf.261"), st["csmart_no"]], [tx("sf.e03"), [st["stage"], st["grade"]].filter(Boolean).join(" — ")], [tx("sf.239"), st["section"]], [tx("sf.262"), st["guardian"]]])}
    ${box(tx("sf.650"), [[tx("sf.063"), s["year"] ? receiptYearLabel(s["year"]) : ""], [tx("sf.088"), METHOD_AR[s["method"]] ?? s["method"]], ...receiptReferenceRows(s), [tx("sf.259"), issuedAt(r)], ...gatewayReceiptRows(s), ...(receiptIssuer(s) === null ? [] : [[tx("sf.265"), receiptIssuer(s)] as [string, unknown]]), [tx("sf.077"), s["school"]]])}
  </div>
  <table style="width:100%;border-collapse:collapse;border:1px solid #d9e2df;border-radius:10px;overflow:hidden">
    <thead><tr><th style="${TH};width:40px">#</th><th style="${TH}">${tx("sf.348")}</th><th style="${TH}">${tx("sf.063")}</th><th style="${TH};text-align:left">${tx("sf.087")}</th></tr></thead>
    <tbody>${items.map((a, i) => `<tr><td style="${TDc}">${i + 1}</td><td style="${TDc}">${h(a.label)}${a.prev ? ` <span style="color:#b42318;font-size:10px">(${h(a.prev)})</span>` : ""}</td><td style="${TDc}">${h(a.year)}</td><td style="${TDc};text-align:left;font-weight:700">${h(money(a.amount))}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td colspan="3" style="padding:9px 10px;font-weight:700;background:#eef4f2">${tx("sf.349")}</td><td style="padding:9px 10px;font-weight:700;background:#eef4f2;text-align:left;color:${G};font-size:14px">${h(money(s["amount"]))}</td></tr></tfoot>
  </table>
  <div style="margin-top:8px;font-size:12px;background:#faf8f3;border:1px dashed #d9d2c0;border-radius:8px;padding:7px 12px">${tx("sf.350")}<b>${h(amountInWords(s["amount"]))}</b></div>
  <div style="display:flex;gap:12px;margin-top:12px">
    ${[[tx("sf.266"), after["recorded"]], [tx("sf.643"), after["remaining"]]].map(([k, v]) => `<div style="flex:1;border:1px solid #d9e2df;border-radius:10px;padding:8px 12px"><div style="font-size:11px;color:#667">${h(k)}</div><div style="font-size:16px;font-weight:700;color:#1f2a44">${h(money(v))}</div></div>`).join("")}
  </div>
  ${s["notes"] ? `<div style="margin-top:12px;font-size:12px"><span style="color:#667">${tx("sf.351")}</span>${h(s["notes"])}</div>` : ""}
  <div style="display:flex;justify-content:space-between;margin-top:36px;font-size:12px">
    ${receiptIssuer(s) === null ? "" : `<div style="text-align:center;width:40%"><div style="color:#667">${tx("sf.265")}</div><div style="font-weight:700;margin-top:4px">${h(receiptIssuer(s))}</div><div style="border-top:1px solid #999;margin-top:28px;padding-top:4px;color:#888;font-size:10px">${tx("sf.352")}</div></div>`}
    <div style="text-align:center;width:40%"><div style="color:#667">${tx("sf.353")}</div><div style="border-top:1px solid #999;margin-top:52px;padding-top:4px;color:#888;font-size:10px">${tx("sf.354")}</div></div>
  </div></article>`;
}
async function receiptBrand(r: Row) {
  const s = r["snapshot"] as Row;
  const schoolId = String(r["school_id"] ?? "");
  const { data } = await db.from("schools").select("logo_path").eq("id", schoolId).maybeSingle();
  const path = data?.["logo_path"];
  const logo = path ? (await db.storage.from("school-logos").createSignedUrl(String(path), 60)).data?.signedUrl ?? null : null;
  return resolveExportBrand(String(s["school"] ?? ""), logo);
}
export async function receiptPdf(r: Row) { await exportPagePdf(tx("sf.t27", { p0: r["number"] }), receiptHtml(r, await receiptBrand(r))); }
export function receiptPrint(r: Row) { printPage(tx("sf.t27", { p0: r["number"] }), receiptHtml(r)); }
export function ReceiptButtons({ r }: { r: Row }) { const tx = useT();
  const [open, setOpen] = useState(false);
  const logo = useSchoolLogo(String(r["school_id"] ?? ""));
  const snapshot = r["snapshot"] as Row;
  const brand = { name: String(snapshot["school"] ?? ""), logo: logo.data ?? null };
  return <><span className="flex gap-1">
    <Button size="icon" variant="ghost" aria-label="عرض السند" title="عرض السند" onClick={() => setOpen(true)}><Eye className="size-4" /></Button>
    <Button size="sm" variant="ghost" onClick={() => void receiptPdf(r).catch((e) => toast.error(arabicError(e)))}>PDF</Button>
    <Button size="sm" variant="ghost" onClick={() => printPage(tx("sf.t27", { p0: r["number"] }), receiptHtml(r, brand))}>{tx("sf.045")}</Button>
  </span><Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[92vh] w-[96vw] max-w-4xl overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>{tx("sf.347")} {String(r["number"])}</DialogTitle></DialogHeader>
    <div data-testid="receipt-preview" className="overflow-x-auto rounded-lg border bg-background p-3 sm:p-6"><div className="min-w-[640px]" dangerouslySetInnerHTML={{ __html: receiptHtml(r, brand) }} /></div>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => void receiptPdf(r).catch((e) => toast.error(arabicError(e)))}>PDF</Button><Button variant="outline" onClick={() => printPage(tx("sf.t27", { p0: r["number"] }), receiptHtml(r, brand))}>{tx("sf.045")}</Button></div>
  </DialogContent></Dialog></>;
}

/** Receipts register with search by number/reference/name and date/method filters. */
export function ReceiptsList({ schoolId, yearId, yearName, readableYearNames, allYears = true, onAllYearsChange }: { schoolId: string; yearId: string; yearName: string; readableYearNames: string[]; allYears?: boolean; onAllYearsChange: (value: boolean) => void }) { const tx = useT();
  const [q, setQ] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [method, setMethod] = useState("");
  const [view, setView] = useState<Row | null>(null);
  const list = useQuery({ queryKey: [...SF_KEY, "receipts", schoolId, q, from, to, method, allYears ? "" : yearId], queryFn: async () => { const { data, error } = await db.rpc("sf_receipts", { _school: schoolId, _q: q || null, _from: from || null, _to: to || null, _method: method || null, _year: allYears || !yearId ? null : yearId }); if (error) throw error; return data as Row[]; }, retry: false });
  const shown = (list.data ?? []).filter(r => receiptInReadableYears(r, readableYearNames)); const rs = useRowSelect(shown.length);
  const yearScoped = !allYears && !!yearId;
  // a receipt paying two years shows its full amount, but year totals use only the part belonging to the selected year (server year_amount)
  const yAmt = (r: Row) => (r["status"] === "cancelled" ? 0 : num(r["year_amount"] ?? (r["snapshot"] as Row)["amount"]));
  const RH = [tx("sf.085"), tx("sf.031"), tx("sf.000"), tx("sf.270"), tx("sf.077"), tx("sf.123"), tx("sf.124"), tx("sf.271"), tx("sf.272"), tx("sf.273"), yearScoped ? tx("sf.274") : tx("sf.275"), tx("sf.276"), tx("sf.277"), tx("sf.084")];
  const cells = (r: Row) => { const s = r["snapshot"] as Row; const st = (s["student"] ?? {}) as Row; return [String(r["number"]), String(s["paid_at"] ?? ""), String(st["name"] ?? ""), String(st["csmart_no"] ?? "—"), String(s["school"] ?? ""), String(st["stage"] ?? ""), [st["grade"], st["section"]].filter(Boolean).join(" / "), receiptAcademicYears(r).map(receiptYearLabel).join(tx("sf.011")) || "—", s['year'] || r['collection_year'] ? receiptYearLabel(String(s['year'] || r['collection_year'])) : "—", money(s["amount"]), money(yAmt(r)), METHOD_AR[s["method"]] ?? "", String(s["ref"] || "—"), r["status"] === "cancelled" ? tx("sf.090") : tx("sf.269")]; };
  const exp = (k: "pdf" | "xlsx" | "print") => { const m = { title: tx("sf.278"), totals: true, filters: [allYears ? tx("sf.279") : fy(yearName), q, from, to].filter(Boolean) }; const rows = rs.pick(shown).map(cells); if (k === "pdf") void exportPdf(m, RH, rows).catch((e) => toast.error(arabicError(e))); else if (k === "xlsx") exportXlsx(m, RH, rows); else printReport(m, RH, rows); };
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">{tx("sf.278")}</h2>{rs.note}
        <span className="ms-auto flex gap-1"><Button size="sm" variant="outline" onClick={() => exp("pdf")}>PDF</Button><Button size="sm" variant="outline" onClick={() => exp("xlsx")}>Excel</Button><Button size="sm" variant="outline" onClick={() => exp("print")}>{tx("sf.045")}</Button></span></div>
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}><DialogContent dir="rtl" className="max-h-[92vh] w-[96vw] max-w-4xl overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>{tx("sf.347")} {String(view?.["number"] ?? "")}</DialogTitle></DialogHeader>
        {view && <><div className="rounded-xl border bg-background p-6" dangerouslySetInnerHTML={{ __html: receiptHtml(view) }} /><div className="flex justify-end"><ReceiptButtons r={view} /></div></>}</DialogContent></Dialog>
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder={tx("sf.280")} value={q} onChange={(e) => setQ(e.target.value)} />
        <Input type="date" aria-label={tx("sf.281")} className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" aria-label={tx("sf.282")} className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
        <select aria-label={tx("sf.088")} className={selectCls("min-w-32", true)} value={method} onChange={(e) => setMethod(e.target.value)}><option value="">{tx("sf.355")}</option>{Object.entries(METHOD_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allYears} onChange={(e) => onAllYearsChange(e.target.checked)} /> {tx("sf.356")}</label>
      </div>
      {list.error ? <p className="text-sm text-muted-foreground">{arabicError(list.error)}</p> : <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="p-2">{rs.head}</th>{RH.map((h) => <th key={h} className="whitespace-nowrap p-2 text-start">{h}</th>)}<th className="p-2" /></tr></thead>
          <tbody>{shown.map((r, i) => { const s = r["snapshot"] as Row; const st = (s["student"] ?? {}) as Row; return <tr key={r["id"]} className="border-t hover:bg-muted/30"><td className="p-2">{rs.cell(i)}</td><td className="p-2 font-mono" dir="ltr">{r["number"]}</td><td className="p-2">{s["paid_at"]}</td><td className="p-2">{st["name"]}</td><td className="p-2" dir="ltr">{st["csmart_no"] || "—"}</td><td className="p-2">{s["school"] || "—"}</td><td className="p-2">{st["stage"] || "—"}</td><td className="p-2">{[st["grade"], st["section"]].filter(Boolean).join(" / ") || "—"}</td><td className="p-2 font-semibold">{money(s["amount"])}</td><td className="p-2 font-semibold text-primary">{money(yAmt(r))}</td><td className="p-2">{METHOD_AR[s["method"]]}</td><td className="p-2" dir="ltr">{s["ref"] || "—"}</td><td className="p-2">{r["status"] === "cancelled" ? <span className="rounded bg-destructive/10 px-1 text-destructive">{tx("sf.090")}</span> : tx("sf.269")}</td>
            <td className="p-2"><span className="flex items-center gap-1"><Button size="icon" variant="ghost" aria-label={tx("sf.283")} title={tx("sf.283")} onClick={() => setView(r)}><Eye className="size-4" /></Button><ReceiptButtons r={r} /></span></td></tr>; })}</tbody></table>
        {!list.isLoading && !shown.length && <p className="p-6 text-center text-sm text-muted-foreground">{tx("sf.357")}</p>}
        {shown.length > 0 && <p className="border-t p-2 text-sm">{tx("sf.358")} <b>{shown.length}</b> · {yearScoped ? tx("sf.284") : tx("sf.285")}: <b>{money(shown.reduce((a, r) => a + yAmt(r), 0))}</b></p>}
      </div>}
      <p className="text-xs text-muted-foreground">{tx("sf.359")}</p>
    </section>
  );
}

const PENDING_REASON: Record<string, string> = lazyMap(() => ({ no_price: tx("sf.286"), failed: tx("sf.287"), not_created: tx("sf.288") }));
/** «طلاب لم تُنشأ مستحقاتهم» with individual or group retry through the same creation service. */
export function PendingCreation({ schoolId, yearId }: { schoolId: string; yearId: string }) { const tx = useT();
  const qc = useQueryClient();
  const q = useQuery({ enabled: !!yearId, queryKey: [...SF_KEY, "pending", schoolId, yearId], queryFn: async () => { const { data, error } = await db.rpc("sf_pending_creation", { _school: schoolId, _year: yearId }); if (error) throw error; return data as Row[]; }, retry: false });
  const retry = async (ids: string[]) => { const { data, error } = await db.rpc("sf_bulk_apply", { _school: schoolId, _year: yearId, _grade: null, _students: ids }); if (error) toast.error(arabicError(error)); else { toast.success(tx("sf.t28", { p0: (data as Row)["obligations"] })); void qc.invalidateQueries({ queryKey: SF_KEY }); } };
  const ready = (q.data ?? []).filter((r) => r["reason"] !== "no_price").map((r) => String(r["student_id"]));
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">{tx("sf.227")}</h2>
        {ready.length > 0 && <Button size="sm" onClick={() => void retry(ready)}>{tx("sf.m07", { p0: ready.length })}</Button>}</div>
      {q.error ? <p className="text-sm text-muted-foreground">{arabicError(q.error)}</p> : (q.data ?? []).length ? <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm"><thead className="bg-muted/50 text-xs"><tr>{[tx("sf.000"), tx("sf.124"), tx("sf.239"), tx("sf.038"), ""].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
          <tbody>{(q.data ?? []).map((r) => <tr key={r["student_id"]} className="border-t"><td className="p-2">{r["name"]}</td><td className="p-2">{r["grade"]}</td><td className="p-2">{r["section"]}</td><td className="p-2">{PENDING_REASON[r["reason"]]}{r["error"] ? ` — ${r["error"]}` : ""}</td><td className="p-2">{r["reason"] !== "no_price" && <Button size="sm" variant="ghost" onClick={() => void retry([r["student_id"]])}>{tx("sf.360")}</Button>}</td></tr>)}</tbody></table>
      </div> : !q.isLoading && <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{tx("sf.361")}</p>}
    </section>
  );
}

function BusRoster({ bus, yearId, term, onClose }: { bus: Row; yearId: string; term: number; onClose: () => void }) { const tx = useT();
  const q = useQuery({ queryKey: [...SF_KEY, "bus-roster", bus["bus_id"], yearId, term], queryFn: async () => { const { data, error } = await db.rpc("sf_bus_roster", { _bus: bus["bus_id"], _year: yearId, _term: term }); if (error) throw error; return data as Row[]; }, retry: false });
  const [s, setS] = useState(""); const [t, setT] = useState("");
  const rows = (q.data ?? []).filter((r) => (!s || String(r["name"]).includes(s)) && (!t || r["transport_type"] === t));
  const H = [tx("sf.000"), tx("sf.289"), tx("sf.290"), tx("sf.291"), tx("sf.292"), tx("sf.004"), tx("sf.080"), tx("sf.084")];
  const data = rows.map((r) => { const b = (r["balance"] ?? null) as Row | null; const rem = Number(b?.["remaining"] ?? 0);
    const st = r["exempt"] ? tx("sf.293") : !b ? tx("sf.294") : rem <= 0 ? tx("sf.295") : Number(b["recorded"] ?? 0) > 0 ? tx("sf.296") : tx("sf.297");
    return [String(r["name"]), TRANSPORT_LABEL[String(r["transport_type"])] ?? "—", b ? money(b["original"] ?? b["amount"] ?? b["gross"] ?? Number(b["net"] ?? 0) + Number(b["discount"] ?? 0)) : "—", b ? money(b["discount"] ?? 0) : "—", b ? money(b["net"]) : "—", b ? money(b["recorded"]) : "—", b ? money(b["remaining"]) : "—", st]; });
  const meta = { title: tx("sf.t29", { p0: String(bus["code"]) }), totals: true, filters: [TERM_AR(term), t ? TRANSPORT_LABEL[t] ?? "" : "", s].filter(Boolean) };
  return <section className="space-y-2 rounded-2xl border bg-card p-3">
    <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{tx("sf.t29", { p0: String(bus["code"]) })}</h3>
      <Input className="w-40" placeholder={tx("sf.298")} value={s} onChange={(e) => setS(e.target.value)} />
      <select aria-label={tx("sf.128")} className={selectCls("min-w-32", true)} value={t} onChange={(e) => setT(e.target.value)}><option value="">{tx("sf.362")}</option>{TRANSPORT_TYPES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
      <Button size="sm" variant="outline" onClick={() => void exportPdf(meta, H, data).catch((e) => toast.error(arabicError(e)))}>PDF</Button>
      <Button size="sm" variant="outline" onClick={() => exportXlsx(meta, H, data)}>Excel</Button>
      <Button size="sm" variant="outline" onClick={() => printReport(meta, H, data)}>{tx("sf.045")}</Button>
      <Button size="sm" variant="ghost" onClick={onClose}>{tx("sf.363")}</Button></div>
    {q.error ? <p className="text-sm text-muted-foreground">{arabicError(q.error)}</p> : <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm"><thead className="bg-muted/50 text-xs"><tr>{H.map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
        <tbody>{data.map((r, i) => <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className={"p-2 tabular-nums " + (j === 6 && c !== "—" && c !== money(0) ? "font-semibold text-destructive" : j === 7 && c === tx("sf.295") ? "font-semibold text-primary" : "")}>{j === 1 ? <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-primary">{c}</span> : c}</td>)}</tr>)}</tbody></table>
      {!q.isLoading && !data.length && <p className="p-3 text-center text-sm text-muted-foreground">{tx("sf.364")}</p>}</div>}
  </section>;
}

const ARREAR_STATE: Record<string, string> = lazyMap(() => ({ overdue: tx("sf.299"), upcoming: tx("sf.300"), no_due: tx("sf.301") }));
/** «المستحقات والمتأخرات»: overdue only after an approved due date has passed (server computes days late). */
export function Arrears({ schoolId, yearId }: { schoolId: string; yearId: string }) { const tx = useT();
  const q = useQuery({ queryKey: [...SF_KEY, "arrears", schoolId, yearId], queryFn: async () => { const { data, error } = await db.rpc("sf_arrears", { _school: schoolId, _year: yearId }); if (error) throw error; return data as Row[]; }, retry: false });
  const match = useStudentSearch(schoolId);
  const [s, setS] = useState(""); const [st, setSt] = useState(""); const [kind, setKind] = useState(""); const [term, setTerm] = useState(0); const [origin, setOrigin] = useState(""); const [open, setOpen] = useState<Row | null>(null);
  const rows = (q.data ?? []).filter((r) => match(s, r["student_id"], r["name"]) && (!st || r["state"] === st) && (!kind || r["kind"] === kind) && (!term || r["term"] === term) && (!origin || (origin === "prev") === !!r["previous"]));
  const H = [tx("sf.000"), tx("sf.124"), tx("sf.076"), tx("sf.113"), tx("sf.131"), tx("sf.302"), tx("sf.004"), tx("sf.080"), tx("sf.303"), tx("sf.304"), tx("sf.084")];
  const data = rows.map((r) => { const b = r["balance"] as Row; return [String(r["name"]), [r["grade"], r["section"]].filter(Boolean).join(" / "), `${fy(String(r["year"] ?? ""))}${r["previous"] ? " · " + tx("sf.547") : ""}`, TERM_AR(Number(r["term"])), KIND_AR[String(r["kind"])] ?? "", money(b["net"]), money(b["recorded"]), money(b["remaining"]), String(r["due_date"] ?? "—"), r["days_late"] == null ? "—" : String(r["days_late"]), ARREAR_STATE[String(r["state"])] ?? ""]; });
  const meta = { title: tx("sf.220"), totals: true, filters: [s, ARREAR_STATE[st] ?? "", KIND_AR[kind] ?? "", term ? TERM_AR(term) : "", origin === "prev" ? tx("sf.305") : origin === "cur" ? tx("sf.306") : ""].filter(Boolean) };
  const total = rows.filter((r) => r["state"] === "overdue").reduce((a, r) => a + Number((r["balance"] as Row)["remaining"] ?? 0), 0);
  const overdueIds = rows.filter((r) => r["state"] === "overdue").map((r) => String(r["obligation_id"])).slice(0, 500);
  const [busy, setBusy] = useState(false);
  // In-app reminder to verified guardians of the shown overdue rows; the server re-checks overdue state and sends at most once per item per day.
  async function remind() {
    if (!(await ask(tx("sf.t30", { p0: overdueIds.length }), { ok: tx("sf.307") }))) return;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("sf_remind", { _school: schoolId, _obligations: overdueIds }); if (error) throw error;
      const d = data as Row; const n = Number(d["obligations"] ?? 0);
      if (n) toast.success(tx("sf.t31", { p0: String(d["guardians"]), p1: n }));
      else toast.info(tx("sf.308"));
    } catch (e) { toast.error(arabicError(e)); } finally { setBusy(false); }
  }
  return <section className="space-y-3">
    <h2 className="text-lg font-bold">{tx("sf.220")}</h2>
    <p className="text-sm">{tx("sf.365")} <b>{money(total)}</b> {tx("sf.366")}</p>
    <div className="flex flex-wrap gap-2">
      <Input className="w-40" placeholder={tx("sf.532")} value={s} onChange={(e) => setS(e.target.value)} />
      <select aria-label={tx("sf.084")} className={selectCls("min-w-32", true)} value={st} onChange={(e) => setSt(e.target.value)}><option value="">{tx("sf.102")}</option>{Object.entries(ARREAR_STATE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select aria-label={tx("sf.131")} className={selectCls("min-w-32", true)} value={kind} onChange={(e) => setKind(e.target.value)}><option value="">{tx("sf.367")}</option><option value="tuition">{tx("sf.052")}</option><option value="transport">{tx("sf.257")}</option></select>
      <select aria-label={tx("sf.113")} className={selectCls("min-w-32", true)} value={term} onChange={(e) => setTerm(Number(e.target.value))}><option value={0}>{tx("sf.139")}</option><option value={1}>{tx("sf.095")}</option><option value={2}>{tx("sf.096")}</option></select>
      <select aria-label={tx("sf.271")} className={selectCls("min-w-36", true)} value={origin} onChange={(e) => setOrigin(e.target.value)}><option value="">{tx("sf.368")}</option><option value="cur">{tx("sf.369")}</option><option value="prev">{tx("sf.370")}</option></select>
      <Button size="sm" variant="outline" onClick={() => void exportPdf(meta, H, data).catch((e) => toast.error(arabicError(e)))}>PDF</Button>
      <Button size="sm" variant="outline" onClick={() => exportXlsx(meta, H, data)}>Excel</Button>
      <Button size="sm" variant="outline" onClick={() => printReport(meta, H, data)}>{tx("sf.045")}</Button>
      <Button size="sm" disabled={busy || !overdueIds.length} onClick={() => void remind()}>{tx("sf.m08", { p0: overdueIds.length })}</Button>
    </div>
    {q.error ? <p className="text-sm text-muted-foreground">{arabicError(q.error)}</p> : <div className="overflow-x-auto rounded-2xl border bg-card"><table className="w-full text-xs"><thead className="bg-muted/50"><tr>{H.map((h) => <th key={h} className="p-2 text-start">{h}</th>)}<th className="p-2" /></tr></thead>
      <tbody>{data.map((r, i) => <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className="p-2">{c}</td>)}<td className="p-2"><Button size="sm" variant="outline" onClick={() => setOpen(rows[i] ?? null)}>{tx("sf.371")}</Button></td></tr>)}</tbody></table>
      {!q.isLoading && !data.length && <p className="p-6 text-center text-sm text-muted-foreground">{tx("sf.372")}</p>}</div>}
    <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
      <DialogContent dir="rtl" className="max-h-[92vh] w-[96vw] max-w-6xl overflow-y-auto sm:max-w-6xl"><DialogHeader><DialogTitle>{String(open?.["name"] ?? "")}</DialogTitle></DialogHeader>{open && <StudentFinance studentId={String(open["student_id"])} />}</DialogContent>
    </Dialog>
  </section>;
}

/** Finance KPIs from sf_dashboard for the chosen year (same balances as every other finance screen; previous balances kept apart). */
export function FinanceDashboard({ schoolId, yearId, yearName }: { schoolId: string; yearId: string; yearName: string }) { const tx = useT();
  const q = useQuery({ queryKey: [...SF_KEY, "dashboard", schoolId, yearId], queryFn: async () => { const { data, error } = await db.rpc("sf_dashboard", { _school: schoolId, _year: yearId }); if (error) throw error; return data as Row; }, retry: false });
  const pend = useQuery({ queryKey: [...SF_KEY, "pending-count", schoolId, yearId], queryFn: async () => { const { data, error } = await db.rpc("sf_pending_creation", { _school: schoolId, _year: yearId }); if (error) throw error; return (data as Row[]).length; }, retry: false });
  const d = q.data ?? {}; const n = (k: string) => Number(d[k] ?? 0);
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((Math.min(a, b) * 100) / b)}%` : "—");
  const prevBase = n("previous_remaining") + n("previous_collected");
  const groups: { title: string; tone: string; items: [string, string, string?][] }[] = [
    { title: tx("sf.309"), tone: "border-s-primary", items: [[tx("sf.052"), money(n("tuition"))], [tx("sf.053"), money(n("transport"))], [tx("sf.310"), money(n("tuition") + n("transport"))], [tx("sf.054"), money(n("discount"))], [tx("sf.055"), money(n("sibling"))], [tx("sf.056"), money(n("net"))], [tx("sf.311"), money(n("previous_remaining")), "previous"], [tx("sf.312"), money(n("remaining") + n("previous_remaining"))]] },
    { title: tx("sf.313"), tone: "border-s-primary", items: [[tx("sf.057"), money(n("recorded"))], [tx("sf.314"), money(n("previous_collected"))], [tx("sf.315"), money(n("cash") + n("previous_collected"))], [tx("sf.316"), money(n("today"))], [tx("sf.317"), money(n("month"))], [tx("sf.318"), pct(n("recorded"), n("net"))], [tx("sf.319"), pct(n("previous_collected"), prevBase)]] },
    { title: tx("sf.320"), tone: "border-s-destructive", items: [[tx("sf.058"), money(n("remaining")), "arrears"], [tx("sf.321"), money(n("previous_remaining")), "previous"], [tx("sf.075"), money(n("remaining") + n("previous_remaining"))], [tx("sf.322"), money(n("overdue") + n("previous_overdue")), "arrears"], [tx("sf.061"), money(n("credit") + n("previous_credit"))]] },
    { title: tx("sf.323"), tone: "border-s-muted-foreground", items: [[tx("sf.324"), String(n("paid_full"))], [tx("sf.325"), String(n("paid_partial"))], [tx("sf.326"), String(n("unpaid"))], [tx("sf.327"), String(n("exempt"))], [tx("sf.328"), pend.isLoading ? "…" : String(pend.data ?? 0), "pending"], [tx("sf.329"), String(n("previous_students")), "previous"]] },
  ];
  const meta = { title: tx("sf.330"), filters: [fy(yearName)] };
  const [tab, setTab] = useState<string>("overview");
  const [prev, setPrev] = useState<PrevTarget | null>(null);
  const TABS: [string, string][] = [["overview", tx("sf.331")], ...groups.map((g) => [g.title, g.title] as [string, string])];
  const hero: [string, string, string][] = [[tx("sf.056"), money(n("net")), tx("sf.t32", { p0: money(n("tuition") + n("transport")) })], [tx("sf.332"), money(n("cash") + n("previous_collected")), tx("sf.t33", { p0: pct(n("recorded"), n("net")) })], [tx("sf.075"), money(n("remaining") + n("previous_remaining")), tx("sf.t34", { p0: money(n("previous_remaining")) })], [tx("sf.t90"), money(n("previous_remaining")), tx("sf.t91", { p0: money(n("previous_collected")) })], [tx("sf.333"), money(n("overdue") + n("previous_overdue")), tx("sf.t35", { p0: money(n("today")) })]];
  const daily = ((d["daily"] as Row[] | undefined) ?? []).slice().reverse(), monthly = ((d["monthly"] as Row[] | undefined) ?? []).slice().reverse();
  const exp = (kind: "pdf" | "xlsx" | "print") => { const H = [tx("sf.334"), tx("sf.335"), tx("sf.132")]; const rows = [...groups.flatMap((g) => g.items.map(([l, v]) => [g.title, l, v])), ...monthly.map((m) => [tx("sf.336"), String(m["month"]), money(m["amount"])]), ...daily.map((x) => [tx("sf.337"), String(x["day"]), money(x["amount"])])]; if (kind === "pdf") void exportPdf(meta, H, rows).catch((e) => toast.error(arabicError(e))); else if (kind === "xlsx") exportXlsx(meta, H, rows); else printReport(meta, H, rows); };
  const compare: [string, number][] = [[tx("sf.056"), n("net")], [tx("sf.004"), n("recorded")], [tx("sf.080"), n("remaining")], [tx("sf.098"), n("previous_remaining")]];
  const status: [string, number, string][] = [[tx("sf.338"), n("paid_full"), "bg-primary"], [tx("sf.296"), n("paid_partial"), "bg-accent-foreground/60"], [tx("sf.297"), n("unpaid"), "bg-destructive"], [tx("sf.293"), n("exempt"), "bg-muted-foreground/50"]];
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">{tx("sf.t36", { p0: fy(yearName) })}</h2>
      <span className="ms-auto flex gap-2"><Button size="sm" variant="outline" onClick={() => exp("pdf")}>PDF</Button><Button size="sm" variant="outline" onClick={() => exp("xlsx")}>Excel</Button><Button size="sm" variant="outline" onClick={() => exp("print")}>{tx("sf.045")}</Button></span></div>
    <div role="tablist" aria-label={tx("sf.339")} className="flex flex-wrap gap-1 rounded-xl border bg-card p-1">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={"min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors " + (tab === k ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>{l}</button>)}</div>
    {q.isLoading ? <p className="text-sm text-muted-foreground">{tx("sf.373")}</p> : q.error ? <p className="text-sm text-muted-foreground">{arabicError(q.error)}</p> : <>
      {tab === "overview" && <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{hero.map(([l, v, sub], i) => { const cls = "rounded-2xl border p-4 shadow-sm " + (i === 0 ? "border-primary bg-primary text-primary-foreground" : i === 3 ? "border-amber-500/40 bg-amber-500/5" : i === 4 ? "border-destructive/30 bg-destructive/5" : "bg-card");
        const inner = <><div className={"text-xs font-medium " + (i === 0 ? "text-primary-foreground/80" : "text-muted-foreground")}>{l}</div>
        <div className={"mt-1.5 font-display text-2xl font-bold tabular-nums " + (i === 3 ? "underline decoration-dotted underline-offset-4" : "")}>{v}</div>
        <div className={"mt-1 text-xs " + (i === 0 ? "text-primary-foreground/80" : "text-muted-foreground")}>{sub}</div></>;
        // «الرصيد السابق المتبقي» opens its breakdown by student for the same school and year
        return i === 3 ? <button key={l} type="button" data-testid="kpi-previous-remaining" aria-label={`${l}: ${tl("عرض التفاصيل")}`} onClick={() => setPrev({ studentId: null, amount: n("previous_remaining") })} className={cls + " text-start transition-colors hover:border-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"}>{inner}</button> : <div key={l} className={cls}>{inner}</div>; })}</div>}
      <PreviousDetail source={{ mode: "staff", schoolId, yearId }} target={prev} onClose={() => setPrev(null)} />
      {groups.filter((g) => tab === "overview" ? false : g.title === tab).map((g) => <div key={g.title} className="space-y-2"><h3 className="text-sm font-semibold text-muted-foreground">{g.title}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8">{g.items.map(([l, v, to]) => { const inner = <><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 font-bold tabular-nums">{v}</div></>;
          return to ? <Link key={l} to="/app/finance" search={(p: Record<string, unknown>) => ({ ...p, v: to }) as never} className={`rounded-xl border border-s-4 ${g.tone} bg-card p-3 transition-colors hover:bg-muted/40`}>{inner}</Link> : <div key={l} className={`rounded-xl border border-s-4 ${g.tone} bg-card p-3`}>{inner}</div>; })}</div></div>)}
      {tab === "overview" && <>      <div className="grid gap-3 lg:grid-cols-2">
        <Bars title={tx("sf.336")} rows={monthly.map((m) => [String(m["month"]), Number(m["amount"] ?? 0)])} />
        <Bars title={tx("sf.340")} rows={daily.map((x) => [String(x["day"]).slice(5), Number(x["amount"] ?? 0)])} />
        <Bars title={tx("sf.341")} rows={compare} />
        <div className="rounded-xl border bg-card p-3"><h3 className="mb-2 text-sm font-semibold">{tx("sf.374")}</h3>
          {status.every(([, v]) => !v) ? <p className="text-sm text-muted-foreground">{tx("sf.375")}</p> : <>
            <div className="flex h-4 overflow-hidden rounded-full bg-muted">{status.map(([l, v, c]) => v ? <div key={l} className={c} style={{ width: `${(v * 100) / status.reduce((a, [, x]) => a + x, 0)}%` }} title={`${l}: ${v}`} /> : null)}</div>
            <ul className="mt-2 grid grid-cols-2 gap-1 text-xs">{status.map(([l, v, c]) => <li key={l} className="flex items-center gap-2"><span className={`size-3 rounded-sm ${c}`} />{l}: <b>{v}</b></li>)}</ul></>}
        </div>
      </div></>}
      <p className="text-xs text-muted-foreground">{tx("sf.376")}</p></>}
  </section>;
}

/** Simple horizontal bars from real amounts; shows an empty note when there is no data. */
function Bars({ title, rows }: { title: string; rows: [string, number][] }) { const tx = useT();
  const max = Math.max(0, ...rows.map(([, v]) => v));
  return <div className="rounded-xl border bg-card p-3"><h3 className="mb-2 text-sm font-semibold">{title}</h3>
    {!rows.length || max === 0 ? <p className="text-sm text-muted-foreground">{tx("sf.377")}</p> : <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">{rows.map(([l, v]) => <li key={l} className="grid grid-cols-[5.5rem_1fr_7rem] items-center gap-2"><span className="truncate text-muted-foreground">{l}</span><span className="h-2.5 rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${(v * 100) / max}%` }} /></span><span className="text-end tabular-nums">{money(v)}</span></li>)}</ul>}
  </div>;
}
