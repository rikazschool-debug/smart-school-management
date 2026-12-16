import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { prepareWafeqSyntheticCollections } from "@/lib/wafeq.functions";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { SF_KEY } from "@/lib/student-finance/labels";
import { PAYMENT_CATEGORIES, PAYMENT_TYPES, CARD_NETWORKS, initialPaymentConfig, paymentBase, type PaymentConfig } from "@/lib/student-finance/channel-policy";

/** «تهيئة وصلاحيات وسائل ومنافذ القبض» (owner, year-independent). All writes via sf_method_save/sf_outlet_save/sf_channel_delete. */
type Setup = { enforced: boolean; methods: Row[]; outlets: Row[]; schools: Row[]; staff: Row[]; accounts: Row[]; ledger: Row[]; bank_accounts: Row[]; method_access: Row[] };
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
    <h3 className="font-bold">وسائل ومنافذ القبض</h3>
    <section className="space-y-2" aria-labelledby="ch-m">
      <div className="flex items-center justify-between"><h3 id="ch-m" className="font-bold">وسائل القبض</h3><Button size="sm" onClick={() => setMethod({ code: "", name: "", base_method: "cash", school_ids: [] })}><Plus className="size-4" /> إضافة وسيلة قبض</Button></div>
      <div className="overflow-x-auto rounded-2xl border bg-card"><table className="w-full text-sm"><thead className="bg-muted/50 text-xs"><tr>{["الرمز", "الاسم", "النوع", "الفروع", "الاستخدام", "الحالة", "الإجراءات"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
        <tbody>{d.methods.map((x) => <tr key={x["id"]} className="border-t"><td className="p-2 font-mono text-xs">{x["code"]}</td><td className="p-2 font-medium">{x["name"]}</td><td className="p-2 text-xs">{BASE[x["base_method"]]}{x["config"]?.["category"]&&<span className="block text-muted-foreground">{PAYMENT_CATEGORIES[x["config"]["category"] as keyof typeof PAYMENT_CATEGORIES]} · {PAYMENT_TYPES[x["config"]["category"]]?.[x["config"]["type"]]}{x["config"]["network"]&&` · ${CARD_NETWORKS[x["config"]["network"] as keyof typeof CARD_NETWORKS]??x["config"]["network"]}`}{x["config"]["provider"]&&` · ${x["config"]["provider"]}`}</span>}</td>
          <td className="p-2 text-xs">{(x["school_ids"] as string[]).length ? (x["school_ids"] as string[]).map(school).join("، ") : "جميع الفروع"}</td><td className="p-2 text-xs">{x["used"]} عملية</td><td className="p-2 text-xs">{x["active"] ? "مفعّلة" : "معطّلة"}</td>
          <td className="p-2"><div className="flex gap-1"><Button size="sm" variant="ghost" aria-label="تعديل الوسيلة" onClick={() => setMethod(x)}><Pencil className="size-4" /></Button>
            <Button size="sm" variant="outline" onClick={() => m.mutate({ fn: "sf_method_save", args: { _org: orgId, _p: { id: x["id"], active: !x["active"] } } })}>{x["active"] ? "تعطيل" : "تفعيل"}</Button>
            {Number(x["used"]) === 0 && <Button size="sm" variant="ghost" aria-label="حذف الوسيلة" onClick={() => del("method", x)}><Trash2 className="size-4" /></Button>}</div></td></tr>)}</tbody></table>
        {!d.methods.length && <p className="p-6 text-center text-sm text-muted-foreground">لا توجد وسائل قبض بعد. أضف النقدي ومدى والحوالة وغيرها.</p>}</div>
    </section>
    <section className="space-y-2" aria-labelledby="ch-o">
      <div className="flex items-center justify-between"><h3 id="ch-o" className="font-bold">منافذ القبض</h3><Button size="sm" disabled={!d.methods.length} onClick={() => setOutlet({ code: "", name: "", kind: "cash_box", school_id: d.schools[0]?.["id"], methods: [], users: [] })}><Plus className="size-4" /> إضافة منفذ قبض</Button></div>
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
    <MethodPermissions orgId={orgId} d={d} />
    <details className="rounded-2xl border bg-card p-4"><summary className="cursor-pointer font-bold">إعدادات متقدمة — المطابقة والعمولات والفحص التجريبي</summary><div className="mt-4 space-y-4"><OutletReadiness orgId={orgId} /><PermStatus orgId={orgId} /><MatchSettings orgId={orgId} /><PosTariffs orgId={orgId} outlets={d.outlets.filter((o) => o["kind"] === "pos")} methods={d.methods} /><PostTestRun orgId={orgId} /></div></details>
    {method && <MethodDialog d={d} initial={method} pending={m.isPending} onClose={() => setMethod(null)} onSave={(p) => m.mutate({ fn: "sf_method_save", args: { _org: orgId, _p: p } }, { onSuccess: () => setMethod(null) })} />}
    {outlet && <OutletDialog d={d} initial={outlet} pending={m.isPending} onClose={() => setOutlet(null)} onSave={(p) => m.mutate({ fn: "sf_outlet_save", args: { _org: orgId, _p: p } }, { onSuccess: () => setOutlet(null) })} />}
  </div>;
}

function Checks({ label, options, value, onChange }: { label: string; options: Row[]; value: string[]; onChange: (v: string[]) => void }) {
  const [query,setQuery]=useState("");
  return <fieldset className="space-y-1 sm:col-span-2"><legend className="text-sm font-medium">{label}</legend>
    <Input aria-label={`بحث — ${label}`} placeholder="بحث بالاسم" value={query} onChange={e=>setQuery(e.target.value)} />
    <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-lg border p-2">{options.filter(o=>String(o["name"]).includes(query)).map((o) => <label key={o["id"]} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={value.includes(o["id"])} onChange={(e) => onChange(e.target.checked ? [...value, o["id"]] : value.filter((x) => x !== o["id"]))} />{o["name"]}</label>)}</div></fieldset>;
}

function MethodDialog({ d, initial, onSave, onClose, pending }: { d: Setup; initial: Row; onSave: (p: Row) => void; onClose: () => void; pending: boolean }) {
  const [v, setV] = useState<Row>(initial); const [cfg,setCfg]=useState<PaymentConfig>(()=>(initial["config"] && Object.keys(initial["config"]).length ? initial["config"] : initialPaymentConfig(String(initial["base_method"]))) as PaymentConfig);
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const locked=Number(v["used"] ?? 0)>0 && !!initial["config"] && Object.keys(initial["config"]).length>0;
  const ok = /^[A-Za-z0-9_-]{2,30}$/.test(String(v["code"])) && String(v["name"]).trim().length >= 2 && !!cfg.category && !!cfg.type && (cfg.category!=="cards"||!!cfg.network) && (!["wallets","gateways","deferred"].includes(cfg.category)||!!cfg.provider?.trim()) && (cfg.category!=="deferred"||!!cfg.due_terms?.trim());
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent dir="rtl" className="max-h-[90dvh] max-w-lg overflow-y-auto"><DialogHeader><DialogTitle>{v["id"] ? "تعديل وسيلة القبض" : "وسيلة قبض جديدة"}</DialogTitle></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="mm-code">الرمز</Label><Input id="mm-code" dir="ltr" disabled={!!v["id"]} value={v["code"]} onChange={(e) => set("code", e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="mm-name">اسم الوسيلة المخصص داخل ركاز *</Label><Input id="mm-name" required value={v["name"]} onChange={(e) => set("name", e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="mm-category">فئة الدفع</Label><select id="mm-category" disabled={locked} className={selectCls("w-full")} value={cfg.category??""} onChange={e=>setCfg({category:e.target.value})}><option value="">اختر الفئة</option>{Object.entries(PAYMENT_CATEGORIES).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="mm-type">نوع الدفع</Label><select id="mm-type" disabled={locked||!cfg.category} className={selectCls("w-full")} value={cfg.type??""} onChange={e=>setCfg({...cfg,type:e.target.value})}><option value="">اختر النوع</option>{Object.entries(PAYMENT_TYPES[cfg.category??""]??{}).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></div>
      {cfg.category==="cards"&&<div className="space-y-1"><Label htmlFor="mm-network">شبكة البطاقة</Label><select id="mm-network" disabled={locked} className={selectCls("w-full")} value={cfg.network??""} onChange={e=>setCfg({...cfg,network:e.target.value})}><option value="">اختر الشبكة</option>{Object.entries(CARD_NETWORKS).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></div>}
      {["cards","wallets","gateways","deferred"].includes(cfg.category??"")&&<div className="space-y-1"><Label htmlFor="mm-provider">مزود الدفع {cfg.category!=="cards"&&"*"}</Label><Input id="mm-provider" disabled={locked} value={cfg.provider??""} onChange={e=>setCfg({...cfg,provider:e.target.value})} /></div>}
      {["wallets","gateways","deferred"].includes(cfg.category??"")&&<div className="space-y-1"><Label htmlFor="mm-settlement">أيام التسوية المتفق عليها</Label><Input id="mm-settlement" type="number" min={0} max={365} value={cfg.settlement_days??""} onChange={e=>{const next={...cfg};if(e.target.value==="")delete next.settlement_days;else next.settlement_days=Number(e.target.value);setCfg(next);}} /></div>}
      {cfg.category==="deferred"&&<div className="space-y-1"><Label htmlFor="mm-terms">شروط الاستحقاق *</Label><Input id="mm-terms" value={cfg.due_terms??""} onChange={e=>setCfg({...cfg,due_terms:e.target.value})} /></div>}
      <p className="text-xs text-muted-foreground sm:col-span-2">الصندوق والبنك والجهاز وTID/MID والعمولة تُربط بالمنفذ، لا بشبكة البطاقة. التهيئة لا تثبت وجود تكامل إلكتروني. الشيك غير المحصل والآجل والدفع عند الاستلام لا تُسجل كقبض مؤكد.</p>
      <Checks label="الفروع المسموح بها (بلا اختيار = جميع الفروع)" options={d.schools} value={v["school_ids"] as string[]} onChange={(x) => set("school_ids", x)} />
    </div>
    <Button disabled={!ok || pending} onClick={() => onSave({...v,base_method:paymentBase(cfg),config:cfg})}>حفظ</Button></DialogContent></Dialog>;
}

function OutletDialog({ d, initial, onSave, onClose, pending }: { d: Setup; initial: Row; onSave: (p: Row) => void; onClose: () => void; pending: boolean }) {
  const [v, setV] = useState<Row>(initial); const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const staffAllowed=(s:Row)=>{const ids=s['school_ids'] as (string|null)[]|undefined;return !ids?.length||ids.includes(null)||ids.includes(String(v['school_id']));};
  const invalidStaff=(v['users'] as string[]).some(id=>!d.staff.some(s=>s['id']===id&&staffAllowed(s)));
  const ok = /^[A-Za-z0-9_-]{2,30}$/.test(String(v["code"])) && String(v["name"]).trim().length >= 2 && v["school_id"] && (v["methods"] as string[]).length > 0 && !invalidStaff;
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
      <Checks label="الموظفون المصرح لهم باستخدامه" options={d.staff.filter(s=>staffAllowed(s)||(v["users"] as string[]).includes(s["id"]))} value={v["users"] as string[]} onChange={(x) => set("users", x)} />
      {invalidStaff&&<p role="alert" className="text-sm text-destructive sm:col-span-2">توجد صلاحيات موظفين لا تتوافق مع الفرع المختار. راجع الاختيارات قبل الحفظ؛ لم تُغيّر صلاحياتهم تلقائيًا.</p>}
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

const ACT: Record<string, string> = { view: "عرض وتقارير", collect: "تحصيل", discount: "خصم", transport: "نقل", export: "تصدير", approve: "اعتماد" };
const act = (c: Row) => c["section"] === "wafeq" ? "التكامل المحاسبي (وافق)" : ACT[c["action"]] ?? c["action"];
/** Read-only (sf_perm_status → _perm_base/_perm_granted/_perm_denied/_perm_allows_user, the real engine): per school and action. Edits stay in the permissions tree. */
function PermStatus({ orgId }: { orgId: string }) {
  const q = useQuery({ queryKey: [...SF_KEY, "perm-status", orgId], queryFn: async () => (await call("sf_perm_status", { _org: orgId })) as Row[] });
  if (q.isLoading || q.error || !q.data) return null;
  const src = (c: Row) => c["denied"] ? "ممنوعة فرديًا" : c["granted"] ? "ممنوحة فرديًا/قالب" : c["base"] ? "افتراضية من الدور" : "—";
  return <section aria-labelledby="ch-p" className="space-y-2 rounded-2xl border bg-card p-4">
    <h3 id="ch-p" className="font-bold">حالة صلاحيات المالية</h3>
    <p className="text-xs text-muted-foreground">النتيجة الفعلية من محرك الصلاحيات نفسه، لكل فرع. للعرض فقط؛ التعديل من شجرة الصلاحيات وإعداد المنافذ.</p>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-muted-foreground"><th className="p-2 text-start">الموظف</th><th className="p-2 text-start">الفرع</th><th className="p-2 text-start">الصلاحية</th><th className="p-2 text-start">المصدر</th><th className="p-2 text-start">النتيجة</th><th className="p-2 text-start">المنافذ المصرح بها</th></tr></thead>
      <tbody>{q.data.flatMap((r) => r["owner"] ? [<tr key={r["user_id"]} className="border-t"><td className="p-2">{r["name"]}</td><td className="p-2 text-xs" colSpan={4}>مدير النظام — كل الصلاحيات في كل الفروع</td><td className="p-2 text-xs">{(r["outlets"] as string[]).join("، ") || "—"}</td></tr>]
        : ((r["cells"] as Row[]).length ? (r["cells"] as Row[]) : [{}]).map((c, i) => <tr key={`${r["user_id"]}-${i}`} className="border-t"><td className="p-2">{i === 0 ? r["name"] : ""}</td><td className="p-2 text-xs">{c["school"] ?? "—"}</td><td className="p-2 text-xs">{c["section"] ? act(c) : "لا صلاحيات مالية"}</td><td className="p-2 text-xs">{c["section"] ? src(c) : "—"}</td><td className="p-2 text-xs">{c["section"] ? (c["effective"] ? "مسموح" : "غير مسموح") : "—"}</td><td className="p-2 text-xs">{i === 0 ? (r["outlets"] as string[]).join("، ") || "—" : ""}</td></tr>))}</tbody></table></div>
  </section>;
}

/** Bank-matching window and allowed difference (sf_match_settings_get/_save, owner). */
function MatchSettings({ orgId }: { orgId: string }) {
  const qc = useQueryClient(); const key = [...SF_KEY, "match-settings", orgId];
  const q = useQuery({ queryKey: key, queryFn: async () => (await call("sf_match_settings_get", { _org: orgId })) as Row });
  const [v, setV] = useState<{ w: string; t: string } | null>(null);
  const m = useMutation({ mutationFn: () => call("sf_match_settings_save", { _org: orgId, _window: Number(v?.w), _tolerance: Number(v?.t) }), onSuccess: () => { toast.success("تم الحفظ"); setV(null); void qc.invalidateQueries({ queryKey: SF_KEY }); }, onError: (e) => toast.error(arabicError(e)) });
  if (!q.data) return null;
  const cur = v ?? { w: String(q.data["window"]), t: String(q.data["tolerance"]) };
  return <section aria-labelledby="ch-ms" className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
    <div className="grow"><h3 id="ch-ms" className="font-bold">إعدادات المطابقة البنكية</h3><p className="text-xs text-muted-foreground">نطاق الأيام لاقتراح الحركات البنكية، وحد الفرق المسموح بمراجعته.</p></div>
    <div className="space-y-1"><Label htmlFor="ms-w">نطاق الأيام</Label><Input id="ms-w" type="number" min="0" max="60" className="w-24" value={cur.w} onChange={(e) => setV({ ...cur, w: e.target.value })} /></div>
    <div className="space-y-1"><Label htmlFor="ms-t">الفرق المسموح (ر.س)</Label><Input id="ms-t" type="number" min="0" step="0.01" className="w-28" value={cur.t} onChange={(e) => setV({ ...cur, t: e.target.value })} /></div>
    <Button disabled={!v || m.isPending} onClick={() => m.mutate()}>حفظ</Button>
  </section>;
}

/** POS tariffs per device + method with validity dates (sf_pos_tariff_*); each card payment freezes the tariff in force. */
function PosTariffs({ orgId, outlets, methods }: { orgId: string; outlets: Row[]; methods: Row[] }) {
  const qc = useQueryClient(); const key = [...SF_KEY, "pos-tariffs", orgId];
  const q = useQuery({ queryKey: key, queryFn: async () => (await call("sf_pos_tariff_list", { _org: orgId })) as Row[] });
  const blank = { outlet_id: String(outlets[0]?.["id"] ?? ""), method_id: "", fee_pct: "", fee_fixed: "", min_fee: "", max_fee: "", vat_pct: "15", vat_inclusive: false, starts: new Date().toISOString().slice(0, 10), ends: "" };
  const [v, setV] = useState<Record<string, string | boolean>>(blank);
  const m = useMutation({ mutationFn: ({ fn, args }: { fn: string; args: Row }) => call(fn, args), onSuccess: () => { toast.success("تم الحفظ"); setV(blank); void qc.invalidateQueries({ queryKey: SF_KEY }); }, onError: (e) => toast.error(arabicError(e)) });
  if (!outlets.length) return null;
  const mName = (id: string) => methods.find((x) => x["id"] === id)?.["name"] ?? "—";
  const inp = (k: string, l: string, type = "number") => <div className="space-y-1"><Label htmlFor={`pt-${k}`}>{l}</Label><Input id={`pt-${k}`} type={type} step="0.01" value={String(v[k] ?? "")} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>;
  return <section aria-labelledby="ch-pt" className="space-y-3 rounded-2xl border bg-card p-4">
    <h3 id="ch-pt" className="font-bold">تعرفات عمولة أجهزة نقاط البيع</h3>
    <p className="text-xs text-muted-foreground">تعرفة لكل جهاز ولكل وسيلة (مدى، فيزا، ماستركارد…) بفترة سريان. تُحفظ التعرفة المطبقة مع كل عملية وقت تسجيلها، فلا يتغير ماضي العمولات عند تعديل التعرفة. بدون تعرفة تُستخدم عمولة الجهاز الافتراضية.</p>
    <div className="overflow-x-auto"><table className="w-full text-sm"><caption className="p-2 text-start text-xs font-bold">الأجهزة المسجلة ووسائلها</caption><thead><tr className="text-xs text-muted-foreground">{["الجهاز", "الحالة", "الوسائل المرتبطة", "العمولة الافتراضية", "التعرفات المسجلة"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
      <tbody>{outlets.map((o) => <tr key={o["id"]} className="border-t text-xs"><td className="p-2 font-medium">{o["name"]}</td><td className="p-2">{o["active"] ? "مفعّل" : "معطّل"}</td><td className="p-2">{((o["methods"] as string[] | undefined) ?? []).map(mName).join("، ") || "—"}</td>
        <td className="p-2">{o["fee_pct"] ?? 0}% + {o["fee_fixed"] ?? 0} (ضريبة {o["fee_vat_pct"] ?? 0}%)</td><td className="p-2">{(q.data ?? []).filter((t) => t["outlet_id"] === o["id"] || t["outlet"] === o["name"]).length}</td></tr>)}</tbody></table></div>
    <div className="grid gap-2 sm:grid-cols-4">
      <div className="space-y-1"><Label htmlFor="pt-o">الجهاز</Label><select id="pt-o" className={selectCls("w-full")} value={String(v["outlet_id"])} onChange={(e) => setV({ ...v, outlet_id: e.target.value })}>{outlets.filter((o) => o["active"]).map((o) => <option key={o["id"]} value={o["id"]}>{o["name"]}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="pt-m">الوسيلة</Label><select id="pt-m" className={selectCls("w-full")} value={String(v["method_id"])} onChange={(e) => setV({ ...v, method_id: e.target.value })}><option value="">كل الوسائل</option>{methods.map((x) => <option key={x["id"]} value={x["id"]}>{x["name"]}</option>)}</select></div>
      {inp("fee_pct", "النسبة %")}{inp("fee_fixed", "مبلغ ثابت لكل عملية")}{inp("min_fee", "الحد الأدنى")}{inp("max_fee", "الحد الأقصى")}{inp("vat_pct", "ضريبة العمولة %")}
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={!!v["vat_inclusive"]} onChange={(e) => setV({ ...v, vat_inclusive: e.target.checked })} /> العمولة شاملة الضريبة</label>
      {inp("starts", "يسري من", "date")}{inp("ends", "حتى (اختياري)", "date")}
      <div className="flex items-end"><Button disabled={m.isPending || !v["outlet_id"] || !v["starts"]} onClick={() => m.mutate({ fn: "sf_pos_tariff_save", args: { _org: orgId, _p: v } })}>إضافة تعرفة</Button></div>
    </div>
    {(q.data ?? []).length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-muted-foreground">{["الجهاز", "الوسيلة", "النسبة", "الثابت", "الأدنى/الأقصى", "الضريبة", "السريان", "إجراء"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
      <tbody>{(q.data ?? []).map((t) => <tr key={t["id"]} className="border-t text-xs"><td className="p-2">{t["outlet"]}</td><td className="p-2">{t["method"] ?? "كل الوسائل"}</td><td className="p-2">{t["fee_pct"]}%</td><td className="p-2">{t["fee_fixed"]}</td><td className="p-2">{t["min_fee"] ?? "—"} / {t["max_fee"] ?? "—"}</td><td className="p-2">{t["vat_pct"]}%{t["vat_inclusive"] ? " (شاملة)" : ""}</td><td className="p-2">{t["starts"]} → {t["ends"] ?? "مفتوحة"}</td>
        <td className="p-2">{!t["ends"] && <Button size="sm" variant="outline" onClick={() => void (async () => { const d = await askText("تاريخ انتهاء التعرفة (YYYY-MM-DD)", { ok: "إنهاء", initial: new Date().toISOString().slice(0, 10) }); if (d) m.mutate({ fn: "sf_pos_tariff_end", args: { _org: orgId, _id: t["id"], _ends: d } }); })()}>إنهاء</Button>}</td></tr>)}</tbody></table></div> : null}
  </section>;
}

const POST_ISSUE: Record<string, string> = { outlet_missing: "تحصيل بلا منفذ", student_customer_unlinked: "الطالب غير مرتبط بعميل في وافق", payment_account_not_asset: "حساب سداد المنفذ ليس حساب أصول", outlet_inactive: "المنفذ معطّل" };
function PostTestRun({ orgId }: { orgId: string }) {
  const qc = useQueryClient(); const key = [...SF_KEY, "post-test", orgId];
  const q = useQuery({ queryKey: key, queryFn: async () => (await call("sf_post_test_info", { _org: orgId })) as { connections: Row[]; runs: Row[]; staged: number } });
  const [conn, setConn] = useState(""); const [res, setRes] = useState<Row | null>(null);
  const prepare = useServerFn(prepareWafeqSyntheticCollections);
  const m = useMutation({ mutationFn: (connectionId: string) => prepare({ data: { orgId, connectionId } }), onSuccess: (r) => { setRes(r as Row); void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: SF_KEY }); }, onError: (e) => toast.error(arabicError(e)) });
  const d = q.data; const c = conn || String(d?.connections[0]?.["id"] ?? "");
  if (!d?.connections.length) return null;
  const items = ((res?.["items"] as Row[] | undefined) ?? []);
  return <section aria-labelledby="ch-pt-run" className="space-y-3 rounded-2xl border bg-card p-4">
    <h3 id="ch-pt-run" className="font-bold">الترحيل التجريبي المعزول</h3>
    <p className="text-xs text-muted-foreground">يفحص التحصيلات غير المرحّلة ويجهّز الصالح منها كمعاينة محجوبة. لا يُرسل أي شيء إلى وافق، والترحيل العام معطّل.</p>
    <div className="flex flex-wrap items-end gap-2"><div className="space-y-1"><Label htmlFor="pt-conn">الاتصال</Label><select id="pt-conn" className={selectCls("w-56")} value={c} onChange={(e) => setConn(e.target.value)}>{d.connections.map((x) => <option key={x["id"]} value={x["id"]}>{x["name"]}</option>)}</select></div>
      <Button disabled={m.isPending} onClick={() => { setConn(c); m.mutate(c); }}>تشغيل الفحص التجريبي</Button><span className="text-xs text-muted-foreground">المعاينات المجهزة حتى الآن: {d.staged}</span></div>
    {res && <div className="space-y-2 text-sm"><p>جُهّز: <b>{String(res["staged"])}</b> — محجوب: <b>{String(res["blocked"])}</b> — إرسال خارجي: <b>لا</b></p>
      <ul className="max-h-48 overflow-auto text-xs">{items.filter((i) => i["issues"]).map((i) => <li key={String(i["collection"])} className="border-t py-1">{String(i["collection"]).slice(0, 8)} — {((i["issues"] as string[]) ?? []).map((x) => POST_ISSUE[x] ?? x).join("، ")}</li>)}</ul></div>}
    {d.runs.length ? <div className="text-xs"><p className="font-bold">آخر التشغيلات</p>{d.runs.map((r, i) => { const x = r["data"] as Row; return <p key={i}>{String(r["at"]).slice(0, 16).replace("T", " ")} — جُهّز {String(x["staged"])}، محجوب {String(x["blocked"])}</p>; })}</div> : null}
  </section>;
}

function MethodPermissions({orgId,d}:{orgId:string;d:Setup}) {
 const qc=useQueryClient();const [method,setMethod]=useState("");const [outlet,setOutlet]=useState("");const [users,setUsers]=useState<string[]|null>(null);
 const selected=d.outlets.find(o=>o["id"]===outlet);const access=(d.method_access??[]).find(a=>a["outlet_id"]===outlet&&a["method_id"]===method);
 const current=users??(access?.["user_ids"] as string[]|undefined)??(selected?.["users"] as string[]|undefined)??[];
 const staff=d.staff.filter(s=>(s["school_ids"] as (string|null)[]|undefined)?.some(id=>id===null||id===selected?.["school_id"])||current.includes(s["id"]));
 const save=useMutation({mutationFn:()=>call("sf_outlet_save",{_org:orgId,_p:{id:outlet,method_access:[{method_id:method,users:current}]}}),onSuccess:async()=>{await qc.invalidateQueries({queryKey:SF_KEY});setUsers(null);toast.success("حُفظت صلاحيات الوسيلة والمنفذ");},onError:e=>toast.error(arabicError(e))});
 return <section aria-labelledby="method-perms" className="space-y-3 rounded-2xl border bg-card p-4"><h3 id="method-perms" className="font-bold">صلاحيات وسائل القبض</h3><p className="text-xs text-muted-foreground">اختر الوسيلة ثم المنفذ لتحديد الموظفين. صلاحية التحصيل العامة والفرع تبقيان مطلوبتين؛ مدير النظام يحتفظ بصلاحيته.</p>
 <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1"><span>وسيلة القبض وصلاحياتها</span><select className={selectCls("w-full")} value={method} onChange={e=>{setMethod(e.target.value);setOutlet("");setUsers(null);}}><option value="">اختر الوسيلة</option>{d.methods.map(m=><option key={m["id"]} value={m["id"]}>{m["name"]} — {m["active"]?"مفعّلة":"معطّلة"}</option>)}</select></label>
 <label className="space-y-1"><span>منفذ صلاحيات الوسيلة</span><select className={selectCls("w-full")} disabled={!method} value={outlet} onChange={e=>{setOutlet(e.target.value);setUsers(null);}}><option value="">اختر المنفذ</option>{d.outlets.filter(o=>(o["methods"] as string[]).includes(method)).map(o=><option key={o["id"]} value={o["id"]}>{o["name"]} — {d.schools.find(s=>s["id"]===o["school_id"])?.["name"]}</option>)}</select></label></div>
 {selected&&<><Checks key={`${method}:${outlet}`} label="الموظفون المصرح لهم بالوسيلة والمنفذ" options={staff} value={current} onChange={setUsers} /><p className="text-xs text-muted-foreground">{access?"قائمة مستقلة لهذه الوسيلة؛ بلا اختيار = لا موظفين.":"تُستخدم صلاحيات المنفذ الحالية حتى تحفظ قائمة مستقلة للوسيلة."}</p><Button disabled={users===null||save.isPending} onClick={()=>save.mutate()}>حفظ صلاحيات الوسيلة</Button></>}
 </section>;
}
