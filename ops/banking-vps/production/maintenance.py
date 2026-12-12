"""Local health/expiry monitoring. No bank connection and no automatic activation."""
import datetime,json,pathlib,subprocess,sys
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
CONFIG=pathlib.Path('/etc/rikaz-bank-production');STATE=pathlib.Path('/var/lib/rikaz-bank-production')
def run(a,**kw):return subprocess.run(a,capture_output=True,check=True,timeout=120,**kw).stdout
def main():
 now=datetime.datetime.now(datetime.timezone.utc);warnings=[]
 for kind in ['egress','gateway','worker']:run(['systemctl','is-active','--quiet','rikaz-bank-production-'+kind+'.service'])
 heartbeat=json.loads(pathlib.Path('/run/rikaz-bank-production-worker/worker.json').read_text());assert(now-datetime.datetime.fromisoformat(heartbeat['at'].replace('Z','+00:00'))).total_seconds()<180
 assert heartbeat['state']=='paused'and heartbeat['scheduled']==0 and heartbeat['processed']==0
 text=(CONFIG/'runtime.env').read_text();assert 'BANK_ENABLED=0\n'in text and 'RIKAZ_BANK_PRODUCTION_TRANSPORT_APPROVED=0\n'in text and(STATE/'control/STOP').is_file()
 assert run(['curl','--silent','--output','/dev/null','--write-out','%{http_code}','--unix-socket','/run/rikaz-bank-production/gateway.sock','http://localhost/healthz']).decode()=='503'
 # Independent ACME lineage only, never renew or modify the test/app lineages here.
 run(['certbot','renew','--quiet','--config-dir',str(CONFIG/'letsencrypt'),'--work-dir',str(STATE/'letsencrypt-work'),'--logs-dir',str(STATE/'letsencrypt-logs')]);run(['nginx','-t']);run(['systemctl','reload','nginx'])
 for name,path in [('https',CONFIG/'letsencrypt/live/banking-production/cert.pem'),('postgres',pathlib.Path('/var/lib/docker/volumes/rikaz-supabase_db-config/_data/rikaz-bank-production/server.crt'))]:
  cert=x509.load_pem_x509_certificate(path.read_bytes());days=(cert.not_valid_after.replace(tzinfo=datetime.timezone.utc)-now).days
  if days<30:warnings.append({'certificate':name,'days':days})
 result={'at':now.isoformat(),'services':'paused','executionApproved':False,'expiryWarnings':warnings,'bankRequests':0};(STATE/'admin/health.json').write_text(json.dumps(result));print(json.dumps(result))
 if warnings:raise RuntimeError('production_certificate_renewal_review_required')
if __name__=='__main__':main()
