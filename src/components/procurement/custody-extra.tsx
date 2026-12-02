import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, PlusCircle } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ask } from "@/components/confirm";
import { Pill } from "@/components/admin/shared";
import { LoadingState } from "@/components/states";
import { Field, Panel, TD, TDN, TH, THEAD, THN, TR } from "@/components/procurement/ui";
import { MOVE, fmt, sar, type Row } from "@/components/procurement/shared";
import { SupplierPick } from "@/components/procurement/suppliers";
import { arabicError } from "@/lib/session";
import { tl } from "@/i18n";

export const CTYPE = () => ({ sustainable: tl("مستدامة"), exceptional: tl("استثنائية") } as Record<string, string>);
const FIELD = () => ({ custody_type: tl("نوع العهدة"), purpose: tl("الغرض"), settle_due: tl("موعد التسوية"), supplier: tl("المورد") } as Record<string, string>);
const show = (k: string, v: unknown) => v == null || v === "" ? tl("غير محدد") : k === "custody_type" ? CTYPE()[String(v)] ?? String(v) : String(v);

/** «نوع العهدة» select (required for new custodies; old ones keep «غير محدد» until someone sets it). */
export function CustodyTypeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Field label={tl("نوع العهدة")}><select aria-label={tl("نوع العهدة")} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{tl("— اختر —")}</option><option value="sustainable">{tl("مستدامة")}</option><option value="exceptional">{tl("استثنائية")}</option></select></Field>;
}

/** Saves type/supplier right after the custody row exists (draft, by its creator — or an editor later). */
export async function saveCustodyMeta(id: string, d: Record<string, unknown>) {
  if (!Object.keys(d).length) return null;
  const h = await db.rpc("pc_custody_history", { _id: id });
  if (h.error) return h.error;
  const { error } = await db.rpc("pc_custody_update", { _id: id, _d: d, _rev: (h.data as Row).rev });
  return error;
}

export function CustodyExtra({ id, orgId, purpose, due }: { id: string; orgId: string; purpose: string; due: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pc-custody-history", id], queryFn: async () => { const { data, error } = await db.rpc("pc_custody_history", { _id: id }); if (error) throw error; return data as Row; } });
  const [edit, setEdit] = useState<Row | null>(null);
  const [top, setTop] = useState<{ amount: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());
  const inv = () => void qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("pc-") });
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data) return null;
  const h = q.data;
  async function saveEdit() {
    if (!edit || busy) return; setBusy(true);
    const { error } = await db.rpc("pc_custody_update", { _id: id, _d: edit, _rev: h.rev });
    setBusy(false);
    if (error) toast.error(arabicError(error)); else { toast.success(tl("حُفظ تعديل العهدة")); setEdit(null); inv(); }
  }
  async function topup() {
    if (!top || busy) return;
    const amt = Number(top.amount);
    if (!(amt > 0)) { toast.error(tl("أدخل مبلغ التعزيز")); return; }
    if (!(await ask(`${tl("تعزيز العهدة بمبلغ")} ${sar(amt)}؟ ${tl("الرصيد بعد التعزيز")}: ${sar(Number(h.balance) + amt)}`))) return;
    setBusy(true);
    const { data, error } = await db.rpc("pc_custody_topup", { _id: id, _amount: amt, _note: top.note, _key: key.current });
    setBusy(false);
    if (error) { toast.error(arabicError(error)); return; }
    key.current = crypto.randomUUID();
    toast.success(`${tl("عُزّزت العهدة")}: ${sar((data as Row).before)} ← ${sar((data as Row).after)}`); setTop(null); inv();
  }
  const edits = (h.edits as Row[]).filter((e) => e.action === "edit");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 text-sm">
        <span>{tl("نوع العهدة")}: {h.custody_type ? <Pill tone="ok">{CTYPE()[h.custody_type]}</Pill> : <Pill tone="muted">{tl("غير محدد")}</Pill>}</span>
        <span>{tl("المورد")}: <b>{h.supplier_name ?? "—"}</b>{h.supplier_vat ? <span className="ms-1 text-muted-foreground" dir="ltr">({h.supplier_vat})</span> : null}</span>
        <span>{tl("الرصيد الحالي")}: <b className="tabular-nums">{sar(h.balance)}</b></span>
        <div className="ms-auto flex gap-2">
          {h.can_edit && <Button size="sm" variant="outline" onClick={() => setEdit({ custody_type: h.custody_type ?? "", purpose, settle_due: due, supplier_id: h.supplier_id ?? "" })}><Pencil className="size-4" />{tl("تعديل العهدة")}</Button>}
          {h.can_topup && <Button size="sm" onClick={() => setTop({ amount: "", note: "" })}><PlusCircle className="size-4" />{tl("تعزيز العهدة")}</Button>}
        </div>
      </div>
      {edit && (
        <Panel title={tl("تعديل العهدة")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <CustodyTypeSelect value={edit.custody_type} onChange={(v) => setEdit({ ...edit, custody_type: v })} />
            <Field label={tl("موعد التسوية")}><Input type="date" value={edit.settle_due ?? ""} onChange={(e) => setEdit({ ...edit, settle_due: e.target.value })} /></Field>
            <Field label={tl("الغرض")} className="sm:col-span-2"><Input value={edit.purpose} onChange={(e) => setEdit({ ...edit, purpose: e.target.value })} /></Field>
            <div className="sm:col-span-2"><SupplierPick orgId={orgId} value={edit.supplier_id} keep={h.supplier_id ? { id: h.supplier_id, name: h.supplier_name, vat_no: h.supplier_vat } : null} onChange={(s) => setEdit({ ...edit, supplier_id: s?.id ?? "" })} /></div>
          </div>
          <div className="mt-3 flex gap-2"><Button disabled={busy} onClick={() => void saveEdit()}>{tl("حفظ")}</Button><Button variant="outline" onClick={() => setEdit(null)}>{tl("إلغاء")}</Button></div>
        </Panel>
      )}
      {top && (
        <Panel title={tl("تعزيز العهدة")}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={tl("مبلغ التعزيز")}><Input aria-label={tl("مبلغ التعزيز")} inputMode="decimal" dir="ltr" value={top.amount} onChange={(e) => setTop({ ...top, amount: e.target.value })} /></Field>
            <Field label={tl("ملاحظة")} className="sm:col-span-2"><Input aria-label={tl("ملاحظة")} value={top.note} onChange={(e) => setTop({ ...top, note: e.target.value })} /></Field>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{tl("الرصيد قبل التعزيز")}: {sar(h.balance)} · {tl("بعده")}: {sar(Number(h.balance) + (Number(top.amount) || 0))}</p>
          <div className="mt-3 flex gap-2"><Button disabled={busy} onClick={() => void topup()}>{tl("تنفيذ التعزيز")}</Button><Button variant="outline" onClick={() => setTop(null)}>{tl("إلغاء")}</Button></div>
        </Panel>
      )}
      <Panel title={tl("سجل حركات العهدة")} count={h.moves.length + edits.length} flush>
        <div className="overflow-x-auto"><table className="w-full text-sm" data-testid="custody-history">
          <thead className={THEAD}><tr><th className={TH}>{tl("التاريخ والوقت")}</th><th className={TH}>{tl("الحركة")}</th><th className={TH}>{tl("المنفّذ")}</th><th className={THN}>{tl("المبلغ")}</th><th className={THN}>{tl("الرصيد قبل")}</th><th className={THN}>{tl("الرصيد بعد")}</th><th className={TH}>{tl("التفا��يل")}</th></tr></thead>
          <tbody>
            {[...(h.moves as Row[]).map((m) => ({ at: m.at, m })), ...edits.map((e) => ({ at: e.at, e }))].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((x, i) => "m" in x ? (
              <tr key={i} className={TR}><td className={`${TD} whitespace-nowrap`}>{fmt(x.m.at)}</td><td className={TD}>{x.m.kind === "topup" ? tl("تعزيز العهدة") : MOVE[x.m.kind] ?? x.m.kind}</td><td className={TD}>{x.m.actor}</td>
                <td className={TDN}>{sar(x.m.amount)}</td><td className={TDN}>{sar(x.m.before)}</td><td className={`${TDN} font-semibold`}>{sar(x.m.after)}</td><td className={TD}>{x.m.note ?? ""}</td></tr>
            ) : (
              <tr key={i} className={TR}><td className={`${TD} whitespace-nowrap`}>{fmt(x.e.at)}</td><td className={TD}>{tl("تعديل بيانات")}</td><td className={TD}>{x.e.actor}</td><td className={TDN}>—</td><td className={TDN}>—</td><td className={TDN}>—</td>
                <td className={TD}>{Object.keys(x.e.after ?? {}).map((k) => <span key={k} className="block">{FIELD()[k] ?? k}: {show(k, x.e.before?.[k])} ← {show(k, x.e.after[k])}</span>)}</td></tr>
            ))}
          </tbody></table></div>
      </Panel>
    </div>
  );
}
