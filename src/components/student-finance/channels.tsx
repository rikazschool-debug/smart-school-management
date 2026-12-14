import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { SF_KEY } from "@/lib/student-finance/labels";

/** «تهيئة وصلاحيات وسائل ومنافذ القبض» (owner, year-independent). All writes via sf_method_save/sf_outlet_save/sf_channel_delete. */
type Setup = { enforced: boolean; methods: Row[]; outlets: Row[]; schools: Row[]; staff: Row[]; accounts: Row[]; ledger: Row[]; bank_accounts: Row[] };
const BASE: Record<string, string> = { cash: "نقدي", mada: "مدى", credit_card: "بطاقة ائتمانية (فيزا/ماستركارد)", bank: "حوالة بنكية (تحتاج اعتماد المحاسب)", electronic: "دفع إلكتروني", other: "أخرى" };
const KIND: Record<string, string> = { cash_box: "صندوق نقدي", pos: "جهاز نقاط بيع", bank_account: "حساب بنكي", e_payment: "منفذ دفع إلكتروني", other: "أخرى" };
const call = async (fn: string, args: Row) => { const { data, error } = await db.rpc(fn as never, args as never); if (error) throw error; return data as unknown; };

export function CollectionChannels({ orgId }: { orgId: string }) {
  const qc = useQueryClient(); const key = [...SF_KEY, "channels", orgId];
  const q = useQuery({ queryKey: key, queryFn: async () => (await call("sf_channels_setup", { _org: orgId })) as Setup });
  const m = useMutation({ mutationFn: async ({ fn, args }: { fn: string; args: Row }) => call(fn, args), onSuccess: () => { toast.success("تم الحفظ"); void qc.invalidateQueries({ queryKey: SF_KEY }); }, onError: (e) => toast.error(arabicError(e)) });
  const [method, setMethod] = useState<Row | null>(null); const [outlet, setOutlet] = useState<Row | null>(null);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!; const school = (id: string) => d.schools.find((s) => s["id"] === id)?.["name"] ?? "—";
  const del = async (kind: string, r: Row) => { if (await ask(`حذف «${r["name"]}» نهائيًا؟ يُسمح بالحذف فقط إن لم يُستخدم.`, { destructive: true, ok: "حذف" })) m.mutate({ fn: "sf_channel_delete", args: { _org: orgId, _kind: kind, _id: r["id"] } }); };
  return <div className="space-y-6">
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
      <div><p className="font-bold">إلزام اختيار منفذ القبض</p><p className="text-xs text-muted-foreground">عند التفعيل لا يسجل الموظف أي سداد إلا من منفذ مصرح له به. الحوالات البنكية وحدها تحتاج اعتماد المحاسب.</p></div>
      <Button variant={d.enforced ? "default" : "outline"} onClick={() => m.mutate({ fn: "sf_channels_set_enforced", args: { _org: orgId, _on: !d.enforced } })}>{d.enforced ? "مفعّل — إيقاف" : "غير مفعّل — تفعيل"}</Button>
    </section>
    <OutletReadiness orgId={orgId} />
    <PermStatus orgId={orgId} />
    <ChannelReport orgId={orgId} />
    <section className="space-y-2" aria-labelledby="ch-m">
      <div className="flex items-center justify-between"><h3 id="ch-m" className="font-bold">وسائل القبض</h3><Button size="sm" onClick={() => setMethod({ code: "", name: "", base_method: "cash", school_ids: [] })}><Plus className="size-4" /> وسيلة جديدة</Button></div>
      <div className="overflow-x-auto rounded-2xl border bg-card"><table className="w-full text-sm"><thead className="bg-muted/50 text-xs"><tr>{["الرمز", "الاسم", "النوع", "الفروع", "الاستخدام", "الحالة", "الإجراءات"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
        <tbody>{d.methods.map((x) => <tr key={x["id"]} className="border-t"><td className="p-2 font-mono text-xs">{x["code"]}</td><td className="p-2 font-medium">{x["name"]}</td><td className="p-2 text-xs">{BASE[x["base_method"]]}</td>
          <td className="p-2 text-xs">{(x["school_ids"] as string[]).length ? (x["school_ids"] as string[]).map(school).join("، ") : "جميع الفروع"}</td><td className="p-2 text-xs">{x["used"]} عملية</td><td className="p-2 text-xs">{x["active"] ? "مفعّلة" : "معطّلة"}</td>
          <td className="p-2"><div className="flex gap-1"><Button size="sm" variant="ghost" aria-label="تعديل الوسيلة" onClick={() => setMethod(x)}><Pencil className="size-4" /></Button>
            <Button size="sm" variant="outline" onClick={() => m.mutate({ fn: "sf_method_save", args: { _org: orgId, _p: { id: x["id"], active: !x["active"] } } })}>{x["active"] ? "تعطيل" : "تفعيل"}</Button>
            {Number(x["used"]) === 0 && <Button size="sm" variant="ghost" aria-label="حذف الوسيلة" onClick={() => del("method", x)}><Trash2 className="size-4" /></Button>}</div></td></tr>)}</tbody></table>
        {!d.methods.length && <p className="p-6 text-center text-sm text-muted-foreground">لا توجد وسائل قبض بعد. أضف النقدي ومدى والحوالة وغيرها.</p>}</div>
    </section>
    <section className="space-y-2" aria-labelledby="ch-o">
      <div className="flex items-center justify-between"><h3 id="ch-o" className="font-bold">منافذ القبض</h3><Button size="sm" disabled={!d.methods.length} onClick={() => setOutlet({ code: "", name: "", kind: "cash_box", school_id: d.schools[0]?.["id"], methods: [], users: [] })}><Plus className="size-4" /> منفذ جديد</Button></div>
      <div className="overflow-x-auto rounded-2xl border bg-card"><table className="w-full text-sm"><thead className="bg-muted/50 text-xs"><tr>{["الرمز", "المنفذ", "النوع", "الفرع", "الوسائل", "المصرح لهم", "الحساب في وافق", "الحالة", "الإجراءات"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
        <tbody>{d.outlets.map((x) => <tr key={x["id"]} className="border-t"><td className="p-2 font-mono text-xs">{x["code"]}</td><td className="p-2 font-medium">{x["name"]}{x["tid"] ? <span className="block text-xs text-muted-foreground" dir="ltr">TID {x["tid"]} · MID {x["mid"] ?? "—"}</span> : null}</td>
          <td className="p-2 text-xs">{KIND[x["kind"]]}</td><td className="p-2 text-xs">{school(x["school_id"])}</td>
          <td className="p-2 text-xs">{(x["methods"] as string[]).map((id) => d.methods.find((mm) => mm["id"] === id)?.["name"]).join("، ") || "—"}</td>
          <td className="p-2 text-xs">{(x["users"] as string[]).map((id) => d.staff.find((s) => s["id"] === id)?.["name"]).join("، ") || "—"}</td>
          <td className="p-2 text-xs">{d.accounts.find((a) => a["id"] === x["wafeq_account_id"])?.["name"] ?? (x["wafeq_account_id"] ? "حساب غير متزامن" : "غير محدد")}</td>
          <td className="p-2 text-xs">{x["active"] ? "مفعّل" : "معطّل"}</td>
          <td className="p-2"><div className="flex gap-1"><Button size="sm" variant="ghost" aria-label="تعديل المنفذ" onClick={() => setOutlet(x)}><Pencil className="size-4" /></Button>
            <Button size="sm" variant="outline" onClick={() => m.mutate({ fn: "sf_outlet_save", args: { _org: orgId, _p: { id: x["id"], active: !x["active"] } } })}>{x["active"] ? "تعطيل" : "تفعيل"}</Button>
            {Number(x["used"]) === 0 && <Button size="sm" variant="ghost" aria-label="حذف المنفذ" onClick={() => del("outlet", x)}><Trash2 className="size-4" /></Button>}</div></td></tr>)}</tbody></table>
        {!d.outlets.length && <p className="p-6 text-center text-sm text-muted-foreground">لا توجد منافذ قبض بعد.</p>}</div>
      <p className="text-xs text-muted-foreground">الفروع تُقرأ مباشرة من إدارة المدارس والفروع. المنفذ أو الوسيلة المستخدمة في عمليات سابقة لا تُحذف، بل تُعطّل مع حفظ تاريخها.</p>
    </section>
    {method && <MethodDialog d={d} initial={method} pending={m.isPending} onClose={() => setMethod(null)} onSave={(p) => m.mutate({ fn: "sf_method_save", args: { _org: orgId, _p: p } }, { onSuccess: () => setMethod(null) })} />}
    {outlet && <OutletDialog d={d} initial={outlet} pending={m.isPending} onClose={() => setOutlet(null)} onSave={(p) => m.mutate({ fn: "sf_outlet_save", args: { _org: orgId, _p: p } }, { onSuccess: () => setOutlet(null) })} />}
  </div>;
}

function Checks({ label, options, value, onChange }: { label: string; options: Row[]; value: string[]; onChange: (v: string[]) => void }) {
  return <fieldset className="space-y-1 sm:col-span-2"><legend className="text-sm font-medium">{label}</legend>
    <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-lg border p-2">{options.map((o) => <label key={o["id"]} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={value.includes(o["id"])} onChange={(e) => onChange(e.target.checked ? [...value, o["id"]] : value.filter((x) => x !== o["id"]))} />{o["name"]}</label>)}</div></fieldset>;
}

function MethodDialog({ d, initial, onSave, onClose, pending }: { d: Setup; initial: Row; onSave: (p: Row) => void; onClose: () => void; pending: boolean }) {
  const [v, setV] = useState<Row>(initial); const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const ok = /^[A-Za-z0-9_-]{2,30}$/.test(String(v["code"])) && String(v["name"]).trim().length >= 2;
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent dir="rtl" className="max-w-lg"><DialogHeader><DialogTitle>{v["id"] ? "تعديل وسيلة القبض" : "وسيلة قبض جديدة"}</DialogTitle></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="mm-code">الرمز</Label><Input id="mm-code" dir="ltr" disabled={!!v["id"]} value={v["code"]} onChange={(e) => set("code", e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="mm-name">الاسم</Label><Input id="mm-name" value={v["name"]} onChange={(e) => set("name", e.target.value)} /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="mm-base">النوع</Label><select id="mm-base" disabled={Number(v["used"] ?? 0) > 0} className={selectCls("w-full")} value={v["base_method"]} onChange={(e) => set("base_method", e.target.value)}>{Object.entries(BASE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <Checks label="الفروع المسموح بها (بلا اختيار = جميع الفروع)" options={d.schools} value={v["school_ids"] as string[]} onChange={(x) => set("school_ids", x)} />
    </div>
    <Button disabled={!ok || pending} onClick={() => onSave(v)}>حفظ</Button></DialogContent></Dialog>;
}

function OutletDialog({ d, initial, onSave, onClose, pending }: { d: Setup; initial: Row; onSave: (p: Row) => void; onClose: () => void; pending: boolean }) {
  const [v, setV] = useState<Row>(initial); const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const ok = /^[A-Za-z0-9_-]{2,30}$/.test(String(v["code"])) && String(v["name"]).trim().length >= 2 && v["school_id"] && (v["methods"] as string[]).length > 0;
  const f = (k: string, label: string, ltr = false) => <div className="space-y-1"><Label htmlFor={`ou-${k}`}>{label}</Label><Input id={`ou-${k}`} dir={ltr ? "ltr" : undefined} value={v[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></div>;
  const accSel = (k: string, label: string) => <div className="space-y-1"><Label htmlFor={`ou-${k}`}>{label}</Label><select id={`ou-${k}`} className={selectCls("w-full")} value={v[k] ?? ""} onChange={(e) => set(k, e.target.value)}><option value="">غير محدد</option>{(d.ledger ?? []).map((a) => <option key={`${a["connection"]}-${a["id"]}`} value={a["id"]}>{a["code"] ? `${a["code"]} — ` : ""}{a["name"]} ({a["connection"]})</option>)}</select></div>;
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent dir="rtl" className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{v["id"] ? "تعديل منفذ القبض" : "منفذ قبض جديد"}</DialogTitle></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="ou-code">الرمز</Label><Input id="ou-code" dir="ltr" disabled={!!v["id"]} value={v["code"]} onChange={(e) => set("code", e.target.value)} /></div>
      {f("name", "اسم المنفذ")}
      <div className="space-y-1"><Label htmlFor="ou-kind">النوع</Label><select id="ou-kind" className={selectCls("w-full")} value={v["kind"]} onChange={(e) => set("kind", e.target.value)}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="ou-school">المدرسة أو الفرع</Label><select id="ou-school" disabled={Number(v["used"] ?? 0) > 0} className={selectCls("w-full")} value={v["school_id"] ?? ""} onChange={(e) => set("school_id", e.target.value)}>{d.schools.map((s) => <option key={s["id"]} value={s["id"]}>{s["name"]}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="ou-resp">الموظف المسؤول</Label><select id="ou-resp" className={selectCls("w-full")} value={v["responsible_user"] ?? ""} onChange={(e) => set("responsible_user", e.target.value)}><option value="">—</option>{d.staff.map((s) => <option key={s["id"]} value={s["id"]}>{s["name"]}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="ou-starts">تاريخ بدء الاستخدام</Label><Input id="ou-starts" type="date" value={v["starts"] ?? ""} onChange={(e) => set("starts", e.target.value)} /></div>
      {v["kind"] === "pos" && <>{f("tid", "رقم الجهاز TID", true)}{f("mid", "رقم التاجر MID", true)}</>}
      {v["kind"] === "pos" && <>{f("fee_pct", "نسبة العمولة %", true)}{f("fee_fixed", "عمولة ثابتة لكل عملية", true)}{f("fee_vat_pct", "ضريبة العمولة %", true)}{accSel("fee_wafeq_account", "حساب العمولة في وافق")}{accSel("fee_vat_wafeq_account", "حساب ضريبة العمولة في وافق")}</>}
      {v["kind"] === "cash_box" && <>{accSel("shortage_wafeq_account", "حساب عجز الصندوق في وافق")}{accSel("surplus_wafeq_account", "حساب زيادة الصندوق في وافق")}</>}
      {(v["kind"] === "pos" || v["kind"] === "bank_account") && <div className="space-y-1 sm:col-span-2"><Label htmlFor="ou-bacc">الحساب البنكي في قسم البنوك (للمطابقة)</Label><select id="ou-bacc" className={selectCls("w-full")} value={v["bank_account_id"] ?? ""} onChange={(e) => set("bank_account_id", e.target.value)}><option value="">غير مرتبط</option>{(d.bank_accounts ?? []).map((b) => <option key={b["id"]} value={b["id"]}>{b["name"]}{b["masked"] ? ` — ${b["masked"]}` : ""}</option>)}</select></div>}
      {(v["kind"] === "pos" || v["kind"] === "bank_account") && <>{f("bank_name", "البنك")}{f("bank_account_ref", "الحساب البنكي المرتبط")}</>}
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="ou-acc">الحساب المقابل في وافق</Label><select id="ou-acc" className={selectCls("w-full")} value={v["wafeq_account_id"] ?? ""} onChange={(e) => set("wafeq_account_id", e.target.value)}><option value="">غير محدد</option>{d.accounts.map((a) => <option key={`${a["connection"]}-${a["id"]}`} value={a["id"]}>{a["code"] ? `${a["code"]} — ` : ""}{a["name"]} ({a["connection"]})</option>)}</select>
        <p className="text-xs text-muted-foreground">الحسابات من المراجع المتزامنة مع وافق (المفعّل لها السداد). لا يُعتمد أي حساب تلقائيًا للترحيل.</p></div>
      <Checks label="وسائل القبض التي يدعمها المنفذ" options={d.methods.filter((x) => x["active"] || (v["methods"] as string[]).includes(x["id"]))} value={v["methods"] as string[]} onChange={(x) => set("methods", x)} />
      <Checks label="الموظفون المصرح لهم باستخدامه" options={d.staff} value={v["users"] as string[]} onChange={(x) => set("users", x)} />
    </div>
    <Button disabled={!ok || pending} onClick={() => onSave(v)}>حفظ</Button></DialogContent></Dialog>;
}

const ISSUE: Record<string, string> = {
  payment_account_missing: "لم يُحدَّد حساب السداد في وافق",
  payment_account_invalid: "حساب السداد غير موجود في مراجع وافق المتزامنة",
  payment_account_not_payable: "حساب السداد غير مفعّل للمدفوعات في وافق",
  commission_account_missing: "حساب العمولة غير محدد أو غير صالح",
  commission_vat_account_missing: "حساب ضريبة العمولة غير محدد أو غير صالح",
  settlement_bank_missing: "الحساب البنكي للتسوية غير مرتبط",
  shortage_account_missing: "حساب عجز الصندوق غير محدد أو غير صالح",
  surplus_account_missing: "حساب زيادة الصندوق غير محدد أو غير صالح",
};
/** Server check (sf_outlet_readiness): posting to Wafeq stays blocked for an outlet while any issue remains. */
function OutletReadiness({ orgId }: { orgId: string }) {
  const q = useQuery({ queryKey: [...SF_KEY, "outlet-ready", orgId], queryFn: async () => (await call("sf_outlet_readiness", { _org: orgId })) as { ready: boolean; outlets: Row[] } });
  if (q.isLoading || q.error || !q.data) return null;
  const bad = q.data.outlets.filter((o) => (o["issues"] as string[]).length);
  return <section aria-labelledby="ch-r" className={`rounded-2xl border p-4 ${bad.length ? "border-amber-300 bg-amber-50" : "bg-card"}`}>
    <h3 id="ch-r" className="font-bold">جاهزية المنافذ للترحيل إلى وافق</h3>
    {!q.data.outlets.length ? <p className="text-xs text-muted-foreground">لا توجد منافذ مفعّلة.</p>
      : !bad.length ? <p className="text-xs text-muted-foreground">جميع المنافذ المفعّلة مكتملة الربط.</p>
      : <ul className="mt-2 space-y-1 text-sm">{bad.map((o) => <li key={o["id"]}><b>{o["name"]}</b>: {(o["issues"] as string[]).map((i) => ISSUE[i] ?? i).join("، ")}</li>)}</ul>}
    <p className="mt-2 text-xs text-muted-foreground">لن يُرحَّل أي تحصيل من منفذ غير مكتمل الربط.</p>
  </section>;
}

const ACT: Record<string, string> = { view: "عرض", collect: "تحصيل", discount: "خصم", transport: "نقل", export: "تصدير", approve: "اعتماد" };
const act = (a: string) => { const [sec, x] = a.includes(".") ? a.split(".") : ["", a]; return `${sec === "wafeq" ? "وافق: " : ""}${ACT[x!] ?? x}`; };
/** Read-only (sf_perm_status): who holds student-finance/Wafeq permissions and which outlets each may use. Edits stay in the permissions tree. */
function PermStatus({ orgId }: { orgId: string }) {
  const q = useQuery({ queryKey: [...SF_KEY, "perm-status", orgId], queryFn: async () => (await call("sf_perm_status", { _org: orgId })) as Row[] });
  if (q.isLoading || q.error || !q.data) return null;
  const list = (v: string[]) => v.length ? v.map(act).join("، ") : "—";
  return <section aria-labelledby="ch-p" className="space-y-2 rounded-2xl border bg-card p-4">
    <h3 id="ch-p" className="font-bold">حالة صلاحيات المالية</h3>
    <p className="text-xs text-muted-foreground">للعرض فقط؛ التعديل من شجرة الصلاحيات وإعداد المنافذ.</p>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-muted-foreground"><th className="p-2 text-start">الموظف</th><th className="p-2 text-start">من القالب</th><th className="p-2 text-start">ممنوحة فرديًا</th><th className="p-2 text-start">ممنوعة</th><th className="p-2 text-start">المنافذ المصرح بها</th></tr></thead>
      <tbody>{q.data.map((r) => <tr key={r["user_id"]} className="border-t"><td className="p-2">{r["name"]}{r["owner"] && <span className="ms-1 text-xs text-muted-foreground">(مدير النظام — كل الصلاحيات)</span>}</td>
        <td className="p-2 text-xs">{list(r["role_actions"])}</td><td className="p-2 text-xs">{list(r["granted"])}</td><td className="p-2 text-xs">{list(r["denied"])}</td><td className="p-2 text-xs">{(r["outlets"] as string[]).join("، ") || "—"}</td></tr>)}</tbody></table></div>
  </section>;
}

const money = (n: unknown) => `${Number(n ?? 0).toLocaleString("ar-SA", { maximumFractionDigits: 2 })} ر.س`;
/** Read-only report (sf_channel_report): collections per outlet/method/collector, cash-box differences, POS settlements + bank match. */
function ChannelReport({ orgId }: { orgId: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today.slice(0, 8) + "01"); const [to, setTo] = useState(today);
  const q = useQuery({ queryKey: [...SF_KEY, "channel-report", orgId, from, to], queryFn: async () => (await call("sf_channel_report", { _org: orgId, _from: from, _to: to })) as { collections: Row[]; boxes: Row[]; pos: Row[] } });
  const T = ({ head, rows }: { head: string[]; rows: (string | number)[][] }) => rows.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-muted-foreground">{head.map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className="p-2 text-xs">{c}</td>)}</tr>)}</tbody></table></div> : <p className="text-xs text-muted-foreground">لا توجد بيانات في الفترة.</p>;
  return <section aria-labelledby="ch-rep" className="space-y-3 rounded-2xl border bg-card p-4">
    <div className="flex flex-wrap items-end justify-between gap-2"><h3 id="ch-rep" className="font-bold">تقرير منافذ القبض</h3>
      <div className="flex gap-2"><div><Label htmlFor="rep-from">من</Label><Input id="rep-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div><div><Label htmlFor="rep-to">إلى</Label><Input id="rep-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div></div></div>
    {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} /> : <>
      <h4 className="text-sm font-semibold">التحصيل حسب المنفذ والوسيلة والموظف</h4>
      <T head={["المنفذ", "الوسيلة", "الموظف", "العدد", "المبلغ"]} rows={q.data!.collections.map((r) => [r["outlet"], r["method"], r["collector"], r["count"], money(r["amount"])])} />
      <h4 className="text-sm font-semibold">جلسات الصناديق</h4>
      <T head={["الصندوق", "الفتح", "الحالة", "المتوقع", "المعدود", "الفرق"]} rows={q.data!.boxes.map((r) => [r["outlet"], String(r["opened_at"]).slice(0, 16).replace("T", " "), r["status"], money(r["expected"]), r["counted"] == null ? "—" : money(r["counted"]), r["difference"] == null ? "—" : money(r["difference"])])} />
      <h4 className="text-sm font-semibold">تسويات أجهزة نقاط البيع</h4>
      <T head={["الجهاز", "اليوم", "الإجمالي", "العمولة", "ضريبة العمولة", "الصافي", "المطابقة البنكية"]} rows={q.data!.pos.map((r) => [r["outlet"], r["day"], money(r["gross"]), money(r["fee"]), money(r["fee_vat"]), money(r["net"]), r["matched"] ? "مطابقة" : "غير مطابقة"])} />
    </>}
  </section>;
}
