"""Real PostgreSQL TLS reload + restricted runtime identity in a network-none namespace."""
import argparse,json,os,pathlib,secrets,subprocess,tempfile
import qa
def call(a,**kw):
 p=subprocess.run(a,capture_output=True,**kw)
 if p.returncode:raise RuntimeError('isolated_tls_operation_failed:'+str(a[:2])+':'+p.stderr.decode()[-800:])
 return p.stdout
def verify(root,archive,image):
 original=qa.run
 def local_listener(a,**kw):
  # Only this disposable namespace gains loopback TCP; no published/host network.
  a=[x.replace("listen_addresses=''","listen_addresses='127.0.0.1'").replace(' -c ssl=off','')if isinstance(x,str)else x for x in a];return original(a,**kw)
 qa.run=local_listener
 try:
  with qa.Sandbox(root)as s,tempfile.TemporaryDirectory(prefix='rikaz-prod-tls-qa-')as tmp:
   d=pathlib.Path(tmp);qa.bootstrap_roles(s,root);s.db.sql('ALTER DATABASE postgres OWNER TO postgres;')
   call(['docker','exec','-i',s.name,'pg_restore','-h','/tmp','-U','qa_root','-d','postgres','--exit-on-error'],input=archive.read_bytes(),timeout=180)
   def openssl(*args):return call(['openssl',*args],cwd=d)
   openssl('req','-x509','-newkey','rsa:3072','-nodes','-subj','/CN=INDEPENDENT QA CA','-days','2','-keyout','ca.key','-out','ca.pem')
   openssl('req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN=WRONG QA CA','-days','2','-keyout','wrong.key','-out','wrong.pem')
   openssl('req','-newkey','rsa:3072','-nodes','-subj','/CN=bank-db.kalmalki.internal','-keyout','server.key','-out','server.csr')
   (d/'server.ext').write_text('subjectAltName=DNS:bank-db.kalmalki.internal\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n')
   openssl('x509','-req','-in','server.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-days','1','-extfile','server.ext','-out','server.crt')
   for name in ['server.key','server.crt']:
    call(['docker','exec','-i',s.name,'sh','-c','cat > /etc/postgresql-custom/'+name],input=(d/name).read_bytes());call(['docker','exec',s.name,'chmod','600','/etc/postgresql-custom/'+name])
   hba=s.db.json("SELECT jsonb_build_object('text',pg_read_file(current_setting('hba_file'))) ")['text']
   call(['docker','exec','-i',s.name,'sh','-c','cat > /qa/data/pg_hba.conf'],input=('hostssl postgres rikaz_bank_prod_login 127.0.0.1/32 scram-sha-256\n'+hba).encode())
   before=s.db.json("SELECT jsonb_build_object('postmaster',pg_postmaster_start_time())")
   s.db.sql("ALTER SYSTEM SET ssl_cert_file='/etc/postgresql-custom/server.crt';");s.db.sql("ALTER SYSTEM SET ssl_key_file='/etc/postgresql-custom/server.key';");s.db.sql("ALTER SYSTEM SET ssl='on';");s.db.sql('SELECT pg_reload_conf();')
   import time
   time.sleep(.5);assert s.db.json("SELECT jsonb_build_object('postmaster',pg_postmaster_start_time())")==before
   assert s.db.json("SELECT jsonb_build_object('ssl',current_setting('ssl'))")=={'ssl':'on'}
   s.db.sql((root/'ops/banking-vps/production/worker-identity.sql').read_text())
   password=secrets.token_hex(24);s.db.sql("SET log_statement='none';SET log_min_error_statement='panic';CREATE ROLE rikaz_bank_prod_login LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '"+password+"';GRANT rikaz_bank_worker TO rikaz_bank_prod_login WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;")
   script=r'''
const fs=require('node:fs');fs.appendFileSync('/etc/hosts','\n127.0.0.1 bank-db.kalmalki.internal\n');
(async()=>{
 const {databaseRpc}=await import('/app/ops/banking-vps/database.mjs');const postgres=(await import('/app/node_modules/postgres/src/index.js')).default;
 const data=JSON.parse(fs.readFileSync('/qa/credential.json','utf8')),ca=fs.readFileSync('/qa/ca.pem','utf8');
 const rpc=databaseRpc(data.uri,ca,'production');if(await rpc('_bank_sync_tick',{_environment:'production'})!==0)throw Error('production_scheduler_open');
 if(await rpc('_bank_sync_claim',{_environment:'production',_job:null})!==null)throw Error('production_claim_open');
 let denied=0;try{await rpc('bank_finance_approve',{})}catch{denied++}
 try{await databaseRpc(data.uri,fs.readFileSync('/qa/wrong.pem','utf8'),'production')('_bank_sync_tick',{_environment:'production'})}catch{denied++}
 const sql=postgres(data.uri,{ssl:{rejectUnauthorized:true,ca,servername:'wrong.invalid'},max:1,connect_timeout:3,idle_timeout:1});try{await sql`select 1`}catch{denied++}finally{await sql.end({timeout:1})}
 const limited=postgres(data.uri,{ssl:{rejectUnauthorized:true,ca,servername:'bank-db.kalmalki.internal'},max:1,idle_timeout:1});try{await limited`select * from auth.users`}catch{denied++}finally{await limited.end({timeout:1})}
 if(denied!==4)throw Error('identity_or_tls_negative_check_failed');console.log(JSON.stringify({passed:true,limitedRpcTls:true,wrongCaRefused:true,wrongHostnameRefused:true,financialRpcRefused:true,userTableRefused:true,productionJobsClaimed:0}));process.exit(0);
})().catch(()=>{console.error('isolated_production_tls_refused');process.exit(1)});
'''
   (d/'credential.json').write_text(json.dumps({'uri':'postgresql://rikaz_bank_prod_login:'+password+'@bank-db.kalmalki.internal:5432/postgres'}));(d/'credential.json').chmod(0o600)
   result=json.loads(call(['docker','run','--rm','--network','container:'+s.name,'--memory','512m','--cpus','1','--mount','type=bind,src='+str(d)+',dst=/qa,readonly','--mount','type=bind,src='+str(root/'ops')+',dst=/app/ops,readonly','--entrypoint','node',image,'-e',script],timeout=40))
   result.update({'network':'none','publicPorts':False,'postmasterNotRestarted':True,'realBankCalls':0,'syntheticOnly':True});return result
 finally:qa.run=original
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--root',type=pathlib.Path,required=True);p.add_argument('--archive',type=pathlib.Path,required=True);p.add_argument('--verify-image',required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();result=verify(a.root.resolve(),a.archive.resolve(),a.verify_image);a.output.write_text(json.dumps(result));print(json.dumps(result))
