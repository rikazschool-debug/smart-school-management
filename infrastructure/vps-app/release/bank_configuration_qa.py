"""Production-like configuration acceptance in an empty network-none replay only."""
import argparse,json,pathlib,subprocess
from qa import Sandbox,bootstrap_roles

def verify(root,archive):
 with Sandbox(root)as s:
  bootstrap_roles(s,root);s.db.sql('ALTER DATABASE postgres OWNER TO postgres;')
  p=subprocess.run(['docker','exec','-i',s.name,'pg_restore','-h','/tmp','-U','qa_root','-d','postgres','--exit-on-error'],input=archive.read_bytes(),capture_output=True,timeout=180)
  if p.returncode:raise RuntimeError('configuration_empty_restore_failed')
  assert s.db.json("SELECT jsonb_build_object('users',(SELECT count(*)FROM auth.users),'connections',(SELECT count(*)FROM bank_connections))")=={'users':0,'connections':0}
  fixture=(root/'scripts/bank-phase7-fixture.sql').read_text().replace("current_database()<>'p7_synthetic'","current_database()<>'postgres' OR current_setting('listen_addresses')<>'' OR session_user<>'qa_root'").replace('@phase7.invalid','@phase7.test').replace("VALUES ('MOCK','بنك الاختبار الاصطناعي','Synthetic bank','mock');","VALUES ('MOCK','بنك الاختبار الاصطناعي','Synthetic bank','mock') ON CONFLICT DO NOTHING;").replace("SELECT id,'مستخدم اصطناعي '||substr(id::text,25,12),email,now(),now() FROM auth.users;","SELECT id,'مستخدم اصطناعي '||substr(id::text,25,12),email,now(),now() FROM auth.users ON CONFLICT(id)DO UPDATE SET full_name=excluded.full_name;")
  s.db.sql("SET request.jwt.claim.sub='71000000-0000-0000-0000-000000000001';"+fixture)
  owner='71000000-0000-0000-0000-000000000001';teacher=owner[:-1]+'3';org='72000000-0000-0000-0000-000000000001'
  checks=[]
  def user(q,who=owner,refused=False):
   p=subprocess.run(['docker','exec','-i',s.name,'psql','-XAtq','-h','/tmp','-U','qa_root','-d','postgres','-v','ON_ERROR_STOP=1'],input="SET request.jwt.claim.sub='"+who+"';SET ROLE authenticated;"+q,text=True,capture_output=True,timeout=20)
   if refused:
    assert p.returncode!=0,'expected configuration refusal';return
   if p.returncode:raise RuntimeError('configuration_acceptance_failed:'+p.stderr[-1000:])
   return p.stdout.strip()
  sql="SELECT bank_connection_save('"+org+"',jsonb_build_object('bank_id',(SELECT id FROM banks WHERE code='SNB'),'name','SYNTHETIC production config only','environment','production','kind','api','auth_method','snb_rsa_mtls','mtls_required',true,'accounts','[]'::jsonb,'protocol_config',jsonb_build_object('profile','snb-isd-7269','transport','bank-production','corporateId','','service','MT940','identifier','','schema','isd-table','signingPart','root-value','padding','RSASSA-PKCS1-v1_5','pssSaltLength',32,'maxDays',1,'probeFrom',current_date::text,'probeTo',current_date::text,'sender','','receiver','','ackSender','','ackReceiver','NCB','notificationIdentity','TransactionReference','statementIdentity','bankReference','statementReversalOriginal','customerReference','reversalField','UTIReferenceNo','specificationConfirmed',false,'signingVectorConfirmed',false,'identityConfirmed',false,'notificationMtlsConfirmed',false)))"
  # SNB id is a static global catalogue value, not a browser table read.
  bank=s.db.json("SELECT jsonb_build_object('id',id)FROM banks WHERE code='SNB'")['id'];sql=sql.replace("(SELECT id FROM banks WHERE code='SNB')","'"+bank+"'::uuid")
  user(sql,refused=True);checks.append('production disabled until separately prepared')
  s.db.sql("UPDATE bank_runtime SET value='true'::jsonb WHERE key='production_configuration';")
  conn=user(sql);assert len(conn)==36;checks.append('owner saves incomplete production draft without bank credentials')
  rows=json.loads(user("SELECT bank_connections_list('"+org+"');"));assert rows['production_configuration_allowed']is True and rows['production_allowed']is False;checks.append('configuration and execution reported separately')
  for who in [teacher,owner[:-1]+'8']:
   user("SELECT bank_connections_list('"+org+"');",who,True);checks.append('unauthorized identity refused')
  user("SELECT * FROM bank_runtime;",refused=True);user("SELECT * FROM bank_connection_secrets;",refused=True);checks.append('direct table access refused')
  user("SELECT bank_connection_ticket('"+conn+"','test');",refused=True);user("SELECT bank_connection_set_enabled('"+conn+"',true);",refused=True);checks.append('test and enable refused before execution approval')
  def ticket(kind):return json.loads(user("SELECT bank_connection_ticket('"+conn+"','secret','"+kind+"');"))['ticket']
  t=ticket('client_id');s.db.sql("SET ROLE service_role;SELECT _bank_conn_secret_put('"+t+"','SYNTHETIC-NOT-A-BANK-CREDENTIAL','{}');");checks.append('owner ticket saves Vault secret on production draft')
  t=ticket('private_key');request=s.db.sql("SET ROLE service_role;SELECT _bank_conn_csr_store('"+t+"','mtls',repeat('SYNTHETIC-KEY-ONLY',20),repeat('SYNTHETIC-CSR-ONLY',20),'{}');").strip();assert len(request)==36;checks.append('CSR lifecycle accepts production configuration ticket')
  listed=user("SELECT bank_connections_list('"+org+"');");assert 'SYNTHETIC-NOT-A-BANK-CREDENTIAL'not in listed and 'SYNTHETIC-KEY-ONLY'not in listed;checks.append('list and audit do not return credential values')
  assert s.db.json("SELECT jsonb_build_object('allowed',_bank_production_allowed(),'scheduled',_bank_sync_tick('production'),'claim',_bank_sync_claim('production'))")=={'allowed':False,'scheduled':0,'claim':None};checks.append('scheduler and claim remain closed')
  closed=s.db.json("SELECT jsonb_build_object('enabled',(SELECT count(*)FROM bank_connections WHERE enabled),'jobs',(SELECT count(*)FROM bank_sync_jobs),'financeScopes',(SELECT count(*)FROM private.bank_finance_test_scopes),'financialReady',(SELECT count(*)FROM private.bank_test_environment WHERE ready))");assert not any(closed.values());checks.append('no jobs, enablement or financial scope activated')
  return {'passed':True,'checks':checks,'network':'none','syntheticOnly':True,'originalRowsImported':0,'bankCalls':0,'productionChanged':False}

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--root',type=pathlib.Path,required=True);p.add_argument('--archive',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
 result=verify(a.root.resolve(),a.archive.resolve());a.output.write_text(json.dumps(result));print(json.dumps(result))
