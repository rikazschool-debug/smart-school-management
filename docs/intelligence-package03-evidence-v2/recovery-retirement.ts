import {createClient} from '@supabase/supabase-js';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root='/tmp/intelligence-p3-v2', record=JSON.parse(readFileSync('/dev-server/docs/intelligence-package03-evidence/cleanup-record.json','utf8'));
const url=process.env['SUPABASE_URL'],key=process.env['SUPABASE_SERVICE_ROLE_KEY'];
if(url!=='https://czoaudsfbinpkwqsmhrd.supabase.co'||!key||record.org!=='5a45c0e3-1f1f-4fb3-983f-7d2590b7fd4e'||record.users.length!==22||record.schools.length!==2)throw Error('Approved inventory required');
const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(10000)})}});
function must(r:any,name:string){if(r.error)throw Error(name+': '+r.error.message);return r.data;}
const schools=must(await admin.from('schools').select('id').eq('org_id',record.org),'school inventory');if(schools.length!==2||schools.some((s:any)=>!record.schools.includes(s.id)))throw Error('School inventory differs');
const reg=must(await admin.from('test_sandbox_orgs').select('org_id,label').eq('org_id',record.org),'registered inventory');if(reg.length!==1)throw Error('Registered synthetic organization required');
if(must(await admin.rpc('_test_org_is_synthetic',{_org:record.org}),'synthetic boundary')!==true)throw Error('Synthetic boundary failed');
for(const id of record.users){const u=must(await admin.auth.admin.getUserById(id),'identity inventory').user;if(!u?.email?.endsWith('@rikaz.test'))throw Error('Non-test identity');}
async function audit(table:string){const all:any[]=[];for(let page=0;;page++){const rows=must(await admin.from(table).select('*').eq('org_id',record.org).order('id').range(page*500,page*500+499),'audit read');all.push(...rows);if(rows.length<500)return all;}}
const audits:any={};for(const table of ['access_audit','ie_events'])audits[table]=await audit(table);
const result:any={org:record.org,schools:record.schools,identities:[],originalRowsDeleted:0,auditHistoryDeleted:0,externalMessagesSent:0,sessionRevocation:{verified:false,reason:'Approved session tool requires per-identity user consent unavailable in this context. No admin sign-in link was minted; no Auth managed table was edited.'}};
function save(){writeFileSync(root+'/cleanup.json',JSON.stringify(result,null,2));}save();
result.retirement=must(await admin.rpc('_test_sandbox_retire',{_org:record.org,_reason:'Approved package-three recovery: preserve all engine and audit history; retire registered experiment'}),'retire fixture');save();
for(const id of record.users){const status:any={id,disabled:false};try{must(await admin.auth.admin.updateUserById(id,{ban_duration:'87600h'}),'disable synthetic identity');const u=must(await admin.auth.admin.getUserById(id),'verify identity').user;status.disabled=Boolean(u.banned_until&&new Date(u.banned_until).getTime()>Date.now());}catch(e){status.error=e instanceof Error?e.message:'Disable failed';}result.identities.push(status);save();console.log(JSON.stringify(status));}
result.after={schools:must(await admin.from('schools').select('id,is_active').eq('org_id',record.org),'school verification'),memberships:must(await admin.from('memberships').select('user_id').eq('org_id',record.org),'membership verification'),sandbox:must(await admin.from('test_sandbox_orgs').select('retired_at').eq('org_id',record.org),'sandbox verification')};
result.auditPreservation={};for(const table of ['access_audit','ie_events']){const after=await audit(table);const map=new Map(after.map((r:any)=>[r.id,JSON.stringify(r)]));result.auditPreservation[table]={originalRows:audits[table].length,unchanged:audits[table].every((r:any)=>map.get(r.id)===JSON.stringify(r)),sha256:createHash('sha256').update(JSON.stringify(audits[table])).digest('hex')};}
result.retirementAndDisableVerified=result.identities.length===22&&result.identities.every((r:any)=>r.disabled)&&result.after.memberships.length===0&&result.after.schools.every((s:any)=>!s.is_active)&&Object.values<any>(result.auditPreservation).every(r=>r.unchanged);
result.fullCleanupVerified=false;save();console.log('RETIREMENT_AND_DISABLE_VERIFIED',result.retirementAndDisableVerified);if(!result.retirementAndDisableVerified)process.exitCode=1;
