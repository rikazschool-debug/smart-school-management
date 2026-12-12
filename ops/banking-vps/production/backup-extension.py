"""Append production-only bank recovery to the existing encrypted in-memory ZIP.

Credential plaintext is present only inside this memory buffer, which the parent
encrypts with its separately sealed/offhost archive key. Never write a plain ZIP.
On a replacement host, re-encrypt these values with systemd-creds for that host.
"""
import base64,hashlib,io,json,pathlib,tarfile
def append_recovery(z,cmd):
 root=pathlib.Path('/etc/rikaz-bank-production');assert root.is_dir()
 credentials=[]
 for name in ['bank-database','bank-database-ca','bank-internal-ca']:
  value=cmd(['systemd-creds','decrypt','--name='+name,str(root/'secrets'/(name+'.cred')),'-'],timeout=15)
  credentials.append({'name':name,'base64':base64.b64encode(value).decode(),'sha256':hashlib.sha256(value).hexdigest()})
 z.writestr('bank-production-credentials.json',json.dumps(credentials))
 paths=[root,pathlib.Path('/opt/rikaz-bank-production/admin'),pathlib.Path('/var/lib/rikaz-bank-production/admin'),pathlib.Path('/var/lib/rikaz-bank-production/control'),pathlib.Path('/var/lib/docker/volumes/rikaz-supabase_db-config/_data/rikaz-bank-production'),pathlib.Path('/opt/rikaz-supabase/volumes/db/data/postgresql.auto.conf'),pathlib.Path('/etc/hosts')]
 paths+=list(pathlib.Path('/etc/systemd/system').glob('rikaz-bank-production-*'))
 buf=io.BytesIO()
 with tarfile.open(fileobj=buf,mode='w:gz',dereference=True)as tar:
  for p in paths:
   if p.exists():tar.add(p,arcname=str(p).lstrip('/'),recursive=True)
 z.writestr('bank-production-configuration.tar.gz',buf.getvalue())
 z.writestr('bank-production-recovery.json',json.dumps({'version':1,'credentials':len(credentials),'plaintextSavedOnDisk':False,'hostResealRequired':True,'restoreLoginFromDatabaseUri':True,'transportMustRemainClosed':True}))
