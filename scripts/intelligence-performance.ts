/** Pure local workload lab: exact official SQL, fixture only; CPU/RSS are process-level, not cloud resource claims. */
import { PGlite } from '@electric-sql/pglite';
import {readFileSync,writeFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {assertTestUrl} from './lib/cleanup-policy';
const url=process.env['SUPABASE_URL'];assertTestUrl(url);const f=JSON.parse(readFileSync('/tmp/browser/intelligence-p2/fixture.json','utf8'));
const c=createClient(url!,process.env['SUPABASE_PUBLISHABLE_KEY']!,{auth:{persistSession:false}});await c.auth.setSession(f.sessions.owner);
const samples:any[]=[];
// Same exact protected reader before/after a burst, original records read-only.
async function base(label:string){for(let i=0;i<12;i++){const t=performance.now();const r=await c.rpc('org_schools_overview',{_org:f.org});if(r.error)throw Error(r.error.message);samples.push({label,ms:performance.now()-t});}}
await base('before');
const db=new PGlite();await db.exec('CREATE TABLE workload(i integer,v double precision);');const resource:any[]=[];
for(const size of [1000,10000,50000]){
 await db.exec(`TRUNCATE workload;INSERT INTO workload SELECT i,i*2+sin(i) FROM generate_series(1,${size}) i;`);
 for(let j=0;j<12;j++){const cpu=process.cpuUsage(),mem=process.memoryUsage(),t=performance.now();const r=await db.query(`SELECT regr_slope(v,i),regr_intercept(v,i),count(*) FROM workload`);resource.push({size,ms:performance.now()-t,cpuMicroseconds:process.cpuUsage(cpu).user+process.cpuUsage(cpu).system,rssBytes:process.memoryUsage().rss,heapDelta:process.memoryUsage().heapUsed-mem.heapUsed,rows:Number((r.rows[0] as any).count)});}
}
await db.close();
const inputs={fixed:1000,price:100,variable:50,capacity:100,seed:42};for(let i=0;i<10;i++){const b=await c.rpc('ie_run_begin',{_org:f.org,_school:null,_year:null,_code:'break_even',_key:crypto.randomUUID(),_inputs:inputs});if(b.error)throw Error(b.error.message);const r=await c.rpc('ie_run_execute',{_id:b.data});if(r.error)throw Error(r.error.message);}
await base('after');
writeFileSync('/tmp/intelligence-p2/performance-baseline.json',JSON.stringify({note:'12 samples each: same test-org overview before and after intelligence burst; not a baseline of all platform operations. CPU and RSS measured locally in PGlite process, cloud CPU/RSS not observable.',samples,resource},null,2));console.log('PERFORMANCE_BASELINE_LOCAL_RESOURCES_COMPLETE');
