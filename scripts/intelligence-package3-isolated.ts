/** Package-three root-cause experiment: exact engine in isolated PostgreSQL/WASM only. */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out='/tmp/intelligence-p3';mkdirSync(out,{recursive:true});
const db=new PGlite();
// Reuse the existing explicit surrounding permission doubles and exact ordered engine migrations.
const foundation=readFileSync('scripts/intelligence-db-isolated.ts','utf8');
const setup=foundation.slice(foundation.indexOf('await db.exec(`')+15,foundation.indexOf('`);\nfor(const m'));
await db.exec(setup);
const {readdirSync}=await import('node:fs');
for(const m of readdirSync('supabase/migrations').filter(x=>/^202612131[1-4]/.test(x)&&x<'202612131237').sort())await db.exec(readFileSync('supabase/migrations/'+m,'utf8'));
const oldBlock=`SELECT regr_slope(v::text::double precision,i::double precision),regr_intercept(v::text::double precision,i::double precision) INTO slope,intercept FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i) WHERE i<=train;
last_value:=(r.inputs->'series'->>(train-1))::double precision;
SELECT avg(abs(v::text::double precision-(slope*i+intercept))),avg(abs(v::text::double precision-last_value)) INTO mae,bmae FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i) WHERE i>train;
SELECT regr_slope(v::text::double precision,i::double precision),regr_intercept(v::text::double precision,i::double precision) INTO slope,intercept FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i);`;
const newBlock=`WITH values_once AS MATERIALIZED (
 SELECT v::text::double precision AS y,i::double precision AS x FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY a(v,i)
), fits AS (
 SELECT regr_slope(y,x) FILTER(WHERE x<=train) AS ts,regr_intercept(y,x) FILTER(WHERE x<=train) AS ti,
 regr_slope(y,x) AS fs,regr_intercept(y,x) AS fi,max(y) FILTER(WHERE x=train) AS lv FROM values_once
)
SELECT fs,fi,lv,(SELECT avg(abs(y-(ts*x+ti))) FROM values_once WHERE x>train),
 (SELECT avg(abs(y-lv)) FROM values_once WHERE x>train)
 INTO slope,intercept,last_value,mae,bmae FROM fits;`;
const mutation=`DO $patch$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public._ie_run_execute_core(uuid)'::regprocedure) INTO definition;
 IF position($old$${oldBlock}$old$ IN definition)=0 THEN RAISE EXCEPTION 'intelligence core baseline mismatch'; END IF;
 definition:=replace(definition,$old$${oldBlock}$old$,$new$${newBlock}$new$);
 IF position('RETURN to_jsonb(r); END' IN definition)=0 THEN RAISE EXCEPTION 'intelligence return baseline mismatch'; END IF;
 definition:=replace(definition,'RETURN to_jsonb(r); END','r.inputs:=NULL; RETURN to_jsonb(r); END');
 EXECUTE definition;
END $patch$;
CREATE INDEX ie_runs_org_daily_budget ON public.ie_runs(org_id,created_at) INCLUDE(resource_units);
CREATE INDEX ie_runs_org_pending_budget ON public.ie_runs(org_id,created_at) WHERE state='pending';`;
writeFileSync(out+'/candidate.sql',mutation);
const owner='10000000-0000-0000-0000-000000000001',org='20000000-0000-0000-0000-000000000001';
await db.query('INSERT INTO organizations VALUES($1)',[org]);await db.query("SELECT set_config('test.uid',$1,false)",[owner]);
const oldDef=(await db.query<{d:string}>("SELECT pg_get_functiondef('public._ie_run_execute_core(uuid)'::regprocedure) d")).rows[0]!.d;
writeFileSync(out+'/rollback.sql',oldDef+';\nDROP INDEX public.ie_runs_org_daily_budget;\nDROP INDEX public.ie_runs_org_pending_budget;');
const cases=[Array.from({length:6},(_,i)=>i*10),Array(30).fill(42),[5,3,-2,9,4,12,7],Array.from({length:1000},(_,i)=>i*2+Math.sin(i)),Array.from({length:10000},(_,i)=>i*2+Math.sin(i)),Array.from({length:50000},(_,i)=>i*2+Math.sin(i))];
async function run(series:number[]){const start=performance.now();const id=(await db.query<{id:string}>("SELECT ie_run_begin($1,NULL,NULL,'synthetic_forecast',$2,$3) id",[org,crypto.randomUUID(),JSON.stringify({series,seed:42})])).rows[0]!.id;const beginMs=performance.now()-start;const exec=performance.now();const r=(await db.query<{j:any}>('SELECT ie_run_execute($1) j',[id])).rows[0]!.j;return {result:r.result,state:r.state,beginMs,executeMs:performance.now()-exec,serverMs:Number(r.elapsed_ms),responseBytes:Buffer.byteLength(JSON.stringify(r)),id};}
const baseline=[];for(const series of cases)baseline.push(await run(series));
const q="SELECT coalesce(sum(resource_units),0) FROM ie_runs WHERE org_id=$1 AND created_at>=date_trunc('day',now())";
await db.query(`INSERT INTO ie_runs(org_id,school_id,year_id,actor,request_key,algorithm_id,code,version,inputs,state,resource_units,created_at)
 SELECT org_id,school_id,year_id,actor,gen_random_uuid(),algorithm_id,code,version,'{}'::jsonb,'completed',1,
 CASE WHEN i%20=0 THEN now() ELSE now()-interval '30 days' END FROM ie_runs CROSS JOIN generate_series(1,20000) i WHERE id=$1`,[baseline[0]!.id]);
await db.exec('ANALYZE ie_runs');
const planBefore=(await db.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '+q,[org])).rows;
await db.exec(mutation);
await db.exec('ANALYZE ie_runs');
const optimized=[];const checks=[];for(let i=0;i<cases.length;i++){const r=await run(cases[i]!);optimized.push(r);const a=baseline[i]!;const equal=a.state===r.state&&JSON.stringify(a.result)===JSON.stringify(r.result);checks.push({name:'identical forecast '+cases[i]!.length,passed:equal});if(!equal)throw Error('Forecast changed at '+cases[i]!.length);const stored=(await db.query<{j:any}>('SELECT ie_run_get($1,false) j',[r.id])).rows[0]!.j;if(stored.inputs.series.length!==cases[i]!.length)throw Error('Stored inputs lost');checks.push({name:'stored inputs preserved '+cases[i]!.length,passed:true});}
const plan=(await db.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '+q,[org])).rows;
const forecastPlan=(await db.query(`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON)
 WITH values_once AS MATERIALIZED (
 SELECT v::text::double precision AS y,i::double precision AS x FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY a(v,i)
 ),fits AS (
 SELECT regr_slope(y,x) FILTER(WHERE x<=$2) AS ts,regr_intercept(y,x) FILTER(WHERE x<=$2) AS ti,
 regr_slope(y,x) AS fs,regr_intercept(y,x) AS fi,max(y) FILTER(WHERE x=$2) AS lv FROM values_once)
 SELECT fs,fi,lv,(SELECT avg(abs(y-(ts*x+ti))) FROM values_once WHERE x>$2),
 (SELECT avg(abs(y-lv)) FROM values_once WHERE x>$2) FROM fits`,[JSON.stringify(cases[5]),40000])).rows;
await db.exec(readFileSync(out+'/rollback.sql','utf8'));const restored=(await db.query<{d:string}>("SELECT pg_get_functiondef('public._ie_run_execute_core(uuid)'::regprocedure) d")).rows[0]!.d;
checks.push({name:'rollback exact definition',passed:restored===oldDef});if(restored!==oldDef)throw Error('Rollback mismatch');
writeFileSync(out+'/isolated-optimization.json',JSON.stringify({scope:'isolated PGlite; not cloud performance acceptance',baseline,optimized,checks,planBefore,plan,forecastPlan},null,2));
await db.close();console.log('ISOLATED_OPTIMIZATION',checks.length,'checks');console.log(JSON.stringify({baseline:baseline.map(r=>({serverMs:r.serverMs,bytes:r.responseBytes})),optimized:optimized.map(r=>({serverMs:r.serverMs,bytes:r.responseBytes}))}));
