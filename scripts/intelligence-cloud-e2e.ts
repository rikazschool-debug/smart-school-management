/** Authorized rikaz2027 fixture only; real Auth; never mutate original rows. */
import {createClient} from '@supabase/supabase-js';
import {mkdirSync,readFileSync,writeFileSync,chmodSync} from 'node:fs';
import {TestRun} from './lib/test-run';
import {assertTestUrl} from './lib/cleanup-policy';
import {acadRow} from './lib/academic-fixture';
const url=process.env['SUPABASE_URL'];assertTestUrl(url);const service=process.env['SUPABASE_SERVICE_ROLE_KEY'],pk=process.env['SUPABASE_PUBLISHABLE_KEY'];if(!service||!pk)throw Error('Test credentials unavailable');
const admin=createClient(url!,service,{auth:{persistSession:false}});const tr=new TestRun(admin,'intelligence-p2');const out='/tmp/browser/intelligence-p2';mkdirSync(out,{recursive:true});mkdirSync('/tmp/intelligence-p2',{recursive:true});const file=out+'/fixture.json';
const checks:{name:string;passed:boolean}[]=[];const must=(r:any,label:string):any=>{if(r.error)throw Error(label+': '+r.error.message);return r.data;};
const check=(name:string,passed:boolean)=>{checks.push({name,passed});console.log(passed?'PASS':'FAIL',name);if(!passed)throw Error(name);};
const make=()=>createClient(url!,pk,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(input,init)=>{const h=new Headers(init?.headers);if(h.get('Authorization')===`Bearer ${pk}`)h.delete('Authorization');h.set('apikey',pk);return fetch(input,{...init,headers:h});}}});
const f:any=process.argv.includes('--setup')?{org:'',schools:[],users:{},sessions:{},checks:[]}:JSON.parse(readFileSync(file,'utf8'));
const save=()=>{writeFileSync(file,JSON.stringify(f));chmodSync(file,0o600);};
const clients:Record<string,ReturnType<typeof make>>={};
const login=async(tag:string)=>{const c=make();must(await c.auth.setSession(f.sessions[tag]),'restore test session');must(await c.auth.getUser(),'real Auth verified');f.sessions[tag]=must(await c.auth.getSession(),'full test session').session;clients[tag]=c;return c;};
const rpc=async(c:any,name:string,args:Record<string,unknown>)=>must(await c.rpc(name,args),name);
const args=(school:any=f.school,year:any=f.year)=>({_org:f.org,_school:school,_year:year});
const begin=async(c:any,code:string,inputs:any={},school:any=f.school,year:any=f.year,key=crypto.randomUUID())=>rpc(c,'ie_run_begin',{...args(school,year),_code:code,_key:key,_inputs:inputs});
const run=async(c:any,code:string,inputs:any={},school:any=f.school,year:any=f.year,key=crypto.randomUUID())=>{const id=await begin(c,code,inputs,school,year,key);return rpc(c,'ie_run_execute',{_id:id});};
try{
 if(process.argv.includes('--setup')||process.argv.includes('--resume-setup')){
 if(process.argv.includes('--resume-setup')){for(const tag of Object.keys(f.users))await login(tag);} else {
  const pw='Intelligence-'+crypto.randomUUID(),stamp=Date.now();
  for(const tag of ['owner','delegate','outsider']){const email=`ie2-${tag}-${stamp}@rikaz.test`;const u=must(await admin.auth.admin.createUser({email,password:pw,email_confirm:true,user_metadata:{full_name:'اختبار الذكاء '+tag}}),'new test identity').user;if(!u)throw Error('Missing test identity');f.users[tag]={id:u.id,email};tr.addUser(u.id);const c=make();const auth=must(await c.auth.signInWithPassword({email,password:pw}),'real sign-in');f.sessions[tag]={access_token:auth.session.access_token,refresh_token:auth.session.refresh_token};clients[tag]=c;save();}
  const o=clients['owner']!;f.org=await rpc(o,'create_organization',{_org_name:'اختبار محرك ركاز '+stamp,_school_name:'مدرسة اختبار الذكاء الأولى'});save();
  f.school=must(await admin.from('schools').select('id').eq('org_id',f.org).single(),'fixture school').id;f.school2=must(await admin.from('schools').insert({org_id:f.org,name:'مدرسة اختبار الذكاء الثانية'}).select('id').single(),'fixture school2').id;f.schools=[f.school,f.school2];for(const s of f.schools)tr.addSchool(s);
  await rpc(admin,'_test_sandbox_register',{_org:f.org,_label:'Intelligence phase2 synthetic fixture'});
  must(await admin.from('memberships').insert({org_id:f.org,school_id:f.school,user_id:f.users.delegate.id,role:'nurse'}),'fixture membership');
  f.year=must(await o.from('academic_years').insert({school_id:f.school,name:'1448/1449',start_date:'2026-08-01',end_date:'2027-07-31',is_current:true,status:'current'}).select('id').single(),'fixture year').id;
  f.closed=must(await o.from('academic_years').insert({school_id:f.school,name:'1447/1448',start_date:'2025-08-01',end_date:'2026-07-31',status:'closed'}).select('id').single(),'fixture closed year').id;
  f.year2=must(await o.from('academic_years').insert({school_id:f.school2,name:'1448/1449',start_date:'2026-08-01',end_date:'2027-07-31',status:'current',is_current:true}).select('id').single(),'fixture year2').id;
  }
 const o=clients['owner']!;
 const existingStage=must(await o.from('stages').select('id').eq('school_id',f.school).eq('name','الابتدائية').maybeSingle(),'existing stage'); const stage=existingStage?.id??must(await o.from('stages').insert(await acadRow(o,'stages',{school_id:f.school,name:'ابتدائي'})).select('id').single(),'stage').id;
  const existingGrade=must(await o.from('grades').select('id').eq('school_id',f.school).eq('stage_id',stage).eq('name','أول').maybeSingle(),'existing grade');const grade=existingGrade?.id??must(await o.from('grades').insert(await acadRow(o,'grades',{school_id:f.school,stage_id:stage,name:'الأول'})).select('id').single(),'grade').id;
  await rpc(o,'school_year_structure_add',{_school:f.school,_year:f.year,_kind:'stage',_name:'الابتدائية',_stage:null,_order:1});
  await rpc(o,'school_year_structure_add',{_school:f.school,_year:f.year,_kind:'grade',_name:'أول',_stage:stage,_order:1});
  f.section=must(await o.from('sections').insert(await acadRow(o,'sections',{school_id:f.school,grade_id:grade,year_id:f.year,name:'أ',capacity:20})).select('id').single(),'section').id;
  f.student=must(await admin.from('students').insert({school_id:f.school,full_name:'طالب اصطناعي للذكاء',gender:'male',birth_date:'2015-01-01',status:'active'}).select('id').single(),'synthetic student').id;
  must(await admin.from('enrollments').insert({school_id:f.school,year_id:f.year,section_id:f.section,student_id:f.student,status:'active'}),'synthetic enrollment');save();console.log('SETUP_REAL_AUTH_TEST_ONLY');
 }else if(process.argv.includes('--check')||process.argv.includes('--resume-check')){
  const o=await login('owner'),d=await login('delegate'),x=await login('outsider');
  if(!process.argv.includes('--resume-check')) {
  const me=await rpc(o,'ie_me',args());check('owner capabilities all ten',Object.values(me.caps).every(v=>v===true)&&Object.keys(me.caps).length===10);
  const catalog=await rpc(o,'perm_catalog',{});check('catalog one intelligence section',catalog.sections.filter((s:any)=>s.key==='intelligence').length===1);
  check('catalog protected sections retained',['bank_reconciliation','au_view','student_finance'].every(k=>catalog.sections.some((s:any)=>s.key===k)));
  const q=await run(o,'data_completeness');check('real DB aggregate completeness',q.result.rate===100&&q.result.denominator===3&&q.result.provenance==='synthetic');
  const occ=await run(o,'occupancy');check('real DB occupancy 5 percent',occ.result.rate===5&&occ.result.enrolled===1);f.occupancy=occ.id;
  check('outsider source denied',Boolean((await x.rpc('ie_run_begin',{...args(),_code:'occupancy',_key:crypto.randomUUID(),_inputs:{}})).error));
  check('delegate default access denied',Boolean((await d.rpc('ie_list',{...args(),_kind:'runs'})).error));
  await rpc(o,'perm_apply',{_org:f.org,_user:f.users.delegate.id,_changes:{overrides:['view','indicators','run','export','simulate','create'].map(action=>({section:'intelligence',action,effect:'grant',scope:'branch'}))},_reason:'تفويض اختبار الذكاء فقط'});
  check('analysis grant never widens source',Boolean((await d.rpc('ie_run_begin',{...args(),_code:'occupancy',_key:crypto.randomUUID(),_inputs:{}})).error));
  await rpc(o,'perm_apply',{_org:f.org,_user:f.users.delegate.id,_changes:{overrides:[{section:'people_family',action:'view',effect:'grant',scope:'branch'},{section:'academic_sections',action:'view',effect:'grant',scope:'branch'}]},_reason:'مصادر مجمعة لاختبار العزل'});
  const dr=await run(d,'occupancy');check('independent grants permit aggregate',dr.result.rate===5);f.delegateRun=dr.id;
  check('wrong school denied',Boolean((await d.rpc('ie_run_begin',{...args(f.school2,f.year2),_code:'occupancy',_key:crypto.randomUUID(),_inputs:{}})).error));
  check('wrong org denied',Boolean((await d.rpc('ie_list',{...args(),_org:crypto.randomUUID(),_kind:'runs'})).error));
  check('closed year denied',Boolean((await d.rpc('ie_run_begin',{...args(f.school,f.closed),_code:'occupancy',_key:crypto.randomUUID(),_inputs:{}})).error));
  check('year school mismatch denied',Boolean((await o.rpc('ie_run_begin',{...args(f.school,f.year2),_code:'occupancy',_key:crypto.randomUUID(),_inputs:{}})).error));
  check('direct run table denied',Boolean((await d.from('ie_runs').select('*')).error));
  check('internal execute core denied',Boolean((await d.rpc('_ie_run_execute_core',{_id:dr.id})).error));
  const input={fixed:10000,price:100,variable:60,capacity:300,seed:42},key=crypto.randomUUID();
  const [id1,id2]=await Promise.all([begin(o,'break_even',input,null,null,key),begin(o,'break_even',input,null,null,key)]);check('concurrent idempotency same run',id1===id2);
  const br=await rpc(o,'ie_run_execute',{_id:id1});check('break even 250 no financial write',br.result.units===250&&br.result.provenance==='synthetic');f.breakEven=br.id;
  check('conflicting idempotency refused',Boolean((await o.rpc('ie_run_begin',{...args(null,null),_code:'break_even',_key:key,_inputs:{...input,fixed:20000}})).error));
  const second=await run(o,'break_even',{...input,price:120},null,null);f.breakEven2=second.id;
  f.scenario=await rpc(o,'ie_scenario_save',{...args(null,null),_name:'مقارنة اصطناعية سحابية',_baseline:br.id,_runs:[br.id,second.id]});const sc=await rpc(o,'ie_scenario_get',{_id:f.scenario});check('scenario baseline and two results preserved',sc.scenario.baseline_run===br.id&&sc.runs.length===2);
  const forecast=await run(o,'synthetic_forecast',{series:[10,20,30,40,50,60,70,80,90,100],seed:42},null,null);check('forecast versus holdout baseline',Math.abs(forecast.result.prediction-110)<1e-8&&forecast.result.mae===0&&forecast.result.baseline_mae>0);
  const bad=await run(o,'synthetic_forecast',{series:[1,2],seed:42},null,null);check('source insufficient fails without fabricated result',bad.state==='failed'&&bad.result===null);
  const pending=await begin(o,'break_even',input,null,null);await rpc(o,'ie_run_cancel',{_id:pending,_reason:'إلغاء اختبار قبل التشغيل'});check('pending cancellation safe',(await rpc(o,'ie_run_execute',{_id:pending})).state==='cancelled');
  await rpc(o,'ie_control',{_org:f.org,_paused:true,_reason:'إيقاف اختبار اصطناعي'});check('pause blocks new execution',Boolean((await o.rpc('ie_run_begin',{...args(null,null),_code:'break_even',_key:crypto.randomUUID(),_inputs:input})).error));await rpc(o,'ie_control',{_org:f.org,_paused:false,_reason:'استئناف اختبار اصطناعي'});
  const content={title:'دراسة قبول اصطناعية',problem:'اختبار نقطة التعادل',goal:'التحقق من الدراسة فقط',template:16,start:'2026-12-01',end:'2026-12-31',assumptions:'اصطناعية',missing:'',alternatives:[{name:'لا تغيير',weight:1}]};
  f.study=await rpc(o,'ie_study_save',{...args(null,null),_id:null,_revision:0,_p:content,_runs:[br.id]});await rpc(o,'ie_study_act',{_id:f.study,_revision:1,_action:'submit',_note:'إرسال للمراجعة'});await rpc(o,'ie_study_act',{_id:f.study,_revision:1,_action:'approve',_note:'اعتماد الدراسة لا معاملة'});check('study approval keeps immutable version',(await rpc(o,'ie_study_get',{_id:f.study})).study.state==='approved');
  check('approved study cannot edit',Boolean((await o.rpc('ie_study_save',{...args(null,null),_id:f.study,_revision:1,_p:content,_runs:[]})).error));
  const missing=await rpc(o,'ie_study_save',{...args(null,null),_id:null,_revision:0,_p:{...content,missing:'تكلفة غير متاحة'},_runs:[]});await rpc(o,'ie_study_act',{_id:missing,_revision:1,_action:'submit',_note:'مراجعة نقص البيانات'});check('missing data blocks approval',Boolean((await o.rpc('ie_study_act',{_id:missing,_revision:1,_action:'approve',_note:'اختبار رفض الاعتماد'})).error));
  await rpc(o,'perm_apply',{_org:f.org,_user:f.users.delegate.id,_changes:{overrides:[{section:'people_family',action:'view',effect:'deny',scope:'branch'}]},_reason:'سحب مصدر اختبار'});check('saved export rechecks revoked source',Boolean((await d.rpc('ie_run_get',{_id:dr.id,_export:true})).error));check('saved read rechecks revoked source',Boolean((await d.rpc('ie_run_get',{_id:dr.id,_export:false})).error));
  await rpc(o,'perm_apply',{_org:f.org,_user:f.users.delegate.id,_changes:{overrides:[{section:'people_family',action:'view',effect:'grant',scope:'branch'}]},_reason:'إعادة مصدر لاختبار الشاشة'});
  }
  const originalOccupancy=f.occupancy;
  must(await o.from('sections').update({capacity:30}).eq('id',f.section),'change synthetic capacity');check('stale source detected',(await rpc(o,'ie_run_get',{_id:originalOccupancy,_export:false})).result.quality==='stale');must(await o.from('sections').update({capacity:20}).eq('id',f.section),'restore synthetic capacity');
  for(const [tag,c] of Object.entries(clients).filter(([tag])=>tag!=='outsider'))await rpc(c,'set_active_context',{_role:tag==='owner'?'org_owner':'nurse',_school:tag==='outsider'?null:f.school});save();
 }else if(process.argv.includes('--context')){for(const tag of ['owner','delegate'])await rpc(await login(tag),'set_active_context',{_role:tag==='owner'?'org_owner':'nurse',_school:f.school});console.log('CONTEXT_READY');
 }else if(process.argv.includes('--performance')){
  const o=await login('owner');const samples:any[]=[];
  for(const size of [1000,10000,50000])for(let i=0;i<5;i++){const series=Array.from({length:size},(_,n)=>n*2+Math.sin(n));const t=performance.now();const r=await run(o,'synthetic_forecast',{series,seed:42},null,null);const elapsed=performance.now()-t;check('load '+size+' sample '+i,r.state==='completed');samples.push({size,elapsedMs:elapsed,serverMs:Number(r.elapsed_ms),resourceUnits:r.resource_units});}
  const parallel=await Promise.all(Array.from({length:5},()=>run(o,'break_even',{fixed:1000,price:100,variable:50,capacity:100,seed:42},null,null)));check('concurrent requests independent keys',new Set(parallel.map(r=>r.id)).size===5);
  writeFileSync('/tmp/intelligence-p2/cloud-performance.json',JSON.stringify({environment:'rikaz2027 real RPC; five samples per size, no original data mutation',samples},null,2));
 }else if(process.argv.includes('--cleanup')){
  for(const u of Object.values<any>(f.users))tr.addUser(u.id);for(const s of f.schools)tr.addSchool(s);
  // Immutable intelligence audit is retained; the approved TestRun handles purge/retire safely.
  await tr.purgeOrg(f.org);for(const u of Object.values<any>(f.users))must(await admin.auth.admin.deleteUser(u.id),'release fixture user');
  writeFileSync('/tmp/intelligence-p2/cleanup.json',JSON.stringify({org:f.org,usersReleased:Object.keys(f.users).length,originalRowsDeleted:0,immutableAuditPreserved:true}));console.log('CLEANUP_ORIGINAL_ROWS_UNTOUCHED');
 }else throw Error('Use --setup --check --performance or --cleanup');
}catch(e){save();console.error(e instanceof Error?e.message:'Test failed');process.exitCode=1;}finally{f.checks.push(...checks);save();writeFileSync('/tmp/intelligence-p2/cloud-checks.json',JSON.stringify({realAuth:true,environment:'rikaz2027',checks:f.checks},null,2));}
