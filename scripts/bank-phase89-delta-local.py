"""New proofless/late-proof and secret-reference tests, no repeat of prior finance suites."""
import hashlib
import json
import subprocess
import sys
import time
import uuid
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from importlib.util import spec_from_file_location, module_from_spec

ROOT = Path(__file__).resolve().parents[1]
OUT = Path('/tmp/p89-final/delta')

def load(name, file):
    spec = spec_from_file_location(name, ROOT / 'scripts' / file)
    if spec is None or spec.loader is None:
        raise RuntimeError('Missing local module')
    m = module_from_spec(spec); spec.loader.exec_module(m); return m

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    runner = load('runner', 'bank-phase7-run-local.py'); r = runner.r
    f = load('f', 'bank-phase7-finance-e2e.py')
    pg = runner.find_pg_ctl(); checks = []; retired = []
    def check(id, rule, passed):
        checks.append({'id': id, 'rule': rule, 'passed': bool(passed)})
        print('PASS' if passed else 'FAIL', id, rule, flush=True)
        if not passed: raise AssertionError(rule)
    def refuse(id, rule, sql, user=f.ACCOUNTANT, contains=None):
        before = f.counts(); error = f.run(sql, user=user, fail=True)
        check(id, rule, (contains is None or contains in error) and before == f.counts())
    try:
        runner.start(pg)
        stamp = str(time.time_ns())
        for name in ('p7_synthetic','p7_recovered'):
            if r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{name}';", 'postgres').stdout.strip() == '1':
                retired.append(runner.retire(name)); r.execute(f'ALTER DATABASE {name} RENAME TO {name}_history_{stamp};', 'postgres')
        r.execute('CREATE DATABASE p7_synthetic;', 'postgres')
        runner.command(['pg_restore','-h',r.SOCKET,'-p',r.PORT,'-U','nobody','-d','p7_synthetic','--exit-on-error',str(runner.OUT/'synthetic-recovery.dump')])
        # Local Vault stand-in is only used for reference-integrity tests; no encryption claim.
        r.execute('ALTER TABLE vault.decrypted_secrets ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();')
        migrations=[]
        for file in ('banking-phase89-proofless.sql','banking-phase89-secret-integrity.sql'):
            source=ROOT/'db'/file; r.execute(source.read_text()); migrations.append({'file':str(source.relative_to(ROOT)),'sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'applied':True})
        r.execute('INSERT INTO private.bank_test_environment VALUES(true,true) ON CONFLICT(id) DO UPDATE SET ready=true;')
        r.execute(f"UPDATE bank_accounts SET is_synthetic=true WHERE id='{f.ACCOUNT}';")
        # Replay this original owner-facing ACL omitted by the finance-only restorer.
        r.execute('GRANT EXECUTE ON FUNCTION public.bank_connection_secret_clear(uuid,text) TO authenticated;')
        tx=str(uuid.uuid4())
        _,_,_,children=f.fixture(10000,3)
        for child,amount in zip(children,(5000,3000,2000)): child['allocations'][0]['amount']=amount
        f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) VALUES('{tx}','{f.ACCOUNT}','in','mock','SAR','NO-PROOF-{tx}','NO-PROOF-{tx}',10000,'2026-12-10','confirmed');")
        selected=[c['student_id'] for c in children]
        arr='ARRAY['+','.join(f.lit(s) for s in selected)+']::uuid[]'
        call=f"SELECT bank_finance_prepare('{tx}',{arr},'توزيع حوالة اصطناعية دون طلب إثبات');"
        refuse('NO_PROOF_PERMISSION','Guardian cannot select students for financial approval',call,f.GUARDIAN,'permission')
        before=f.counts(); mid=f.run(call,user=f.ACCOUNTANT)
        check('NO_PROOF_PREPARE','Student selection is non-financial and creates no claim',before==f.counts() and f.scalar(f"SELECT claim_id FROM bank_transaction_matches WHERE id='{mid}'")['claim_id'] is None)
        detail=json.loads(f.run(f"SELECT bank_finance_detail('{mid}');",user=f.ACCOUNTANT))
        check('NO_PROOF_DETAIL','Selected three students and live obligations returned',len(detail['students'])==3)
        key=str(uuid.uuid4()); payload={'revision':detail['revision'],'students':children}
        result=json.loads(f.run(f.approve(mid,key,payload),user=f.ACCOUNTANT)); after=f.counts()
        check('A069','Proofless accountant approval reuses existing collection engine',result['linked_amount']==10000 and after['collections']-before['collections']==3)
        check('A070','Exactly one group and three student receipts',after['groups']-before['groups']==1 and after['receipts']-before['receipts']==3)
        check('A071','Proofless committed replay creates no rows',json.loads(f.run(f.approve(mid,key,payload),user=f.ACCOUNTANT))==result and f.counts()==after)
        refuse('NO_PROOF_REPEAT','A second preparation cannot fund the same transfer',call,contains='already matched')
        claim=str(uuid.uuid4())
        f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; SET rikaz.bank_action='claim_submit'; INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,amount,transfer_date,request_key,status,claim_no) VALUES('{claim}','{f.PARENT}','{f.SCHOOL}','{f.ACCOUNT}',5000,'2026-12-10',gen_random_uuid(),'pending_financial','LATE-{claim[:8]}'); INSERT INTO bank_transfer_claim_students(claim_id,student_id,amount) VALUES('{claim}','{selected[0]}',5000);")
        # Registered synthetic attachment metadata; the separate existing upload journey
        # proves Storage bytes. This suite does not claim a fresh real upload.
        f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transfer_claim_attachments(claim_id,org_id,school_id,version,storage_path,file_name,mime,size,sha256) VALUES('{claim}','{f.ORG}','{f.SCHOOL}',1,'synthetic/{claim}/proof.png','proof.png','image/png',1,repeat('a',64));")
        key2=str(uuid.uuid4()); attach=f"SELECT bank_claim_attach('{tx}','{claim}','{key2}');"
        before_attach=f.counts(); attached=json.loads(f.run(attach,user=f.ACCOUNTANT))
        check('LATE_PROOF_ZERO_FINANCE','Late proof associates only the entitled 5,000 collection, zero new payment',attached['amount']==5000 and attached['new_amount']==0 and len(attached['collections'])==1 and before_attach==f.counts())
        check('LATE_PROOF_REPLAY','Identical attachment replay creates no rows',json.loads(f.run(attach,user=f.ACCOUNTANT))==attached and before_attach==f.counts())
        refuse('LATE_PROOF_CHANGED','Changed claim with the same key is refused',f"SELECT bank_claim_attach('{tx}',gen_random_uuid(),'{key2}');")
        refuse('LATE_PROOF_PERMISSION','Guardian cannot attach evidence through accountant RPC',attach,f.GUARDIAN,'permission')
        family=json.loads(f.run(f"SELECT bank_family_collection_summary('{claim}');",user=f.GUARDIAN))
        check('A100_FAMILY_SCOPE','Family summary has exactly 5,000 and one receipt, never whole 10,000 transfer',len(family['groups'])==1 and family['groups'][0]['total']==5000 and len(family['receipts'])==1)
        refuse('A100_OTHER_FAMILY','Another group cannot read family receipt summary',f"SELECT bank_family_collection_summary('{claim}');",'71000000-0000-0000-0000-000000000006','unavailable')
        for fn in ('bank_operation_list','bank_finance_queue'):
            args=f"'{f.ORG}'" if fn=='bank_operation_list' else f"'{f.SCHOOL}'"
            refuse('A100_REPORT_SCOPE',f'Other-school user cannot read {fn}',f'SELECT {fn}({args});','71000000-0000-0000-0000-000000000008')
        # Actual SQL paths with foreign/missing references; never log a value.
        mock=f.run("SELECT id FROM banks WHERE code='MOCK' LIMIT 1;")
        conn=f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; SELECT bank_connection_save('{f.ORG}','{{\"bank_id\":\"{mock}\",\"name\":\"مرجع اصطناعي\",\"kind\":\"mock\",\"auth_method\":\"api_key\",\"api_url\":\"https://mock.invalid\"}}'::jsonb);")
        vid=str(uuid.uuid4())
        f.run(f"INSERT INTO bank_connection_secrets(connection_id,kind,vault_id) VALUES('{conn}','api_key','{vid}');")
        refuse('A009','Missing Vault UUID rejected by actual SQL helper',f"SELECT _bank_conn_secret_values('{conn}');",None,'secret reference invalid')
        f.run(f"INSERT INTO vault.decrypted_secrets(id,name,decrypted_secret) VALUES('{vid}','bank_conn_{uuid.uuid4().hex}_api_key','synthetic-value');")
        refuse('A010','Foreign connection reference refused even with an existing secret',f"SELECT _bank_conn_secret_values('{conn}');",None,'secret reference invalid')
        ticket=str(uuid.uuid4())
        f.run(f"INSERT INTO bank_secret_tickets(id,connection_id,purpose,actor,revision) SELECT '{ticket}',id,'test','{f.OWNER}',config_revision FROM bank_connections WHERE id='{conn}';")
        refuse('A010_RUNTIME','Actual runtime refuses foreign secret before returning values',f"SELECT _bank_conn_runtime('{ticket}');",None,'secret reference invalid')
        refuse('A010_CLEAR','Clear refuses foreign secret instead of deleting it',f"SELECT bank_connection_secret_clear('{conn}','api_key');",f.OWNER,'secret reference invalid')
        f.run(f"UPDATE vault.decrypted_secrets SET name='bank_conn_{conn.replace('-','')}_api_key' WHERE id='{vid}';")
        check('A009_VALID','Correct connection-owned reference succeeds',json.loads(f.run(f"SELECT _bank_conn_secret_values('{conn}');"))=={'api_key':'synthetic-value'})
        refuse('A010_AUTH','Authenticated caller cannot call secret helper directly',f"SELECT _bank_conn_secret_values('{conn}');",f.OWNER,'permission denied')
        # Fresh archive includes the new tables, associations, functions, ACL and finance rows.
        digest_query="SELECT encode(extensions.digest(convert_to(coalesce(string_agg(to_jsonb(x)::text,'' ORDER BY id),''),'UTF8'),'sha256'),'hex') FROM sf_collections x;"
        financial_before=f.run(digest_query)
        dump=OUT/'post-migration.dump'
        with dump.open('wb') as stream: subprocess.run(['pg_dump','-h',r.SOCKET,'-p',r.PORT,'-U','nobody','-Fc','p7_synthetic'],check=True,stdout=stream)
        r.execute('CREATE DATABASE p7_recovered;','postgres')
        runner.command(['pg_restore','-h',r.SOCKET,'-p',r.PORT,'-U','nobody','-d','p7_recovered','--exit-on-error',str(dump)])
        check('POST_MIGRATION_RESTORE','New finance rows and association restored identically',financial_before==f.run(digest_query,database='p7_recovered') and f.run('SELECT count(*) FROM bank_claim_collection_evidence;')==f.run('SELECT count(*) FROM bank_claim_collection_evidence;',database='p7_recovered'))
        restored=json.loads(f.run(f"SELECT bank_family_collection_summary('{claim}');",database='p7_recovered',user=f.GUARDIAN))
        check('POST_MIGRATION_FUNCTIONAL','Restored family receipt readback remains exact',restored==family)
        (OUT/'migrations.json').write_text(json.dumps(migrations,indent=2))
        (OUT/'restore.json').write_text(json.dumps({'archiveSha256':hashlib.sha256(dump.read_bytes()).hexdigest(),'restored':True,'cloudRestore':False,'originalRowsImported':0},indent=2))
    finally:
        (OUT/'checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2))
        if (runner.DATA/'postmaster.pid').exists():
            for name in ('p7_synthetic','p7_recovered'):
                if r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{name}';",'postgres').stdout.strip()=='1': retired.append(runner.retire(name))
            runner.command(['runuser','-u','nobody','--',str(pg),'-D',str(runner.DATA),'stop','-m','fast'])
        (OUT/'cleanup.json').write_text(json.dumps({'retired':retired,'serverStopped':not (runner.DATA/'postmaster.pid').exists()},indent=2))

if __name__=='__main__': main()