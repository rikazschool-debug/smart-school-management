"""One-time reviewed VPS preparation; no provider credential, database write or app restart."""
import ast,datetime,fcntl,hashlib,json,os,pathlib,re,secrets,shutil,subprocess,sys,urllib.parse
os.umask(0o077)
b=pathlib.Path('/var/lib/rikaz/payment-production-review-20261206')
mode=sys.argv[1]if len(sys.argv)>1 else'plan'
assert mode in {'plan','apply'}
envpath=pathlib.Path('/etc/rikaz/app/server.env');mainpath=pathlib.Path('/etc/nginx/sites-available/rikaz-domains.conf')
snippet=pathlib.Path('/etc/nginx/snippets/rikaz-payment-gateway.conf');zone=pathlib.Path('/etc/nginx/conf.d/rikaz-payment-limit.conf')
content='''# Rikaz payment callbacks only; credentials are never present in this configuration.
location = /api/public/payments/webhook {
    if ($request_method != POST) { return 405; }
    client_max_body_size 128k;
    limit_req zone=rikaz_payment_gateways burst=30 nodelay;
    limit_req_status 429;
    include snippets/rikaz-proxy.conf;
    proxy_pass http://127.0.0.1:3100;
}
'''
zonecontent='limit_req_zone $binary_remote_addr zone=rikaz_payment_gateways:10m rate=5r/s;\n'
receipt=b/'runtime-preparation.json'
if receipt.exists()and json.loads(receipt.read_text()).get('applied'):
 print(json.dumps({'applied':True,'alreadyPrepared':True,'secretsPrinted':False}));raise SystemExit(0)
for p in [envpath,mainpath]:assert p.is_file()and not p.is_symlink()
app=json.loads(subprocess.check_output(['docker','inspect','rikaz-app-web-1']))[0]
assert app['Config']['Image']=='rikaz-app:release-f4dc97b1775a54f85d6ec21bd841d42fd1d17efe'and app['State']['Health']['Status']=='healthy'
runtime=dict(x.split('=',1)for x in app['Config']['Env']if'='in x);origin=runtime['SUPABASE_URL']
assert runtime.get('RIKAZ_PUBLIC_ORIGIN')=='https://app.kalmalki.com','trusted_public_origin_requires_review'
parsed=urllib.parse.urlsplit(origin)
assert parsed.scheme in {'http','https'}and parsed.hostname and not parsed.hostname.endswith('.supabase.co')and not parsed.username and not parsed.password and not parsed.query and not parsed.fragment and re.fullmatch('[A-Za-z0-9:/._-]+',origin),'unexpected_database_origin'
original=envpath.read_text();main=mainpath.read_text();marker='    include snippets/rikaz-integrations-public.conf;'
assert main.count(marker)==1 and 'rikaz-payment-gateway.conf'not in main,'routing_anchor_changed'
for path,value in [(snippet,content),(zone,zonecontent)]:assert not path.exists()or path.read_text()==value,'existing_payment_config_differs'
saved={}
for line in original.splitlines():
 m=re.match(r'^([A-Z0-9_]+)=(.*)$',line)
 if m:saved[m[1]]=m[2].strip().strip('"').strip("'")
assert not saved.get('RIKAZ_PAYMENT_RUNTIME')or saved['RIKAZ_PAYMENT_RUNTIME']=='production'
assert not saved.get('RIKAZ_PAYMENT_DATABASE_ORIGIN')or saved['RIKAZ_PAYMENT_DATABASE_ORIGIN']==origin
assert saved.get('SUPABASE_URL')==origin,'pending_database_url_change_requires_review'
if saved.get('PAYMENT_GATEWAY_CRED_KEY'):assert len(saved['PAYMENT_GATEWAY_CRED_KEY'].encode())>=32,'existing_encryption_key_requires_review'
plan={'environmentAdditions':[k for k in ['PAYMENT_GATEWAY_CRED_KEY','RIKAZ_PAYMENT_RUNTIME','RIKAZ_PAYMENT_DATABASE_ORIGIN']if not saved.get(k)],'existingSecretsReplaced':False,'databaseOriginUnchanged':True,'onlyPublicRoute':'/api/public/payments/webhook','postOnly':True,'bodyLimitKB':128,'ratePerSecond':5,'providerCredentialsAdded':False,'databaseChanged':False,'appRestarted':False}
(b/'runtime-plan.json').write_text(json.dumps(plan))
if mode=='plan':print(json.dumps(plan));raise SystemExit(0)
deployment_lock=pathlib.Path('/var/lib/rikaz-releases/deployment.lock').open('a')
fcntl.flock(deployment_lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
proof=json.loads(pathlib.Path((b/'rehearsal-result-path.txt').read_text()).read_text());assert proof['passed']and proof['backupRestoreVerified']and proof['originalTablesChanged']==[]
selected=json.loads((b/'selected-release.json').read_text())
entry=pathlib.Path('/usr/local/sbin/rikaz-release-entry').read_text();sys.path[:0]=ast.literal_eval(next(x for x in entry.splitlines()if x.startswith('sys.path[:0]=')).split('=',1)[1])
from server import https_json
check=https_json('https://api.github.com/repos/rikazschool-debug/smart-school-management/actions/runs/'+str(selected['checks_run_id']))
assert check['head_sha']==selected['commit']and check['head_branch']=='main'and check['conclusion']=='success','successful_selected_main_required'
assert subprocess.run(['nginx','-t'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0,'existing_nginx_invalid'
backup=pathlib.Path('/var/backups/rikaz-payment-production-20261206/runtime-preparation');backup.mkdir(parents=True,exist_ok=False,mode=0o700)
shutil.copy2(envpath,backup/'server.env.before');shutil.copy2(mainpath,backup/'nginx.before')
existed={str(p):p.exists()for p in [snippet,zone]}
for p in [snippet,zone]:
 if p.exists():shutil.copy2(p,backup/p.name)
values={'PAYMENT_GATEWAY_CRED_KEY':saved.get('PAYMENT_GATEWAY_CRED_KEY')or secrets.token_urlsafe(32),'RIKAZ_PAYMENT_RUNTIME':'production','RIKAZ_PAYMENT_DATABASE_ORIGIN':origin}
newenv=original.rstrip('\n')+'\n'+''.join(k+'='+v+'\n'for k,v in values.items()if not saved.get(k))
newmain=main.replace(marker,marker+'\n    include snippets/rikaz-payment-gateway.conf;')
try:
 envpath.write_text(newenv);mainpath.write_text(newmain);snippet.write_text(content);zone.write_text(zonecontent)
 for p in [envpath,snippet,zone]:p.chmod(0o600)
 test=subprocess.run(['nginx','-t'],stdout=subprocess.PIPE,stderr=subprocess.STDOUT);(backup/'nginx-validation.log').write_bytes(test.stdout)
 assert test.returncode==0,'new_nginx_invalid'
 assert subprocess.run(['systemctl','reload','nginx'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0,'nginx_reload_failed'
except Exception:
 shutil.copy2(backup/'server.env.before',envpath);shutil.copy2(backup/'nginx.before',mainpath)
 for p in [snippet,zone]:
  if existed[str(p)]:shutil.copy2(backup/p.name,p)
  elif p.exists():p.unlink()
 subprocess.run(['nginx','-t'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True);subprocess.run(['systemctl','reload','nginx'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
 raise
shutil.copy2(envpath,backup/'server.env.after')
after={}
for line in envpath.read_text().splitlines():
 m=re.match(r'^([A-Z0-9_]+)=(.*)$',line)
 if m:after[m[1]]=m[2].strip().strip('"').strip("'")
preserved=all(after.get(k)==v for k,v in saved.items()if k not in plan['environmentAdditions'])
assert preserved,'existing_environment_value_changed'
result={**plan,'applied':True,'appliedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'backup':str(backup),'secretsPrinted':False,'configurationHashes':{str(p):hashlib.sha256(p.read_bytes()).hexdigest()for p in [envpath,mainpath,snippet,zone]},'oldEnvironmentValuesPreserved':preserved,'appContainerUnchanged':json.loads(subprocess.check_output(['docker','inspect','rikaz-app-web-1']))[0]['Id']==app['Id']}
receipt.write_text(json.dumps(result));print(json.dumps(result))
