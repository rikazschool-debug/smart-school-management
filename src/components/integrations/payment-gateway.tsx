import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard, Save, FlaskConical, Settings2, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { defaultGateway, gatewaySchema, type GatewayConfig } from "@/lib/payment-gateway";
import { savePaymentGateway, testPaymentGateway } from "@/lib/payment-gateway.functions";
import { rpc, fmt } from "./shared";
import { isConnectionTestClient } from "@/lib/connection-test-policy";

type Gateway = { id:string;config:GatewayConfig;last_test_ok:boolean;last_test_at:string|null;last_payment_test_at:string|null;last_error:string|null;last_operation_at:string|null;schools:{id:string;is_default:boolean}[] };
const key=(org:string)=>["payment-gateways",org];
function useGateways(org:string){return useQuery({queryKey:key(org),queryFn:()=>rpc<Gateway[]>("pg_list",{_org:org})});}
export function PaymentGatewaySetup({orgId,initial}:{orgId:string;initial?:Gateway}) {
  return isConnectionTestClient() ? <TestGatewaySetup orgId={orgId} {...(initial ? { initial } : {})} /> : <div role="status" className="space-y-2"><h3 className="font-bold">بوابة دفع مخصّصة — اختبار فقط</h3><p className="text-sm text-muted-foreground">إعداد بوابة الدفع وتجربتها متاحان في بيئة الاختبار فقط. لم يُفعّل الدفع الإلكتروني على الإنتاج.</p></div>;
}
function TestGatewaySetup({orgId,initial}:{orgId:string;initial?:Gateway}) {
  const qc=useQueryClient(),saveFn=useServerFn(savePaymentGateway),testFn=useServerFn(testPaymentGateway);
  const [config,setConfig]=useState<GatewayConfig>(initial?.config??defaultGateway),[id,setId]=useState(initial?.id??""),[busy,setBusy]=useState(false),[result,setResult]=useState("");
  const [credentials,setCredentials]=useState({key:"",username:"",password:"",webhook:""});
  const options=useQuery({queryKey:["api","opts",orgId],queryFn:()=>rpc<{schools:{id:string;name:string}[]}>("api_key_scope_options",{_org:orgId})});
  const list=useGateways(orgId);const saved=list.data?.find(g=>g.id===id);
  const [schools,setSchools]=useState(initial?.schools.map(s=>s.id)??[]),[defaults,setDefaults]=useState(initial?.schools.filter(s=>s.is_default).map(s=>s.id)??[]);
  const update=<K extends keyof GatewayConfig>(k:K,v:GatewayConfig[K])=>{setConfig(c=>({...c,[k]:v}));setId("");setResult("");};
  const field=(k:keyof GatewayConfig,label:string)=> <div key={k} className="space-y-1"><Label htmlFor={`pg-${k}`}>{label}</Label><Input id={`pg-${k}`} dir={k==="name"?"rtl":"ltr"} value={String(config[k])} onChange={e=>update(k,e.target.value as never)} /></div>;
  const select=<K extends keyof GatewayConfig>(k:K,label:string,values:[GatewayConfig[K],string][])=> <div className="space-y-1"><Label htmlFor={`pg-${k}`}>{label}</Label><select id={`pg-${k}`} className={selectCls("w-full")} value={String(config[k])} onChange={e=>update(k,e.target.value as GatewayConfig[K])}>{values.map(([v,n])=><option key={String(v)} value={String(v)}>{n}</option>)}</select></div>;
  const run=async(action:()=>Promise<unknown>)=>{setBusy(true);try{await action();await qc.invalidateQueries({queryKey:key(orgId)});}catch(e){setResult(e instanceof Error?e.message:"تعذّر تنفيذ الإجراء");}finally{setBusy(false);}};
  const save=()=>run(async()=>{const parsed=gatewaySchema.safeParse(config);if(!parsed.success){setResult("راجع العناوين والحقول والحالات المطلوبة");return;}const r=await saveFn({data:{orgId,id:initial?.id??null,config:parsed.data,credentials}});setId(r.id);setCredentials({key:"",username:"",password:"",webhook:""});setResult("حُفظت المسودة والأسرار على الخادم");});
  const test=(payment:boolean)=>run(async()=>{const r=await testFn({data:{orgId,gatewayId:id,payment}});setResult(r.text);});
  const activate=()=>run(async()=>{await rpc("pg_school_set",{_org:orgId,_gateway:id,_schools:schools,_defaults:defaults});setResult("تم حفظ المدارس والبوابة الافتراضية");toast.success("حُفظت إتاحة البوابة");});
  return <div className="space-y-5" data-testid="gateway-setup">
    <div className="flex flex-wrap items-center gap-2"><CreditCard className="size-5 text-primary"/><h3 className="font-bold">بوابة دفع مخصّصة</h3><span className="text-xs text-warning-foreground">بيئة اختبار فقط</span></div>
    <section className="space-y-3 border-b pb-4"><h4 className="font-semibold">البوابة والمصادقة</h4><div className="grid gap-3 sm:grid-cols-2">
      {field("name","اسم البوابة")}{select("environment","البيئة",[["test","اختبار"],["production","إنتاج — غير متاح حاليًا"]])}{field("baseUrl","عنوان API")}
      <Label className="flex items-center gap-2"><input type="checkbox" checked={config.simulated} onChange={e=>update("simulated",e.target.checked)} />مزوّد محاكى — دون دفعات فعلية</Label>
      {select("auth","طريقة المصادقة",[["header","مفتاح API في ترويسة"],["bearer","Bearer"],["basic","Basic Auth"]])}{config.auth==="header"&&field("header","ترويسة مفتاح API")}
      {config.auth==="basic"?<><Secret label="اسم مستخدم البوابة" value={credentials.username} onChange={v=>setCredentials(c=>({...c,username:v}))}/><Secret label="كلمة مرور البوابة" value={credentials.password} onChange={v=>setCredentials(c=>({...c,password:v}))}/></>:<Secret label="مفتاح البوابة" value={credentials.key} onChange={v=>setCredentials(c=>({...c,key:v}))}/>}</div></section>
    <section className="space-y-3 border-b pb-4"><h4 className="font-semibold">إنشاء الدفع — مطابقة حقول المزوّد</h4><div className="grid gap-3 sm:grid-cols-2">{field("createPath","مسار إنشاء الدفع")}{select("createMethod","طريقة HTTP",[["POST","POST"],["PUT","PUT"]])}{field("amountField","حقل المبلغ")}{field("currencyField","حقل العملة")}{field("referenceField","حقل مرجع ركاز")}{select("unit","وحدة المبلغ",[["major","ريال"],["minor","هللة"]])}{field("urlField","حقل رابط صفحة الدفع")}{field("transactionField","حقل معرّف العملية")}</div></section>
    <section className="space-y-3 border-b pb-4"><h4 className="font-semibold">التحقق من السداد</h4><div className="grid gap-3 sm:grid-cols-2">{select("verification","طريقة التحقق",[["query","استعلام خادمي موثّق"],["hmac-sha256","Webhook — HMAC SHA-256"],["unsupported","طريقة أخرى — غير مدعومة"]])}{config.verification==="query"?field("queryPath","مسار الاستعلام — {id} معرّف العملية"):config.verification==="hmac-sha256"?<>{field("signatureHeader","ترويسة التوقيع")}<Secret label="سر توقيع الإشعارات" value={credentials.webhook} onChange={v=>setCredentials(c=>({...c,webhook:v}))}/><div className="sm:col-span-2"><Label>عنوان استقبال الإشعارات</Label><p dir="ltr" className="break-all text-xs">{id?`${typeof window!=="undefined"?window.location.origin:""}/api/public/payments/webhook?gateway=${id}`:"يظهر بعد حفظ المسودة"}</p></div></>:<p className="text-sm text-destructive">التفعيل موقوف: طريقة التحقق غير مدعومة</p>}
      {field("statusField","حقل الحالة")}{field("verifiedAmountField","حقل مبلغ التأكيد")}{field("verifiedCurrencyField","حقل عملة التأكيد")}{field("verifiedReferenceField","حقل مرجع التأكيد")}{field("verifiedTransactionField","حقل معرّف العملية في التأكيد")}{field("success","حالة النجاح")}{field("failure","حالة الفشل")}{field("cancelled","حالة الإلغاء")}</div></section>
    <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>void save()}><Save className="size-4"/>حفظ مسودة</Button><Button variant="outline" disabled={busy||!id} onClick={()=>void test(false)}><FlaskConical className="size-4"/>اختبار الاتصال</Button><Button variant="outline" disabled={busy||!id} onClick={()=>void test(true)}><CreditCard className="size-4"/>تنفيذ دفعة اختبار</Button></div>
    {result&&<p role="status" className="border-s-2 border-primary ps-3 text-sm">{result}</p>}
    {id&&<section className="space-y-3"><h4 className="font-semibold">المدارس والبوابة الافتراضية</h4>{options.data?.schools.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2"><Label className="flex items-center gap-2"><input type="checkbox" checked={schools.includes(s.id)} onChange={e=>{setSchools(a=>e.target.checked?[...a,s.id]:a.filter(v=>v!==s.id));if(!e.target.checked)setDefaults(a=>a.filter(v=>v!==s.id));}}/>{s.name}</Label><Label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={!schools.includes(s.id)} checked={defaults.includes(s.id)} onChange={e=>setDefaults(a=>e.target.checked?[...a,s.id]:a.filter(v=>v!==s.id))}/>البوابة الافتراضية</Label></div>)}<Button disabled={busy||!saved?.last_test_ok||!saved.last_payment_test_at||config.verification==="unsupported"} onClick={()=>void activate()}><Check className="size-4"/>تفعيل للمدارس المحددة</Button></section>}
  </div>;
}
function Secret({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){return <div className="space-y-1"><Label htmlFor={`secret-${label}`}>{label}</Label><Input id={`secret-${label}`} type="password" autoComplete="new-password" value={value} onChange={e=>onChange(e.target.value)} /></div>;}
export function PaymentGatewayCards({orgId}:{orgId:string}) {
  const q=useGateways(orgId),[edit,setEdit]=useState<Gateway|null>(null);
  return <>{q.data?.map(g=><section key={g.id} className="min-w-0 space-y-3 rounded-lg border bg-card p-4" aria-label={g.config.name}><div className="flex items-center gap-2"><CreditCard className="size-5 text-primary"/><h3 className="font-bold">{g.config.name}</h3></div><p className="text-xs text-muted-foreground">بوابة دفع · {g.config.simulated?"مزوّد محاكى":"بيئة المزوّد التجريبية"}</p><dl className="space-y-1 text-sm"><div>الحالة: {g.schools.length?"مفعّلة للمدارس المحددة":"مسودة"}</div><div>آخر اختبار: {g.last_test_at?fmt(g.last_test_at):"لم يُختبر"} · {g.last_test_ok?"ناجح":"غير متحقق"}</div><div>آخر عملية: {g.last_operation_at?fmt(g.last_operation_at):"لا عمليات"}</div>{g.last_error&&<div className="text-destructive">{g.last_error}</div>}</dl><Button variant="outline" size="sm" onClick={()=>setEdit(g)}><Settings2 className="size-4"/>إدارة بوابة الدفع</Button></section>)}<Dialog open={!!edit} onOpenChange={v=>{if(!v)setEdit(null);}}><DialogContent dir="rtl" className="max-h-[90vh] max-w-4xl overflow-y-auto"><DialogHeader><DialogTitle>إدارة بوابة الدفع</DialogTitle></DialogHeader>{edit&&<PaymentGatewaySetup key={edit.id} orgId={orgId} initial={edit}/>}</DialogContent></Dialog></>;
}
