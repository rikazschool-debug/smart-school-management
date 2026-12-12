#!/usr/bin/python3
"""Explicit root-only production identity/TLS preparation; no bank network request.

The app migration never invokes this operator. Check the reviewed CI, recent full
recovery proof and target before --apply. Role creation and TLS reload are recorded
separately from application migrations. Existing clients are not forced to reconnect.
"""
import argparse,datetime,hashlib,ipaddress,json,os,pathlib,pwd,secrets,socket,ssl,struct,subprocess,urllib.parse
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID,ExtendedKeyUsageOID

CONFIG=pathlib.Path('/etc/rikaz-bank-production')
STATE=pathlib.Path('/var/lib/rikaz-bank-production')
HOST='bank-db.kalmalki.internal'
LOGIN='rikaz_bank_prod_login'

def run(args,data=None):
 p=subprocess.run(args,input=data,capture_output=True,timeout=45)
 if p.returncode:raise RuntimeError('production_preparation_command_refused:'+args[0])
 return p.stdout

def sql(query):
 # No SQL or exception text containing a password is printed or put in argv.
 return run(['docker','exec','-i','supabase-db','psql','-XAtq','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],query.encode()).decode().strip()

def metadata():
 q="SELECT jsonb_build_object('database',current_database(),'version',current_setting('server_version_num'),'delivery_namespace_hash',(SELECT md5(instance)FROM public.rk_delivery_config WHERE singleton),'cron',current_setting('cron.launch_active_jobs'))"
 identity=json.loads(sql(q));expected=json.loads(pathlib.Path('/etc/rikaz/release/config.json').read_text())
 assert identity==expected['database_identity']and expected['public_origin']=='https://app.kalmalki.com'
 d=json.loads(run(['docker','inspect','supabase-db']))[0]
 assert not d['HostConfig'].get('PortBindings')and d['State']['Health']['Status']=='healthy'
 mounts=[x for x in d['Mounts']if x['Destination']=='/etc/postgresql-custom'];assert len(mounts)==1
 root=pathlib.Path(mounts[0]['Source']);assert root.resolve()==root and not root.is_symlink()
 networks=d['NetworkSettings']['Networks'];address=networks['rikaz-supabase_default']['IPAddress'];assert ipaddress.ip_address(address).is_private
 return identity,d,root,address

def sealed(name,value):
 p=CONFIG/'secrets'/(name+'.cred')
 assert not p.exists()and not p.is_symlink()
 run(['systemd-creds','encrypt','--with-key=host','--name='+name,'-',str(p)],value)
 p.chmod(0o600)
 assert run(['systemd-creds','decrypt','--name='+name,str(p),'-'])==value

def pem_key(k):return k.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption())

def verify_tls(address,ca_pem):
 def connect(host,trust):
  context=ssl.create_default_context(cadata=trust.decode() if trust else None);context.minimum_version=ssl.TLSVersion.TLSv1_2
  with socket.create_connection((address,5432),timeout=5)as raw:
   raw.sendall(struct.pack('!II',8,80877103));assert raw.recv(1)==b'S'
   with context.wrap_socket(raw,server_hostname=host)as secure:return secure.version()
 version=connect(HOST,ca_pem)
 for host,trust in [('wrong-bank-db.invalid',ca_pem),(HOST,None)]:
  try:connect(host,trust)
  except ssl.SSLCertVerificationError:pass
  else:raise RuntimeError('database_tls_negative_check_failed')
 return version

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--apply',action='store_true');ap.add_argument('--review-proof',type=pathlib.Path);a=ap.parse_args()
 assert os.geteuid()==0
 os.umask(0o077);identity,container,tlsroot,address=metadata()
 before=json.loads(sql("SELECT jsonb_build_object('ssl',current_setting('ssl'),'cert',current_setting('ssl_cert_file'),'key',current_setting('ssl_key_file'),'postmaster',pg_postmaster_start_time())"))
 settings=json.loads(sql("SELECT jsonb_agg(jsonb_build_object('context',context,'source',source,'pending',pending_restart))FROM pg_settings WHERE name IN('ssl','ssl_cert_file','ssl_key_file')"))
 assert all(x['context']=='sighup'and x['source']!='command line'and not x['pending']for x in settings)
 print(json.dumps({'mode':'apply'if a.apply else'plan','target':'rikaz-vps-production','databasePortPublic':False,'nativeTlsWasEnabled':before['ssl']=='on','databaseAddressPrivate':True,'newWorkerBankFunctions':8,'realBankRequests':0}),flush=True)
 if not a.apply:return
 assert a.review_proof and a.review_proof.is_file()and not a.review_proof.is_symlink()
 review=json.loads(a.review_proof.read_text());assert review['ciConclusion']=='success'and review['reviewedSourceSha256']==hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()
 b=json.loads(pathlib.Path('/srv/rakaz/backups/supabase/latest-encrypted-v1.json').read_text())
 assert b['archiveSha256']==review['fullBackupSha256']and review['fullRestorePassed']and review['offHostAuthenticated']
 assert (datetime.datetime.now(datetime.timezone.utc)-datetime.datetime.fromisoformat(b['createdAt'])).total_seconds()<7200
 assert not CONFIG.exists(),'existing_production_preparation_requires_review'
 for p in [CONFIG,CONFIG/'secrets',STATE,STATE/'control',STATE/'admin']:p.mkdir(mode=0o700,parents=True,exist_ok=True)
 (STATE/'control/STOP').write_text('Real bank transport not approved\n');(CONFIG/'STOP').write_text('Real bank transport not approved\n')
 # Unique CA and leaf for the PostgreSQL service, unrelated to bank or test credentials.
 assert before['ssl']=='off','existing_database_tls_requires_separate_review'
 tls=tlsroot/'rikaz-bank-production';assert not tls.exists();tls.mkdir(mode=0o700)
 ca_key=rsa.generate_private_key(public_exponent=65537,key_size=3072);server_key=rsa.generate_private_key(public_exponent=65537,key_size=3072)
 now=datetime.datetime.now(datetime.timezone.utc);subject=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'Rikaz production database CA')])
 ca=x509.CertificateBuilder().subject_name(subject).issuer_name(subject).public_key(ca_key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-datetime.timedelta(minutes=5)).not_valid_after(now+datetime.timedelta(days=3650)).add_extension(x509.BasicConstraints(ca=True,path_length=0),critical=True).add_extension(x509.KeyUsage(False,False,False,False,False,True,True,False,False),critical=True).add_extension(x509.SubjectKeyIdentifier.from_public_key(ca_key.public_key()),critical=False).add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()),critical=False).sign(ca_key,hashes.SHA256())
 leaf=x509.CertificateBuilder().subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,HOST)])).issuer_name(subject).public_key(server_key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-datetime.timedelta(minutes=5)).not_valid_after(now+datetime.timedelta(days=397)).add_extension(x509.BasicConstraints(ca=False,path_length=None),critical=True).add_extension(x509.KeyUsage(True,False,True,False,False,False,False,False,False),critical=True).add_extension(x509.SubjectKeyIdentifier.from_public_key(server_key.public_key()),critical=False).add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()),critical=False).add_extension(x509.SubjectAlternativeName([x509.DNSName(HOST)]),critical=False).add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]),critical=False).sign(ca_key,hashes.SHA256())
 ca_pem=ca.public_bytes(serialization.Encoding.PEM);sealed('bank-internal-ca',pem_key(ca_key));sealed('bank-database-ca',ca_pem)
 (CONFIG/'database-ca.pem').write_bytes(ca_pem)
 uid=int(run(['docker','exec','supabase-db','id','-u','postgres']));gid=int(run(['docker','exec','supabase-db','id','-g','postgres']))
 os.chown(tls,uid,gid)
 for name,data in [('server.crt',leaf.public_bytes(serialization.Encoding.PEM)),('server.key',pem_key(server_key))]:
  p=tls/name;p.write_bytes(data);os.chown(p,uid,gid);p.chmod(0o600)
 hosts=pathlib.Path('/etc/hosts');old_hosts=hosts.read_text();assert not any(HOST in l.split('#',1)[0].split()[1:]for l in old_hosts.splitlines())
 hosts.write_text(old_hosts.rstrip()+'\n'+address+' '+HOST+' # rikaz-bank-production\n')
 role_sql=pathlib.Path(__file__).with_name('worker-identity.sql').read_text();sql(role_sql)
 exists=sql("SELECT count(*)FROM pg_roles WHERE rolname='"+LOGIN+"'");assert exists=='0','existing_production_login_requires_review'
 password=secrets.token_hex(32)
 sql("SET log_statement='none';SET log_min_error_statement='panic';CREATE ROLE "+LOGIN+" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 4 PASSWORD '"+password+"';GRANT rikaz_bank_worker TO "+LOGIN+" WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;")
 uri='postgresql://'+LOGIN+':'+urllib.parse.quote(password,safe='')+'@'+HOST+':5432/postgres';sealed('bank-database',uri.encode());password=None;uri=None
 # These settings are SIGHUP parameters. No existing role password, HBA, listener or port is changed.
 paths={'ssl_cert_file':'/etc/postgresql-custom/rikaz-bank-production/server.crt','ssl_key_file':'/etc/postgresql-custom/rikaz-bank-production/server.key','ssl':'on'}
 try:
  for k,v in paths.items():sql("ALTER SYSTEM SET "+k+"='"+v+"';")
  sql('SELECT pg_reload_conf();')
  import time
  for _ in range(20):
   after=json.loads(sql("SELECT jsonb_build_object('ssl',current_setting('ssl'),'postmaster',pg_postmaster_start_time())"))
   if after['ssl']=='on':break
   time.sleep(.2)
  assert after['ssl']=='on'and before['postmaster']==after['postmaster']
  assert json.loads(run(['docker','inspect','supabase-db']))[0]['Id']==container['Id']
  negotiated=verify_tls(address,ca_pem)
 except Exception:
  for k in paths:
   value=before[{'ssl_cert_file':'cert','ssl_key_file':'key','ssl':'ssl'}[k]]
   sql("ALTER SYSTEM SET "+k+"='"+value.replace("'","''")+"';")
  sql('SELECT pg_reload_conf();');sql('ALTER ROLE '+LOGIN+' NOLOGIN;')
  raise
 result={'prepared':True,'databaseIdentityPreserved':True,'databaseContainerNotRestarted':True,'postmasterNotRestarted':True,'nativeTlsEnabled':True,'negotiatedTls':negotiated,'wrongHostnameAndCaRefused':True,'databaseServerCertificateSha256':leaf.fingerprint(hashes.SHA256()).hex(),'privateRoleLoginCreated':True,'workerBankFunctionGrants':8,'bankGatewayStarted':False,'productionConfigurationEnabled':False,'productionTransportEnabled':False,'realBankRequests':0,'beforeTls':before,'sourceSha256':hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()}
 (STATE/'admin/preparation-receipt.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))

if __name__=='__main__':main()
