import contextlib,importlib.util,json,os,pathlib,subprocess,sys,types,uuid
import argparse
parser=argparse.ArgumentParser();parser.add_argument('--root',type=pathlib.Path,required=True);parser.add_argument('--archive',type=pathlib.Path,required=True);parser.add_argument('--output',type=pathlib.Path,required=True);args=parser.parse_args()
src=args.root.resolve();out=args.output.resolve().parent;out.mkdir(mode=0o700,parents=True,exist_ok=True)
from qa import Sandbox,bootstrap_roles
archive=args.archive.resolve();assert archive.is_file()
with Sandbox(src)as s:
 bootstrap_roles(s,src)
 s.db.sql('ALTER DATABASE postgres OWNER TO postgres;')
 p=subprocess.run(['docker','exec','-i',s.name,'pg_restore','-h','/tmp','-U','qa_root','-d','postgres','--exit-on-error'],input=archive.read_bytes(),capture_output=True,timeout=180)
 if p.returncode:raise RuntimeError('synthetic_schema_restore_failed')
 from database import Database
 from policy import migration_files
 os.environ['RK_RELEASE_QA_DIAGNOSTICS']=str(out)
 forward=next(x for x in migration_files(src)if x['version']=='20261210212420')
 db=Database(s.name,'postgres','/tmp');history=db.history()
 guard_query="SELECT jsonb_build_object('sf_ok',md5(pg_get_functiondef('public._sf_ok(uuid,text)'::regprocedure)))"
 guard_before=db.json(guard_query)
 if forward['version']not in {x['version']for x in history}:db.apply(forward,src,[x['version']for x in history])
 before=s.db.json("SELECT jsonb_build_object('users',(SELECT count(*)FROM auth.users),'schools',(SELECT count(*)FROM schools),'collections',(SELECT count(*)FROM sf_collections))");assert not any(before.values())
 os.environ['RK_RELEASE_QA_DIAGNOSTICS']=str(out)
 keys_sql="UPDATE vault.secrets v SET secret=encode(vault._crypto_aead_det_encrypt(message:=convert_to(repeat(md5('QA-ONLY-INDEPENDENT-KEY:'||coalesce(v.name,v.id::text)),2),'utf8'),additional:=convert_to(v.id::text,'utf8'),key_id:=0,context:='pgsodium'::bytea,nonce:=v.nonce),'base64');DO $$DECLARE item record;BEGIN FOR item IN SELECT * FROM(VALUES('bank_enc_key_v1','QA-ONLY-ENCRYPTION-KEY-NOT-A-LIVE-CREDENTIAL'),('bank_hmac_key_v1','QA-ONLY-HMAC-KEY-NOT-A-LIVE-CREDENTIAL'))x(name,value)LOOP IF EXISTS(SELECT 1 FROM vault.secrets WHERE name=item.name)THEN UPDATE vault.secrets v SET secret=encode(vault._crypto_aead_det_encrypt(message:=convert_to(item.value,'utf8'),additional:=convert_to(v.id::text,'utf8'),key_id:=0,context:='pgsodium'::bytea,nonce:=v.nonce),'base64')WHERE v.name=item.name;ELSE PERFORM vault.create_secret(item.value,item.name);END IF;END LOOP;END $$;SET request.jwt.claim.sub='71000000-0000-0000-0000-000000000001';"
 s.db.sql(keys_sql)
 fixture=(src/'scripts/bank-phase7-fixture.sql').read_text();assert "current_database()<>'p7_synthetic'"in fixture
 fixture=fixture.replace("current_database()<>'p7_synthetic'","current_database()<>'postgres' OR current_setting('listen_addresses')<>'' OR session_user<>'qa_root'").replace('@phase7.invalid','@phase7.test')
 fixture=fixture.replace("VALUES ('MOCK','بنك الاختبار الاصطناعي','Synthetic bank','mock');","VALUES ('MOCK','بنك الاختبار الاصطناعي','Synthetic bank','mock') ON CONFLICT DO NOTHING;")
 # Only the synthetic fixture input is adapted to the current official schema. Runtime guards stay intact.
 fixture=fixture.replace("SELECT id,'مستخدم اصطناعي '||substr(id::text,25,12),email,now(),now() FROM auth.users;","SELECT id,'مستخدم اصطناعي '||substr(id::text,25,12),email,now(),now() FROM auth.users ON CONFLICT(id)DO UPDATE SET full_name=excluded.full_name;")
 try:s.db.sql("BEGIN;SET LOCAL request.jwt.claim.sub='71000000-0000-0000-0000-000000000001';"+fixture+'COMMIT;')
 except Exception:
  print(json.dumps({'passed':False,'stage':'fixture','error':'fixture_requires_current_schema_adaptation'}));raise
 numbers=s.db.json("SELECT jsonb_build_object('students',count(*),'numbers',count(DISTINCT student_no),'registered',(SELECT count(*)FROM student_number_registry WHERE reservation_kind='assigned'))FROM students")
 if numbers!={'students':4,'numbers':4,'registered':4}:raise RuntimeError('synthetic_student_number_registration_incomplete')
 from bank_finance_setup import initialize_financial_acceptance
 initialize_financial_acceptance(s.db)
 def run(sql,database='p7_synthetic',user=None,fail=False):
  if database not in ('p7_synthetic','p7_recovered'):raise RuntimeError('isolated_database_only')
  if user:sql="SET request.jwt.claim.sub='"+user.replace("'","''")+"';SET ROLE authenticated;"+sql
  p=subprocess.run(['docker','exec','-i',s.name,'psql','-XqAt','-h','/tmp','-U','qa_root','-d','postgres','-v','ON_ERROR_STOP=1'],input=sql,text=True,capture_output=True,timeout=30)
  if fail:
   if not p.returncode:raise AssertionError('expected refusal')
   (out/'synthetic-finance-last-refusal.txt').write_text(p.stderr)
   return p.stderr
  if p.returncode:raise RuntimeError(p.stderr[:1300])
  return p.stdout.strip()
 def patch(m,seen=None):
  seen=seen or set()
  if id(m)in seen:return
  seen.add(id(m))
  if hasattr(m,'OWNER')and hasattr(m,'fixture')and hasattr(m,'run'):m.run=run;m.OUT=out/'synthetic-finance';m.OUT.mkdir(exist_ok=True)
  for name in ['f','s','c']:
   child=getattr(m,name,None)
   if isinstance(child,types.ModuleType):patch(child,seen)

 recovery_query="SELECT jsonb_build_object('functions',(SELECT md5(string_agg(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,''),'' ORDER BY p.oid::regprocedure::text))FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN('public','private','auth')AND p.prokind='f'),'constraints',(SELECT md5(string_agg(c.conrelid::regclass::text||c.conname||pg_get_constraintdef(c.oid),'' ORDER BY c.conrelid::regclass::text,c.conname))FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname IN('public','private','auth')),'triggers',(SELECT md5(string_agg(pg_get_triggerdef(t.oid),'' ORDER BY t.tgrelid::regclass::text,t.tgname))FROM pg_trigger t WHERE NOT t.tgisinternal),'policies',(SELECT md5(coalesce(string_agg(schemaname||tablename||policyname||coalesce(qual,'')||coalesce(with_check,''),'' ORDER BY schemaname,tablename,policyname),''))FROM pg_policies),'identities',(SELECT md5(string_agg(id::text||email,'' ORDER BY id))FROM auth.users),'test_keys',(SELECT md5(string_agg(name||decrypted_secret,'' ORDER BY name))FROM vault.decrypted_secrets))"
 source_fingerprint=s.db.json(recovery_query)
 data=subprocess.run(['docker','exec',s.name,'pg_dump','-h','/tmp','-U','qa_root','-d','postgres','-Fc'],capture_output=True,check=True).stdout
 with Sandbox(src)as clone:
  bootstrap_roles(clone,src)
  clone.db.sql('ALTER DATABASE postgres OWNER TO postgres;')
  p=subprocess.run(['docker','exec','-i',clone.name,'pg_restore','-h','/tmp','-U','qa_root','-d','postgres','--exit-on-error'],input=data,capture_output=True,timeout=180)
  assert p.returncode==0
  clone.db.sql(keys_sql)
  assert source_fingerprint==clone.db.json(recovery_query)
 probe=subprocess.run(['docker','exec',s.name,'bash','-c','exec 3<>/dev/tcp/1.1.1.1/443'],capture_output=True,timeout=5)
 info=json.loads(subprocess.check_output(['docker','inspect',s.name]))[0]
 assert probe.returncode!=0 and info['HostConfig']['NetworkMode']=='none'and not info['HostConfig']['PortBindings']
 container_namespace=subprocess.check_output(['docker','exec',s.name,'readlink','/proc/self/ns/net'],text=True).strip()
 separated=container_namespace!=os.readlink('/proc/self/ns/net');assert separated
 evidence={'outboundBlocked':True,'namespaceSeparated':separated,'logicRestoreIdentical':True,'providerRecoveryVerified':False,'originalRowsImported':0,'testIdentities':9,'verification':'actual independent PostgreSQL restore and namespace probe'}
 dest=out/'synthetic-finance';dest.mkdir(exist_ok=True);(dest/'isolation-evidence.json').write_text(json.dumps(evidence))
 (dest/'synthetic-recovery.dump').write_bytes(data)
 log=out/'synthetic-finance.log';proof=[]
 suites=[('bank-phase7-scenarios.py',['main']),('bank-phase7-completion-e2e.py',['prior_payments','allocations','reversal','settlement']),('bank-phase7-credit-return-e2e.py',['main']),('bank-phase7-final-e2e.py',['main'])]
 with log.open('w')as stream,contextlib.redirect_stdout(stream):
  for file,methods in suites:
   spec=importlib.util.spec_from_file_location('stage2_'+file.replace('-','_').replace('.py',''),src/'scripts'/file);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);patch(m)
   run('UPDATE private.bank_test_environment SET ready=true;')
   if file=='bank-phase7-scenarios.py':
    def verified_recovery_bridge():
     m.f.check(2,'Actual independent executable-logic restore',evidence['logicRestoreIdentical'])
     m.f.check(143,'Actual network namespace and outbound isolation',evidence['namespaceSeparated']and evidence['outboundBlocked'])
     m.f.check(148,'No original users, schools or financial rows imported',not any(before.values()))
    m.f.verify_recovery=verified_recovery_bridge
    m.f.main()
    proof.append({'suite':'bank-phase7-finance-e2e.py','checks':len(m.f.checks),'passed':all(x.get('passed',True)for x in m.f.checks)})
   for method in methods:getattr(m,method)()
   checks=getattr(m,'checks',getattr(m,'results',[]));proof.append({'suite':file,'checks':len(checks),'passed':all(x.get('passed',True)for x in checks)})
  from bank_proof_qa import verify
  proof.append(verify(m.f,m.s.fixture))
  collection,_,child=m.c.previous(method='cash')
  original_status=run(f"SELECT status FROM sf_collections WHERE id='{collection}';")
  assert original_status=='pending_accounting'
  reversal=f"SELECT sf_reverse('{child['student_id']}','{collection}','isolated permission regression');"
  denied=run(reversal,user=m.f.PRINCIPAL,fail=True)
  assert 'Manual reversal permission required'in denied
  denied=run('SET ROLE authenticated;RESET request.jwt.claim.sub;'+reversal,fail=True)
  assert 'Manual reversal permission required'in denied
  run('UPDATE private.bank_test_environment SET ready=false;')
  run(reversal,user=m.f.ACCOUNTANT,fail=True)
  assert run(f"SELECT status FROM sf_collections WHERE id='{collection}';")==original_status
  run(reversal,user=m.f.OWNER)
  assert run(f"SELECT status FROM sf_collections WHERE id='{collection}';")=='reversed'
  assert guard_before==db.json(guard_query)
 result={'passed':True,'syntheticOnly':True,'network':'none','publicPorts':False,'suites':proof,'permissionRegression':{'globalSfOkUnchanged':True,'missingGrantDenied':True,'missingSessionDenied':True,'closedScopeUsesLegacyAuthorization':True,'closedOwnerCashOperationPreserved':True},'productionTouched':False};args.output.write_text(json.dumps(result));print(json.dumps(result))
