import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { calcLine, num, sar, todayRiyadh, usePcForms, type PcMe, type Row } from "@/components/procurement/shared";
import { useInvalidate } from "@/components/procurement/custody";
import { tl, useT } from "@/i18n";
import { useSuppliers } from "@/components/procurement/suppliers";

type G = { k: string; date: string; supplier: string; supplier_id: string; invoice_no: string; description: string; category_id: string; amount: string; tax: boolean; notes: string; custom: Record<string, string>; err?: string | undefined; id?: string | undefined };
const blank = (): G => ({ k: crypto.randomUUID(), date: todayRiyadh(), supplier: "", supplier_id: "", invoice_no: "", description: "", category_id: "", amount: "", tax: true, notes: "", custom: {} });

/** Spreadsheet-style entry: one row per invoice, saved together. Each row goes through the same pc_expense_save RPC (server checks, VAT, form version). */

/** Spreadsheet-style entry: one row per invoice, saved together. Each row goes through the same pc_expense_save RPC (server checks, VAT, form version). */
export function ExpenseGrid({ orgId, me, onDone, onCancel }: { orgId: string; me: PcMe; onDone?: () => void; onCancel?: () => void }) {
  const t = useT();
  const custodies = useQuery({
    queryKey: ["pc-my-open", orgId],
    queryFn: async () => { const { data, error } = await db.rpc("pc_custody_list", { _org: orgId, _status: "open", _q: null, _school: null, _mine: false, _limit: 200, _offset: 0 }); if (error) throw error; return data.rows as Row[]; },
  });
  const forms = usePcForms(orgId);
  const form = forms.data?.versions.find((v) => v.status === "published");
  const core = ((form?.core ?? forms.data?.default_core ?? []) as Row[]);
  const shown = (k: string) => { const c = core.find((x) => x.key === k); return !c || !c.hidden; };
  const label = (k: string, f: string) => core.find((x) => x.key === k)?.label || f;
  const custom = ((form?.fields ?? []) as Row[]);
  const ownSchools = me.schools.filter((s) => me.create_schools.includes(s.id));
  const [own, setOwn] = useState(false);
  const [custody, setCustody] = useState("");
  const [school, setSchool] = useState(ownSchools[0]?.id ?? "");
  const [incl, setIncl] = useState(true);
  const [rows, setRows] = useState<G[]>(() => Array.from({ length: 10 }, blank));
  const [busy, setBusy] = useState(false);
  const inv = useInvalidate();
  const sups = useSuppliers(orgId, false);
  const rate = Number(me.settings?.vat_rate ?? 15);
  const upd = (i: number, p: Partial<G>) => setRows(rows.map((r, j) => (j === i ? (r.id ? r : { ...r, ...p, err: undefined }) : r)));
  const calc = useMemo(() => rows.map((r) => calcLine(Number(r.amount) || 0, r.tax, rate, incl)), [rows, rate, incl]);
  const tot = calc.reduce((a, p) => ({ net: num(a.net + p.net), vat: num(a.vat + p.vat), total: num(a.total + p.total) }), { net: 0, vat: 0, total: 0 });
  const sel = custodies.data?.find((c) => c.id === custody);
  const filled = rows.filter((r) => r.supplier || r.description || r.amount);

  async function saveRows(): Promise<G[] | null> {
    if (!own && !custody) { toast.error(t("ws22.pc.expensegrid.1")); return null; }
    if (!filled.length) { toast.error(t("ws22.pc.expensegrid.2")); return null; }
    let ok = 0, bad = 0;
    const out: G[] = [];
    for (const r of rows) {
      if (r.id || !(r.supplier || r.description || r.amount)) { out.push(r); continue; }
      const body = { purchase_date: r.date, supplier: r.supplier, supplier_id: r.supplier_id || null, invoice_no: r.invoice_no, invoice_date: r.date, description: r.description, notes: r.notes,
        own_funds: own, custody_id: own ? null : custody, school_id: own ? school : null, benefit_school_id: null, corrects_id: null, purchase_request_id: null,
        tax_invoice: r.tax, vat_inclusive: incl, category_id: r.category_id || null, custom: r.custom,
        lines: [{ description: r.description, amount: Number(r.amount), taxable: r.tax, need_line_id: null, qty: null }] };
      const { data, error } = await db.rpc("pc_expense_save", { _org: orgId, _id: null, _d: body, _rev: 0, _key: r.k });
      const id = typeof data === "string" ? data : (data as Row | null)?.id;
      if (error || !id) { bad++; out.push({ ...r, err: error ? arabicError(error) : t("ws22.pc.expensegrid.3") }); } else { ok++; out.push({ ...r, id, err: undefined }); }
    }
    setRows(out);
    inv();
    if (ok) toast.success(t("ws22.pc.expensegrid.4", { ok }));
    if (bad) toast.error(t("ws22.pc.expensegrid.5", { bad }));
    return bad ? null : out;
  }
  async function saveAll() { setBusy(true); await saveRows(); setBusy(false); }
  async function finish() {
    setBusy(true);
    const saved = await saveRows();
    if (!saved) { setBusy(false); return; }
    let sent = 0; const errs: string[] = [];
    for (const r of saved.filter((x) => x.id)) {
      const { data: e } = await db.rpc("pc_expense_get", { _id: r.id! });
      const rev = (e as Row | null)?.rev ?? 0;
      const { error } = await db.rpc("pc_expense_action", { _id: r.id!, _action: "submit", _rev: rev, _reason: null });
      if (error) errs.push(arabicError(error)); else sent++;
    }
    setBusy(false); inv();
    if (sent) toast.success(t("ws22.pc.expensegrid.6", { sent }));
    if (errs.length) { toast.error(errs[0]!); return; }
    setRows(Array.from({ length: 10 }, blank)); onDone?.();
  }

  const cell = "h-9 rounded-none border-0 bg-transparent px-2 shadow-none focus-visible:ring-1";
  const th = "whitespace-nowrap border-b border-s px-2 py-2 text-start text-xs font-medium text-muted-foreground";
  const td = "border-b border-s p-0";
  return (
    <div className="space-y-4 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
        <h3 className="font-bold">{t("ws22.pc.expensegrid.7")}</h3>
        {form && <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">{t("ws22.pc.expensegrid.8", { version: form.version })}</span>}
        {filled.length > 0 && <span className="ms-auto text-sm text-muted-foreground">{filled.length} {t("ws22.pc.expensegrid.9")} <b className="tabular-nums text-foreground">{sar(tot.total)}</b></span>}
      </div>
      <div className="flex flex-wrap items-end gap-4 rounded-xl bg-muted/40 p-3 text-sm">
        <label className="flex items-center gap-1"><input type="radio" checked={!own} onChange={() => setOwn(false)} /> {t("ws22.pc.expensegrid.10")}</label>
        <label className="flex items-center gap-1"><input type="radio" checked={own} onChange={() => setOwn(true)} /> {t("ws22.pc.expensegrid.11")}</label>
        {!own ? (
          <div className="min-w-64"><Label>{t("ws22.pc.expensegrid.12")}</Label>
            <select className={selectCls()} value={custody} onChange={(e) => setCustody(e.target.value)}>
              <option value="">{t("ws22.pc.expensegrid.13")}</option>{(custodies.data ?? []).map((c) => <option key={c.id} value={c.id}>{t("ws22.pc.expensegrid.14", { ref: c.ref, holder: c.holder, available: sar(c.bal.available) })}</option>)}
            </select>
          </div>
        ) : (
          <div className="min-w-48"><Label>{t("ws22.mt.requests.22")}</Label><select className={selectCls()} value={school} onChange={(e) => setSchool(e.target.value)}>{ownSchools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        )}
        <label className="flex items-center gap-1"><input type="checkbox" checked={incl} onChange={(e) => setIncl(e.target.checked)} /> {t("ws22.pc.expensegrid.15")}{rate}%)</label>
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[900px] border-collapse text-sm">
          <thead className="bg-muted/50"><tr>
            <th className={th}>#</th>
            <th className={th}>{label("purchase_date", t("ws22.mt.requests.29"))}</th>
            <th className={th}>{label("supplier", t("ws22.pc.expensegrid.16"))}</th>
            {shown("invoice_no") && <th className={th}>{label("invoice_no", t("ws22.pc.expensegrid.17"))}</th>}
            <th className={th}>{label("description", t("ws22.pc.custody.81"))}</th>
            {shown("category") && me.categories.length > 0 && <th className={th}>{label("category", t("ws22.mt.requests.23"))}</th>}
            <th className={th}>{t("ws22.pc.archive.3")}</th>
            <th className={th}>{t("ws22.pc.expensegrid.18")}</th>
            {custom.map((f) => <th key={f.key} className={th}>{f.label}{f.required ? " *" : ""}</th>)}
            {shown("notes") && <th className={th}>{label("notes", t("ws22.mt.requests.222"))}</th>}
            <th className={th}>{t("ws22.pc.expensegrid.19")}</th><th className={th}>{t("ws22.pc.branchoverview.10")}</th><th className={th} />
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.k} className={r.err ? "bg-destructive/10" : r.id ? "bg-primary/5" : ""} title={r.err}>
                <td className={`${td} px-2 text-xs text-muted-foreground`}>{i + 1}</td>
                <td className={td}><Input type="date" max={todayRiyadh()} className={cell} value={r.date} onChange={(e) => upd(i, { date: e.target.value })} aria-label={t("ws22.pc.expensegrid.20", { p: i + 1 })} /></td>
                <td className={td}><select className="h-9 w-full min-w-40 bg-transparent px-2 text-sm" value={r.supplier_id} onChange={(e) => { const s = sups.data?.find((x) => x.id === e.target.value); upd(i, { supplier_id: s?.id ?? "", supplier: s?.name ?? "" }); }} aria-label={t("ws22.pc.expensegrid.21", { p: i + 1 })}>
                  <option value="">{tl("— اختر المورد —")}</option>{(sups.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                  {r.supplier_id && <span className="block px-2 pb-1 text-[11px] text-muted-foreground" dir="ltr">{tl("الرقم الضريبي")}: {sups.data?.find((x) => x.id === r.supplier_id)?.vat_no ?? "—"}</span>}</td>
                {shown("invoice_no") && <td className={td}><Input className={cell} value={r.invoice_no} onChange={(e) => upd(i, { invoice_no: e.target.value })} aria-label={t("ws22.pc.expensegrid.22", { p: i + 1 })} /></td>}
                <td className={td}><Input className={cell} value={r.description} onChange={(e) => upd(i, { description: e.target.value })} aria-label={t("ws22.pc.expensegrid.23", { p: i + 1 })} /></td>
                {shown("category") && me.categories.length > 0 && <td className={td}><select className="h-9 w-full bg-transparent px-2 text-sm" value={r.category_id} onChange={(e) => upd(i, { category_id: e.target.value })} aria-label={t("ws22.pc.expensegrid.24", { p: i + 1 })}><option value="">—</option>{me.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></td>}
                <td className={td}><Input className={`${cell} w-28 tabular-nums`} inputMode="decimal" value={r.amount} onChange={(e) => upd(i, { amount: e.target.value })} aria-label={t("ws22.pc.expensegrid.25", { p: i + 1 })} /></td>
                <td className={`${td} text-center`}><input type="checkbox" checked={r.tax} onChange={(e) => upd(i, { tax: e.target.checked })} aria-label={t("ws22.pc.expensegrid.26", { p: i + 1 })} /></td>
                {custom.map((f) => <td key={f.key} className={td}>{f.type === "choice"
                  ? <select className="h-9 w-full bg-transparent px-2 text-sm" value={r.custom[f.key] ?? ""} onChange={(e) => upd(i, { custom: { ...r.custom, [f.key]: e.target.value } })}><option value="">—</option>{(f.options ?? []).map((o: string) => <option key={o}>{o}</option>)}</select>
                  : <Input className={cell} type={f.type === "number" ? "text" : f.type === "date" ? "date" : "text"} value={r.custom[f.key] ?? ""} onChange={(e) => upd(i, { custom: { ...r.custom, [f.key]: e.target.value } })} aria-label={`${f.label} ${i + 1}`} />}</td>)}
                {shown("notes") && <td className={td}><Input className={cell} value={r.notes} onChange={(e) => upd(i, { notes: e.target.value })} aria-label={t("ws22.pc.expensegrid.27", { p: i + 1 })} /></td>}
                <td className={`${td} px-2 tabular-nums text-muted-foreground`}>{sar(calc[i]!.vat)}</td>
                <td className={`${td} px-2 tabular-nums`}>{sar(calc[i]!.total)}</td>
                <td className={td}>{rows.length > 1 && <Button size="icon" variant="ghost" aria-label={t("ws22.pc.expensegrid.28", { p: i + 1 })} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-muted/40 font-semibold"><tr>
            <td className="px-2 py-2" colSpan={99}>{t("ws22.pc.expensegrid.29")} {filled.length} {t("ws22.pc.expensegrid.30")} {sar(tot.net)} {t("ws22.pc.expensegrid.31")} {sar(tot.vat)} · <b>{sar(tot.total)}</b>{sel ? <span className="ms-2 text-xs font-normal text-muted-foreground">{t("ws22.pc.expensegrid.32", { available: sar(sel.bal.available) })}</span> : null}</td>
          </tr></tfoot>
        </table>
      </div>
      {rows.some((r) => r.err) && <ul className="space-y-0.5 text-xs text-destructive">{rows.map((r, i) => r.err && <li key={r.k}>{t("ws22.pc.expensegrid.33")} {i + 1}: {r.err}</li>)}</ul>}
      <div className="flex flex-wrap gap-2 border-t pt-4">
        {rows.length < 50 && <Button variant="outline" onClick={() => setRows([...rows, blank()])}><Plus className="size-4" />{t("ws22.pc.expensegrid.34")}</Button>}
        <Button variant="outline" disabled={busy} onClick={() => void saveAll()}>{busy ? t("ws22.pc.expensegrid.35") : t("ws22.mt.requests.223")}</Button>
        <Button disabled={busy} onClick={() => void finish()}>{t("ws22.pc.expensegrid.36")}</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>{t("ws22.mt.needpanel.23")}</Button>}
      </div>
      <p className="text-xs text-muted-foreground">{t("ws22.pc.expensegrid.37")}</p>
    </div>
  );
}
