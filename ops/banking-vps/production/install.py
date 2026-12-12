"""Install reviewed artifacts as a separate paused service. Root, explicit --apply only."""
import argparse,hashlib,json,os,pathlib,pwd,shutil,socket,subprocess,time
BASE=pathlib.Path('/opt/rikaz-bank-production');CONFIG=pathlib.Path('/etc/rikaz-bank-production');STATE=pathlib.Path('/var/lib/rikaz-bank-production')
def run(args,**kw):
 p=subprocess.run(args,capture_output=True,timeout=120,**kw)
 if p.returncode:raise RuntimeError('production_install_refused:'+args[0])
 return p.stdout
def code_directory(path):
 assert not path.is_symlink(),'code_directory_symlink_refused'
 path.mkdir(mode=0o755,parents=True,exist_ok=True)
 # umask 077 protects credentials, but must not hide root-owned executable code.
 path.chmod(0o755)
def main():
 p=argparse.ArgumentParser();p.add_argument('--package',type=pathlib.Path,required=True);p.add_argument('--proof',type=pathlib.Path,required=True);p.add_argument('--apply',action='store_true');a=p.parse_args();assert os.geteuid()==0
 os.umask(0o077);package=a.package.resolve();proof=json.loads(a.proof.read_text());meta=json.loads((package/'package.json').read_text())
 assert proof['ciConclusion']=='success'and proof['sourceCommit']==meta['source_commit']and len(meta['source_commit'])==40
 assert meta['bank_activation']is False and meta['bun']=='1.3.11'
 for line in(package/'COMPATIBLE-P89-LIMITED-IDENTITY').read_text().splitlines():
  digest,name=line.split();assert name in ['ops/banking-vps/gateway.mjs','ops/banking-vps/worker.mjs','ops/banking-vps/database.mjs'];assert hashlib.sha256((package/name).read_bytes()).hexdigest()==digest
 assert set(socket.gethostbyname_ex('banking.kalmalki.com')[2])=={'2.25.3.1'}
 assert json.loads((STATE/'admin/preparation-receipt.json').read_text())['wrongHostnameAndCaRefused']
 source=package/'ops/banking-vps/production';assert source.is_dir()
 print(json.dumps({'mode':'apply'if a.apply else'plan','sourceCommit':meta['source_commit'],'dedicatedServices':True,'bankExecution':False}),flush=True)
 if not a.apply:return
 assert not BASE.exists(),'existing_install_requires_separate_review'
 try:pwd.getpwnam('rikaz-bank-production');raise RuntimeError('existing_uid_requires_review')
 except KeyError:run(['useradd','--system','--no-create-home','--home-dir','/nonexistent','--shell','/usr/sbin/nologin','rikaz-bank-production'])
 for path in [BASE,BASE/'releases',BASE/'bin',BASE/'admin']:code_directory(path)
 release=BASE/'releases'/meta['source_commit'];shutil.copytree(package,release)
 for directory,dirs,files in os.walk(release):
  pathlib.Path(directory).chmod(0o755)
  for file in files:(pathlib.Path(directory)/file).chmod(0o644)
 # Use the already reviewed Bun, verify its version and retain an independent copy.
 binary=pathlib.Path('/srv/rikaz-bank-test/bin/bun');assert run([str(binary),'--version']).decode().strip()=='1.3.11'
 shutil.copy2(binary,BASE/'bin/bun');(BASE/'bin/bun').chmod(0o755);(BASE/'current').symlink_to(release,target_is_directory=True)
 for file in source.iterdir():
  if file.is_file():shutil.copy2(file,BASE/'admin'/file.name);(BASE/'admin'/file.name).chmod(0o644)
 shutil.copy2(source/'runtime.env.example',CONFIG/'runtime.env');(CONFIG/'runtime.env').chmod(0o600)
 STATE.chmod(0o711);(STATE/'control').chmod(0o755);(STATE/'control/STOP').chmod(0o644)
 for kind in ['egress','gateway','worker','maintenance']:
  shutil.copy2(source/(kind+'.service'),pathlib.Path('/etc/systemd/system')/('rikaz-bank-production-'+kind+'.service'))
 shutil.copy2(source/'maintenance.timer','/etc/systemd/system/rikaz-bank-production-maintenance.timer')
 run(['systemd-analyze','verify',*[str(pathlib.Path('/etc/systemd/system')/('rikaz-bank-production-'+k+'.service'))for k in ['egress','gateway','worker','maintenance']]])
 run(['systemctl','daemon-reload'])
 try:
  run(['systemctl','enable','--now','rikaz-bank-production-egress.service','rikaz-bank-production-gateway.service','rikaz-bank-production-worker.service'])
  # Confirm actual readiness, rather than Type=simple's optimistic start result.
  for attempt in range(30):
   try:
    status=run(['curl','--silent','--output','/dev/null','--write-out','%{http_code}','--unix-socket','/run/rikaz-bank-production/gateway.sock','http://localhost/healthz']).decode()
    if status=='503':break
   except RuntimeError:pass
   time.sleep(.5)
  else:raise RuntimeError('paused_gateway_socket_not_ready')
 except Exception:
  run(['systemctl','stop','rikaz-bank-production-gateway.service','rikaz-bank-production-worker.service']);raise
 vhost=pathlib.Path('/etc/nginx/sites-available/rikaz-bank-production');enabled=pathlib.Path('/etc/nginx/sites-enabled/rikaz-bank-production');assert not vhost.exists()and not enabled.exists()
 acme=pathlib.Path('/var/www/rikaz-bank-production-acme');code_directory(acme)
 vhost.write_text('server { listen 80; server_name banking.kalmalki.com; location /.well-known/acme-challenge/ { root /var/www/rikaz-bank-production-acme; } location / { return 503; } }\n');vhost.chmod(0o644);enabled.symlink_to(vhost)
 try:
  run(['nginx','-t']);run(['systemctl','reload','nginx'])
  run(['certbot','certonly','--webroot','-w',str(acme),'-d','banking.kalmalki.com','--cert-name','banking-production','--config-dir',str(CONFIG/'letsencrypt'),'--work-dir',str(STATE/'letsencrypt-work'),'--logs-dir',str(STATE/'letsencrypt-logs'),'--non-interactive','--agree-tos','--register-unsafely-without-email'])
  limit=pathlib.Path('/etc/nginx/conf.d/rikaz-bank-production-limit.conf');assert not limit.exists();limit.write_text('limit_req_zone $binary_remote_addr zone=rikaz_bank_production:1m rate=5r/s;\n');limit.chmod(0o644)
  vhost.write_text((source/'nginx.conf.example').read_text());run(['nginx','-t']);run(['systemctl','reload','nginx'])
 except Exception:
  enabled.unlink(missing_ok=True);run(['nginx','-t']);run(['systemctl','reload','nginx']);run(['systemctl','stop','rikaz-bank-production-gateway.service','rikaz-bank-production-worker.service']);raise
 # Reload returns before the new SNI workers necessarily accept connections.
 for attempt in range(30):
  try:
   live=run(['curl','--silent','--output','/dev/null','--write-out','%{http_code}','https://banking.kalmalki.com/livez']).decode()
   ready=run(['curl','--silent','--output','/dev/null','--write-out','%{http_code}','https://banking.kalmalki.com/healthz']).decode()
   if live=='200'and ready=='503':break
  except RuntimeError:pass
  time.sleep(.5)
 else:raise RuntimeError('production_https_readiness_refused')
 run(['systemctl','enable','--now','rikaz-bank-production-maintenance.timer'])
 receipt={'installed':True,'sourceCommit':meta['source_commit'],'publicOrigin':'https://banking.kalmalki.com','servicesPaused':True,'newUidDatabaseOnlyEgress':True,'realBankRequests':0,'configurationFlagUnchanged':True}
 (STATE/'admin/install-receipt.json').write_text(json.dumps(receipt));print(json.dumps(receipt))
if __name__=='__main__':main()
