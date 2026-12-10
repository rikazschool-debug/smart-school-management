"""Current banking ingestion/page throughput on synthetic 8.7 fixture only; every run rolls back."""
import os,json,pathlib,subprocess,time,uuid
root=pathlib.Path('/tmp/bank89');f=json.load(open('/tmp/browser/bank87/fixture.json'));u=os.environ['RIKAZ_TEST_DB_URL'];assert 'czoaudsfbinpkwqsmhrd' in u
for k in ['conn','acc','org']:
 uuid.UUID(f[k])
# Fixture iban is read from the account; no original account or transaction is touched.
records=json.loads((root/'performance.json').read_text())['runs'] if (root/'performance.json').exists() else []
sizes=[int(x) for x in os.environ.get('P89_SIZES','1000,5000,10000').split(',')]
for size in sizes:
 records=[r for r in records if r['size']!=size]
 sql=f"""begin; set local request.jwt.claim.sub='{f['users'][0]}';
 do $$ declare j uuid; lease jsonb; res jsonb; payload jsonb; i integer; total_new integer:=0; total_dup integer:=0; ib text; pass integer; st timestamptz; elapsed numeric; begin
 select iban into ib from bank_accounts where id='{f['acc']}' and is_synthetic and org_id='{f['org']}';if ib is null then raise exception 'synthetic_account_required';end if;
 for pass in 1..2 loop
 st:=clock_timestamp();total_new:=0;total_dup:=0;
 j:=bank_sync_request('{f['conn']}','{f['acc']}','2026-12-01','2026-12-10');
 for i in 0..({size}/500-1) loop
 lease:=_bank_sync_claim('test',j);
 select jsonb_agg(jsonb_build_object('account',jsonb_build_object('iban',ib),'bank_txn_id','P89-{size}-'||x,'bank_ref','P89-{size}-'||x,'currency','SAR','amount','10.01','direction','in','value_date','2026-12-10')) into payload from generate_series(i*500+1,(i+1)*500) x;
 res:=_bank_sync_commit(j,(lease->>'lease_token')::uuid,i,payload,case when i+1={size}/500 then null else ((i+1)*500)::text end);
 total_new:=total_new+(res->>'created')::integer;total_dup:=total_dup+(res->>'duplicates')::integer;
 end loop;
 elapsed:=extract(epoch from clock_timestamp()-st);
 if pass=1 and(total_new<>{size} or total_dup<>0) or pass=2 and(total_new<>0 or total_dup<>{size}) then raise exception 'wrong_counts: % %',total_new,total_dup;end if;
 raise notice 'P89_PERF %',jsonb_build_object('size',{size},'pass',pass,'seconds',elapsed,'new',total_new,'duplicate',total_dup,'pages',{size}/500,'page_size',500);
 end loop;
 end $$; rollback;"""
 t=time.monotonic();r=subprocess.run(['psql',u,'-X','-v','ON_ERROR_STOP=1','-c',sql],capture_output=True,text=True,timeout=600)
 for line in r.stderr.splitlines():
  if 'P89_PERF ' in line:records.append(json.loads(line.split('P89_PERF ',1)[1]))
 if r.returncode:raise RuntimeError('performance_failed_'+str(size)+': '+r.stderr[:800])
 print('completed',size,'wall_seconds',round(time.monotonic()-t,2),flush=True)
 (root/'performance.json').write_text(json.dumps({'scope':'current _bank_sync_commit/_bank_txn_ingest; synthetic account; each run rolled back; not a repeat of the 8.1 matching workload','runs':records,'concurrency':1,'rollback':True},indent=2))
print('PERFORMANCE_PASS',len(records))
