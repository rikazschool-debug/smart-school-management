"""Compare original/optimized engine on identical synthetic local fixtures only."""
import hashlib
import importlib.util
import json
import re
import subprocess
import sys
import time
import os
import threading
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parent))
spec=importlib.util.spec_from_file_location('recovery',Path(__file__).with_name('bank-phase7-isolated.py'))
if spec is None or spec.loader is None:
    raise RuntimeError('Recovery module missing')
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
ROOT=Path(__file__).resolve().parents[1]
OUT=Path('/tmp/p7/isolated')
ORG='72000000-0000-0000-0000-000000000001'
SCHOOL='73000000-0000-0000-0000-000000000001'
ACCOUNT='78000000-0000-0000-0000-000000000001'
PARENT='76000000-0000-0000-0000-000000000001'
OWNER='71000000-0000-0000-0000-000000000001'


OLD_LIMIT=float(os.environ.get('P8_OLD_LIMIT_SECONDS','0') or 0)
RESULT=os.environ.get('P8_RESULT','engineering-performance.json')


def engine(database,limit=0):
    start=time.monotonic();cursor=None;batches=0;added=0;processed=0
    while True:
        if limit and time.monotonic()-start>limit:
            return {'seconds':time.monotonic()-start,'batches':batches,'new':added,'processed':processed,'timedOut':True,'lastTxn':cursor}
        scope={'batch_size':100}
        if cursor: scope['after_txn']=cursor
        response=r.execute(f"SET track_functions='all'; SET request.jwt.claim.sub='{OWNER}'; SELECT public._bank_match_engine('{ORG}','{SCHOOL}','{json.dumps(scope)}','manual','{OWNER}');",database).stdout.strip().splitlines()[-1]
        result=json.loads(response)
        if result.get('errors'): raise RuntimeError(json.dumps(result['errors'])[:2000])
        batches+=1;added+=result['new_suggestions'];processed+=result['txns']
        if not result.get('has_more'):break
        cursor=result['next_txn']
    return {'seconds':time.monotonic()-start,'batches':batches,'new':added,'processed':processed}


def output(database,txn_filter=''):
    query="""SELECT coalesce(jsonb_agg(jsonb_build_object('txn',t.bank_txn_id,'claim',c.claim_no,'collection',col.ref,'kind',m.kind,'score',m.confidence,'class',m.classification,'status',m.status,'amount',m.matched_amount,'rules',m.rules_version,'evidence',m.evidence-'scored_at') ORDER BY t.bank_txn_id,c.claim_no,col.ref,m.kind),'[]') FROM bank_transaction_matches m JOIN bank_transactions t ON t.id=m.transaction_id LEFT JOIN bank_transfer_claims c ON c.id=m.claim_id LEFT JOIN sf_collections col ON col.id=m.collection_id"""+txn_filter+';'
    values=json.loads(r.execute(query,database).stdout.strip())
    return {'count':len(values),'sha256':hashlib.sha256(json.dumps(values,sort_keys=True).encode()).hexdigest(),'conflicts':sum(v['class']=='conflict' for v in values)}


def main():
    results=[]
    try:
        for arg in sys.argv[1:] or ['100','500','1000']:
            modes=('new',) if arg.startswith('new:') else ('old','new')
            size=int(arg.split(':')[-1])
            pair=[]
            for mode in modes:
                database=f'p7_perf_{mode}_{size}'
                present=r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{database}';",'postgres').stdout.strip()
                if present=='1':
                    r.execute(f'ALTER DATABASE {database} RENAME TO {database}_attempt_{time.time_ns()};','postgres')
                subprocess.run(['createdb','-h',r.SOCKET,'-p',r.PORT,'-U','nobody','-T','p7_recovered',database],check=True,capture_output=True)
                seed=f"""SET request.jwt.claim.sub='{OWNER}'; SET rikaz.bank_claim_rpc='on';
                INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,request_key,transfer_date,amount,claimed_ref,payer_name,status,claim_no)
                 SELECT md5('claim-'||i)::uuid,'{PARENT}','{SCHOOL}','{ACCOUNT}',md5('key-'||i)::uuid,'2026-12-09',100,'PERF-'||(i/2),'محول الأداء','submitted','P7-PERF-'||i FROM generate_series(0,{size-1}) i;
                INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,payer_name)
                 SELECT md5('txn-'||i)::uuid,'{ACCOUNT}','in','mock','SAR','P7-PERF-'||i,'PERF-'||(i/2),100,'2026-12-09','محول الأداء' FROM generate_series(0,{size-1}) i;
                ANALYZE bank_transactions; ANALYZE bank_transfer_claims;"""
                r.execute(seed,database)
                if mode=='new':
                    for artifact in ('banking-phase7-performance-availability.sql', 'banking-phase7-performance-bound.sql'):
                        sql=(ROOT/'db'/artifact).read_text()
                        sql=sql.replace("current_database()<>'p7_synthetic'",f"current_database()<>'{database}'")
                        r.execute(sql,database)
                plan=r.execute("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT c.* FROM bank_transfer_claims c WHERE account_id='"+ACCOUNT+"' AND school_id='"+SCHOOL+"' AND public._bank_norm_ref(claimed_ref)='PERF0';",database).stdout
                (OUT/f'performance-plan-{mode}-{size}.json').write_text(plan)
                limit=OLD_LIMIT if mode=='old' else 0
                first=engine(database,limit)
                if first.get('timedOut'):
                    ids=[f"P7-PERF-{i}" for i in range(size)]
                    done=json.loads(r.execute("SELECT coalesce(jsonb_agg(DISTINCT t.bank_txn_id),'[]') FROM bank_transaction_matches m JOIN bank_transactions t ON t.id=m.transaction_id;",database).stdout.strip())
                    flt=" WHERE t.bank_txn_id = ANY(ARRAY["+','.join("'"+x+"'" for x in done)+"]::text[])" if done else " WHERE false"
                    entry={'mode':mode,'size':size,'first':first,'timedOut':True,'limitSeconds':limit,'doneTxns':done,'prefixOutput':output(database,flt),'filter':flt}
                    pair.append(entry);print(mode,size,'TIMED OUT after',round(first['seconds'],1),'processed',first['processed'],flush=True)
                    r.execute('UPDATE private.bank_test_environment SET ready=false; UPDATE organizations SET is_active=false; UPDATE schools SET is_active=false;',database)
                    continue
                (OUT/f'performance-profile-{mode}-{size}.txt').write_text(r.execute("SELECT pg_sleep(0.6); SELECT funcname,calls,round(total_time) total_ms,round(self_time) self_ms FROM pg_stat_user_functions ORDER BY self_time DESC LIMIT 25;",database).stdout);before=output(database);replay=engine(database);after=output(database)
                entry={'mode':mode,'size':size,'first':first,'replay':replay,'output':before,'stableReplay':before==after and replay['new']==0}
                if first['processed']!=size or not entry['stableReplay']:raise AssertionError('Incomplete or duplicate engine run')
                pair.append(entry)
                print(mode,size,'first',round(first['seconds'],3),'replay',round(replay['seconds'],3),'suggestions',before['count'],flush=True)
                r.execute('UPDATE private.bank_test_environment SET ready=false; UPDATE organizations SET is_active=false; UPDATE schools SET is_active=false;',database)
            if len(pair)==1:
                results.append({'size':size,'runs':pair,'equalOutput':None,'newOnly':True});continue
            if pair[0].get('timedOut'):
                new_db=f'p7_perf_new_{size}'
                equal=pair[0]['prefixOutput']==output(new_db,pair[0]['filter'])
                results.append({'size':size,'runs':pair,'equalOutput':None,'equalPrefixOutput':equal,'oldTimedOut':True})
                if not equal:raise AssertionError('Optimization changed results on the old engine prefix')
                continue
            equal=pair[0]['output']==pair[1]['output']
            results.append({'size':size,'runs':pair,'equalOutput':equal})
            if not equal:raise AssertionError('Optimization changed authoritative matching results')
    finally:
        (OUT/RESULT).write_text(json.dumps(results,indent=2))


if __name__=='__main__':main()