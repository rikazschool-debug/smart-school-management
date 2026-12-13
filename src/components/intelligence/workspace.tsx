import { Suspense, useState } from 'react';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { BrainCircuit, Gauge, Layers, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { selectCls } from '@/components/ui/native-select';
import { EmptyState, ErrorState, ForbiddenState, LoadingState, PageHeader } from '@/components/states';
import { useSession, arabicError } from '@/lib/session';
import { useWorkspaceYear } from '@/lib/workspace-year';
import { DOMAINS, TOOLS, type Algorithm, type IeRun } from '@/lib/intelligence/catalog';
import { ieCapsOptions, ieListOptions, ieRpc, type IeContext, type IeCaps } from '@/lib/intelligence/client';
import { explain, forecastSchema, simulationSchema } from '@/lib/intelligence/model';
import { setExportBrandOverride } from '@/lib/export-brand';
import { useSchoolLogo } from '@/components/school-logo';
import { useOrgLogo } from '@/components/org-logo';
import { intelligenceFontCss } from '@/lib/intelligence/export-font';
import { exportPdf, exportXlsx } from '@/lib/export';
import { Decisions } from './decisions';
import { Algorithms } from './algorithms';
export type IeSearch = { tab?: string; domain?: string; scope?: string; run?: string; study?: string; scenario?: string };
const panel='rounded-xl border bg-card p-4 sm:p-5';
const stateLabels:Record<string,string>={pending:'بانتظار التشغيل',completed:'مكتمل',blocked:'غير مؤهل',failed:'فشل',cancelled:'ملغى',draft:'مسودة',review:'مراجعة',approved:'معتمدة',returned:'معادة',rejected:'مرفوضة'};
const codeLabels:Record<string,string>={data_completeness:'اكتمال حقول الطلاب',occupancy:'إشغال الشعب والطاقة',synthetic_forecast:'تنبؤ خطي اصطناعي',break_even:'محاكاة نقطة التعادل'};
export function IntelligenceWorkspace({search}:{search:IeSearch}) {
 const {active,user}=useSession();const year=useWorkspaceYear(active?.schoolId);
 if(!active?.orgId || ['guardian','student'].includes(active.role))return <ForbiddenState/>;
 const central=search.scope==='central'||!active.schoolId;
 const c:IeContext={org:active.orgId,school:central?null:active.schoolId,year:central?null:year?.year?.id??null};
 return <Suspense fallback={<LoadingState/>}><Workspace key={`${user.id}/${c.org}/${c.school}/${c.year}`} c={c} user={user.id} search={search}/></Suspense>;
}
function Workspace({c,user,search}:{c:IeContext;user:string;search:IeSearch}) {
 const {data:me,error}=useSuspenseQuery(ieCapsOptions(c,user)); if(error)throw error;
 if(!me.caps['view'])return <ForbiddenState/>;
 const tab=search.tab??'dashboard';const domain=DOMAINS.find(d=>d[0]===search.domain);
 const supported=['dashboard','quality','simulation','forecast','decisions','history','algorithms','recommendations'];
 return <div dir="rtl" className="space-y-5" data-testid="intelligence-ready">
  <PageHeader title="الذكاء والتحليل" desc="حسابات محلية موثقة ودراسات معزولة؛ لا تعديل للمعاملات ولا قرارات حساسة تلقائية." eyebrow="محرك ركاز للذكاء والخوارزميات" action={<Link to="/app" className="text-sm text-primary">العودة إلى الرئيسية</Link>}/>
  <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-secondary/30 p-3 text-sm"><ShieldCheck className="size-5 text-primary"/><span>النطاق: {c.school?'المدرسة الحالية':'المجموعة — مستقل عن العام الدراسي'} · {c.school?(c.year?'عام محدد':'لم يُحدد عام دراسي'):'محاكاة ودراسات مركزية'}</span><Link to="/app/intelligence" search={{...search,scope:c.school?'central':'school'}} className="ms-auto font-semibold text-primary">{c.school?'النطاق المركزي':'نطاق المدرسة'}</Link></div>
  <nav aria-label="أدوات الذكاء المشتركة" className="grid grid-cols-2 gap-2 rounded-xl border bg-card p-3 sm:grid-cols-3 lg:grid-cols-4">{TOOLS.map(([k,label])=><Link key={k} to="/app/intelligence" search={{...(search.scope?{scope:search.scope}:{}),tab:k}} aria-current={tab===k?'page':undefined} className={`flex min-h-12 items-center gap-2 rounded-lg border p-2 text-sm ${tab===k?'border-primary bg-primary text-primary-foreground':'bg-background hover:bg-secondary'}`}><BrainCircuit className="size-4 shrink-0"/><span>{label}</span></Link>)}</nav>
  {me.paused&&<p role="status" className="rounded-xl border border-destructive/30 p-3 text-destructive">المحرك موقوف؛ النتائج السابقة لا تعاد تلقائيًا.</p>}
  {domain?<EmptyState title={domain[1]} hint="الهيكل التخصصي مؤسس؛ خوارزميات هذا المجال غير مكتملة في المرحلة الثانية. لا توجد نتائج تشغيلية مزعومة."/>:!supported.includes(tab)?<EmptyState title={TOOLS.find(x=>x[0]===tab)?.[1]??'أداة مستقبلية'} hint="غير منفذة تخصصيًا في هذه المرحلة. لا يوجد إجراء تشغيلي أو إرسال تلقائي."/>:<Suspense fallback={<LoadingState/>}>
   {tab==='dashboard'&&<Dashboard c={c} user={user} me={me}/>}
   {tab==='quality'&&<SourceTools c={c} user={user} me={me}/>}
   {(tab==='simulation'||tab==='forecast')&&<Simulation c={c} user={user} me={me} forecast={tab==='forecast'} selected={search.scenario}/>}
   {(tab==='decisions'||tab==='history')&&<Decisions c={c} user={user} me={me} selected={search.study}/>}
   {tab==='algorithms'&&<Algorithms c={c} user={user} me={me}/>}
   {tab==='recommendations'&&<EmptyState title="لا توصية تشغيلية تلقائية" hint="تظهر تفسيرات النتائج عند فتح تشغيل مؤهل؛ اعتماد الدراسة لا يغير رسومًا أو رواتب أو بيانات طلاب."/>}
  </Suspense>}
  {search.run&&<Suspense fallback={<LoadingState/>}><RunResult id={search.run} c={c} user={user} me={me}/></Suspense>}
  <section className={panel}><h2 className="mb-3 flex items-center gap-2 font-bold"><Layers className="size-5 text-primary"/>المجالات الخمسة عشر</h2><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{DOMAINS.map(([k,label])=><Link key={k} to="/app/intelligence" search={{...(search.scope?{scope:search.scope}:{}),domain:k}} className="rounded-lg border p-3 text-sm hover:bg-secondary"><span className="block font-semibold">{label}</span><span className="mt-1 block text-xs text-muted-foreground">هيكل تخصصي — قيد الاستكمال</span></Link>)}</div></section>
 </div>;
}
function Dashboard({c,user,me}:{c:IeContext;user:string;me:IeCaps}) {
 return <><div className="grid gap-3 sm:grid-cols-3">{[['15','مجالًا تخصصيًا','هيكل ملاحي — ليس ادعاء تنفيذ'],['4','خوارزميات أساسية','حسابات مجمعة وتجارب اصطناعية'],['21','خطوة لدورة القرار','البنية محفوظة، التنفيذ التخصصي لاحقًا']].map(([v,label,hint])=><div key={label} className={panel}><Gauge className="mb-3 size-5 text-primary"/><p className="text-3xl font-bold">{v}</p><p className="mt-1 font-semibold">{label}</p><p className="mt-1 text-xs text-muted-foreground">{hint}</p></div>)}</div><SourceTools c={c} user={user} me={me}/><RunList c={c} user={user} me={me}/></>;
}
function useExecute(c:IeContext,user:string) {
 const qc=useQueryClient();return useMutation({mutationFn:async({code,inputs}:{code:Algorithm;inputs:Record<string,unknown>})=>{
  const id=await ieRpc<string>('ie_run_begin',{_org:c.org,_school:c.school,_year:c.year,_code:code,_key:crypto.randomUUID(),_inputs:inputs});
  await ieRpc<IeRun>('ie_run_execute',{_id:id});return ieRpc<IeRun>('ie_run_get',{_id:id,_export:false});
 },onSuccess:()=>qc.invalidateQueries({queryKey:['intelligence',user]}),onError:e=>toast.error(arabicError(e))});
}
function SourceTools({c,user,me}:{c:IeContext;user:string;me:IeCaps}) {
 const run=useExecute(c,user);return <section className={panel}><h2 className="mb-2 font-bold">فحص المصادر الرسمية</h2><p className="mb-4 text-sm text-muted-foreground">قراءة مجمعة فقط. يعاد فحص صلاحية الطلاب والهيكل الأكاديمي؛ نقص السعة أو البيانات لا يحول إلى صفر.</p>{!c.school||!c.year?<p role="status" className="text-sm">اختر نطاق المدرسة وعامًا متاحًا لإجراء التحليل الفعلي.</p>:<div className="flex flex-wrap gap-2"><Button disabled={!me.caps['run']||me.paused||run.isPending} onClick={()=>run.mutate({code:'data_completeness',inputs:{}})}>تحليل اكتمال البيانات</Button><Button variant="outline" disabled={!me.caps['run']||me.paused||run.isPending} onClick={()=>run.mutate({code:'occupancy',inputs:{}})}>تحليل الإشغال والطاقة</Button></div>}{run.data&&<Suspense fallback={<LoadingState/>}><FreshResult id={run.data.id} c={c} user={user}/></Suspense>}</section>;
}
function Result({run}:{run:IeRun}) {
 const r=run.result;const fields:Record<string,string>={rows:'عدد السجلات',complete:'الحقول المكتملة',denominator:'المقام',rate:'النسبة %',sections:'الشعب',enrolled:'الطلاب المسكنون',capacity:'الطاقة',units:'وحدات التعادل',contribution:'مساهمة الوحدة',feasible:'داخل السعة',prediction:'التوقع التجريبي',baseline:'خط الأساس',mae:'خطأ MAE',baseline_mae:'خطأ خط الأساس',quality:'جودة البيانات',provenance:'نوع المصدر',missing_capacity:'سعات مفقودة',duplicate_enrollments:'قيد مكرر',unplaced_or_wrong_section:'قيد غير مطابق'};
 return <div className="mt-4 space-y-3 rounded-xl border bg-secondary/20 p-4" data-testid="intelligence-result"><h3 className="font-bold">{codeLabels[run.code]} · {stateLabels[run.state]??run.state} · الإصدار {run.version}</h3>{r?<><dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">{Object.entries(fields).filter(([k])=>k in r).map(([k,label])=><div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold">{r[k]===null?'غير متاح':r[k]===true?'نعم':r[k]===false?'لا':({qualified:'مؤهلة',missing:'ناقصة',partial:'جزئية',stale:'قديمة',synthetic:'اصطناعية',unclassified:'غير محسومة',actual:'فعلية'} as Record<string,string>)[String(r[k])]??String(r[k])}</dd></div>)}</dl><ul className="space-y-1 text-xs leading-6 text-muted-foreground">{explain(run.code,r,run.created_at).map(x=><li key={x}>{x}</li>)}</ul></>:<p>{run.failure?'تعذر التشغيل؛ تحقق من المدخلات والمصدر.':'لا نتيجة محسوبة.'}</p>}<Link to="/app/intelligence" search={{run:run.id,scope:run.school_id?'school':'central'}} className="text-sm font-semibold text-primary">فتح النتيجة المحفوظة</Link></div>;
}
function FreshResult({id,c,user}:{id:string;c:IeContext;user:string}) {const {data,error,isFetching}=useQuery({queryKey:['intelligence',user,c.org,c.school,c.year,'fresh',id],refetchInterval:5000,retry:false,staleTime:0,queryFn:()=>ieRpc<IeRun>('ie_run_get',{_id:id,_export:false})});if(error)return <ForbiddenState/>;if(!data||isFetching)return <LoadingState/>;return <Result run={data}/>;}
function RunResult({id,c,user,me}:{id:string;c:IeContext;user:string;me:IeCaps}) {
 const {active}=useSession();const schoolLogo=useSchoolLogo(c.school);const orgLogo=useOrgLogo(c.org);
 const {data:run,error}=useQuery({retry:false,refetchInterval:5000,queryKey:['intelligence',user,c.org,c.school,c.year,'run',id],staleTime:0,queryFn:()=>ieRpc<IeRun>('ie_run_get',{_id:id,_export:false})});
 if(error)return <ForbiddenState/>;if(!run)return <LoadingState/>; if(run.school_id!==c.school||run.year_id!==c.year)return <ForbiddenState/>;
 const download=async(pdf:boolean)=>{try {const school=c.school?active?.schoolName:active?.orgName;if(!school)throw new Error('جهة التقرير غير متاحة');await setExportBrandOverride(school,c.school?schoolLogo.data:orgLogo.data);const fresh=await ieRpc<IeRun>('ie_run_get',{_id:id,_export:true});const r=fresh.result??{};const rows=Object.entries(r).filter(([,v])=>v===null||['string','number','boolean'].includes(typeof v)).map(([k,v])=>[k,v===null?'غير متاح':String(v)]);const meta={title:'نتيجة الذكاء والتحليل',school,filters:[codeLabels[fresh.code]??fresh.code,'الإصدار '+fresh.version],note:explain(fresh.code,r,fresh.created_at).join(' | ')};if(pdf)await exportPdf(meta,['المؤشر','القيمة'],rows,{fontEmbedCSS:await intelligenceFontCss()});else exportXlsx(meta,['المؤشر','القيمة'],rows);}catch(e){toast.error(arabicError(e));}finally{await setExportBrandOverride(null);}};
 return <section className={panel}><h2 className="font-bold">النتيجة المحفوظة</h2><Result run={run}/><div className="mt-3 flex gap-2"><Button variant="outline" disabled={!me.caps['export']} onClick={()=>download(false)}>تصدير Excel</Button><Button variant="outline" disabled={!me.caps['export']} onClick={()=>download(true)}>تصدير PDF</Button></div></section>;
}
function RunList({c,user,me}:{c:IeContext;user:string;me:IeCaps}) {
 if(!me.caps['indicators'])return <p className="text-sm">عرض سجل النتائج يحتاج تفويض المؤشرات.</p>;
 return <Runs c={c} user={user}/>;
}
function Runs({c,user}:{c:IeContext;user:string}) {
 const {data}=useSuspenseQuery(ieListOptions<IeRun>(c,user,'runs'));
 return <section className={panel}><h2 className="mb-3 font-bold">آخر عمليات التشغيل</h2><p className="mb-3 text-xs text-muted-foreground">آخر 100 تشغيل فقط؛ هذه قائمة مقتطعة وليست مجموعًا شاملًا.</p>{!data.length?<EmptyState title="لا عمليات تشغيل محفوظة" hint="ابدأ تحليلًا مصرحًا أو تجربة اصطناعية؛ لا توجد مؤشرات مدرسية وهمية."/>:<div className="space-y-2">{data.map(r=><Link key={r.id} to="/app/intelligence" search={{scope:c.school?'school':'central',run:r.id}} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm"><span>{codeLabels[r.code]??r.code}</span><span>{stateLabels[r.state]} · {Number(r.elapsed_ms??0).toFixed(1)} ms</span></Link>)}</div>}</section>;
}
function Simulation({c,user,me,forecast,selected}:{c:IeContext;user:string;me:IeCaps;forecast:boolean;selected:string|undefined}) {
 const run=useExecute(c,user);const [values,setValues]=useState({fixed:'10000',price:'100',variable:'60',capacity:'300',seed:'42',series:'10,20,30,40,50,60,70,80,90,100'});
 const submit=(e:React.FormEvent)=>{e.preventDefault();try{const input=forecast?forecastSchema.parse({series:values.series.split(/[,،\s]+/).filter(Boolean).map(Number),seed:Number(values.seed)}):simulationSchema.parse({fixed:Number(values.fixed),price:Number(values.price),variable:Number(values.variable),capacity:Number(values.capacity),seed:Number(values.seed)});run.mutate({code:forecast?'synthetic_forecast':'break_even',inputs:input});}catch(e){toast.error(e instanceof Error?e.message:'تحقق من الافتراضات');}};
 return <section className={panel}><h2 className="mb-2 font-bold">{forecast?'التنبؤ التجريبي':'مختبر محاكاة نقطة التعادل'}</h2><p className="mb-4 rounded-lg border bg-secondary/30 p-3 text-sm">جميع المدخلات أدناه فرضيات اصطناعية. لا اتصال بالمالية ولا تغيير للأرصدة أو الرسوم. النموذج حتمي؛ البذرة محفوظة لإعادة الإنتاج.</p><form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">{(forecast?[['series','السلسلة الاصطناعية'],['seed','بذرة المحاكاة']]:[['fixed','التكلفة الثابتة'],['price','سعر الوحدة المفترض'],['variable','التكلفة المتغيرة للوحدة'],['capacity','السعة المفترضة'],['seed','بذرة المحاكاة']]).map(([k,label])=><div key={k} className="space-y-1"><Label htmlFor={'ie-'+k}>{label}</Label><Input id={'ie-'+k} value={values[k as keyof typeof values]} onChange={e=>setValues({...values,[k as string]:e.target.value})} type={k==='series'?'text':'number'} required/></div>)}<div className="sm:col-span-2"><Button type="submit" disabled={!me.caps['simulate']||me.paused||run.isPending}>{run.isPending?'جارٍ حساب التجربة…':'تشغيل التجربة الاصطناعية'}</Button></div></form>{run.data&&<Suspense fallback={<LoadingState/>}><FreshResult id={run.data.id} c={c} user={user}/></Suspense>}<Suspense fallback={<LoadingState/>}><RunList c={c} user={user} me={me}/>{me.caps['indicators']&&<Comparisons c={c} user={user} me={me} selected={selected}/>}</Suspense></section>;
}
function Comparisons({c,user,me,selected}:{c:IeContext;user:string;me:IeCaps;selected:string|undefined}) {
 const qc=useQueryClient();const {data:runs}=useSuspenseQuery(ieListOptions<IeRun>(c,user,'runs'));
 const {data:scenarios}=useSuspenseQuery({queryKey:['intelligence',user,c.org,c.school,c.year,'scenarios'],staleTime:0,queryFn:()=>ieRpc<{id:string;name:string}[]>('ie_scenario_list',{_org:c.org,_school:c.school,_year:c.year})});
 const eligible=runs.filter(r=>r.state==='completed'&&['break_even','synthetic_forecast'].includes(r.code));const [chosen,setChosen]=useState<string[]>([]);const [baseline,setBaseline]=useState('');const [name,setName]=useState('');
 const save=useMutation({mutationFn:()=>ieRpc('ie_scenario_save',{_org:c.org,_school:c.school,_year:c.year,_name:name,_baseline:baseline,_runs:chosen}),onSuccess:()=>{qc.invalidateQueries({queryKey:['intelligence',user]});toast.success('حُفظت المقارنة الاصطناعية');},onError:e=>toast.error(arabicError(e))});
 return <div className="mt-5 space-y-3 rounded-lg border p-4"><h3 className="font-bold">مقارنة السيناريوهات المحفوظة</h3><p className="text-xs text-muted-foreground">اختر تجربتين أو أكثر من النوع نفسه، وحدد السيناريو المرجعي. المدخلات وإصدارات التشغيل وبذرتها محفوظة.</p>{me.caps['simulate']&&<><Label htmlFor="scenario-name">اسم المقارنة</Label><Input id="scenario-name" value={name} onChange={e=>setName(e.target.value)}/><div className="space-y-2">{eligible.map(r=><label key={r.id} className="flex min-h-11 items-center gap-2 rounded border p-2 text-sm"><input type="checkbox" checked={chosen.includes(r.id)} onChange={e=>setChosen(e.target.checked?[...chosen,r.id]:chosen.filter(x=>x!==r.id))}/>{codeLabels[r.code]} · {r.id.slice(0,8)}</label>)}</div><Label htmlFor="scenario-baseline">السيناريو المرجعي</Label><select id="scenario-baseline" className={selectCls('w-full')} value={baseline} onChange={e=>setBaseline(e.target.value)}><option value="">اختر المرجع</option>{eligible.filter(r=>chosen.includes(r.id)).map(r=><option key={r.id} value={r.id}>{codeLabels[r.code]} · {r.id.slice(0,8)}</option>)}</select><Button disabled={chosen.length<2||name.trim().length<3||!chosen.includes(baseline)||save.isPending} onClick={()=>save.mutate()}>حفظ مقارنة السيناريوهات</Button></>}{scenarios.map(s=><Link key={s.id} to="/app/intelligence" search={{tab:'simulation',scope:c.school?'school':'central',scenario:s.id}} className="block rounded border p-3 text-sm text-primary">{s.name}</Link>)}{selected&&<Suspense fallback={<LoadingState/>}><ComparisonDetail id={selected} c={c} user={user}/></Suspense>}</div>;
}
function ComparisonDetail({id,c,user}:{id:string;c:IeContext;user:string}) {
 const {data,error}=useSuspenseQuery({queryKey:['intelligence',user,c.org,c.school,c.year,'scenario',id],refetchInterval:5000,retry:false,staleTime:0,queryFn:()=>ieRpc<{scenario:{name:string;baseline_run:string;school_id:string|null;year_id:string|null};runs:IeRun[]}>('ie_scenario_get',{_id:id})});if(error)throw error;
 if(data.scenario.school_id!==c.school||data.scenario.year_id!==c.year)return <ForbiddenState/>;
 return <div className="space-y-3"><h4 className="font-bold">{data.scenario.name}</h4>{data.runs.map(r=><div key={r.id}><p className="text-sm font-semibold">{r.id===data.scenario.baseline_run?'السيناريو المرجعي':'السيناريو البديل'}</p><Result run={r}/></div>)}</div>;
}
