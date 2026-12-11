#!/usr/bin/python3
"""Encrypted extension of the existing daily Supabase backup; root-only, GET/read-only SQL."""
import datetime,fcntl,hashlib,io,json,os,pathlib,re,subprocess,tarfile,time,urllib.parse,urllib.request,zipfile
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
os.umask(0o077)
ROOT=pathlib.Path('/srv/rakaz/backups/supabase');AAD=b'rikaz-production-full-recovery-v1'
def cmd(a,**kw):
 p=subprocess.run(a,capture_output=True,**kw)
 if p.returncode:raise RuntimeError('backup_subprocess_failed')
 return p.stdout
def main():
 if os.geteuid()!=0:raise RuntimeError('root_required')
 started=time.monotonic();now=datetime.datetime.now(datetime.timezone.utc)
 lock=open('/run/lock/rikaz-supabase-backup.lock','a')
 try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:raise RuntimeError('backup_already_running')from None
 def get(path):
  js="let s='';process.stdin.on('data',b=>s+=b);process.stdin.on('end',async()=>{try{const p=JSON.parse(s);const r=await fetch('http://127.0.0.1:5000/'+p,{headers:{Authorization:'Bearer '+process.env.SERVICE_KEY,apikey:process.env.SERVICE_KEY}});if(!r.ok)throw Error('storage_read_http_'+r.status);process.stdout.write(Buffer.from(await r.arrayBuffer()));}catch(e){process.stderr.write(e.message);process.exitCode=1;}});"
  return cmd(['docker','exec','-i','supabase-storage','node','-e',js],input=json.dumps(path).encode(),timeout=30)
 get('bucket')
 psql=['docker','exec','-i','supabase-db','psql','-XAtq','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1']
 query="BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;SET LOCAL statement_timeout='120s';SELECT jsonb_build_object('snapshot',pg_export_snapshot(),'storage',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'bucket',bucket_id,'name',name,'metadata',metadata)),'[]')FROM storage.objects),'vault',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'secret',decrypted_secret,'name',name,'description',description,'created_at',created_at,'updated_at',updated_at)),'[]')FROM vault.decrypted_secrets),'roles',(SELECT jsonb_agg(jsonb_build_object('name',rolname,'superuser',rolsuper,'inherit',rolinherit,'createrole',rolcreaterole,'createdb',rolcreatedb,'replication',rolreplication,'bypassrls',rolbypassrls,'login',rolcanlogin))FROM pg_roles),'roleSettings',(SELECT coalesce(jsonb_agg(jsonb_build_object('role',r.rolname,'database',coalesce(d.datname,'all'),'settings',s.setconfig)),'[]')FROM pg_db_role_setting s JOIN pg_roles r ON r.oid=s.setrole LEFT JOIN pg_database d ON d.oid=s.setdatabase),'counts',jsonb_build_object('users',(SELECT count(*)FROM auth.users),'migrations',(SELECT count(*)FROM supabase_migrations.schema_migrations),'storage',(SELECT count(*)FROM storage.objects)));\n"
 session=subprocess.Popen(psql,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
 try:
  session.stdin.write(query);session.stdin.flush();metadata=json.loads(session.stdout.readline());assert re.fullmatch('[0-9a-fA-F-]+',metadata['snapshot'])
  dump=cmd(['docker','exec','supabase-db','pg_dump','-U','postgres','-d','postgres','-Fc','--no-subscriptions','--lock-wait-timeout=5000','--snapshot='+metadata['snapshot']],timeout=240)
 finally:
  if session.poll()is None:session.stdin.write('ROLLBACK;\n\\q\n');session.stdin.flush();session.stdin.close();session.wait(timeout=15)
 payload=io.BytesIO();objects=[];total=0
 with zipfile.ZipFile(payload,'w',zipfile.ZIP_DEFLATED,compresslevel=3)as z:
  z.writestr('database.dump',dump);z.writestr('vault.json',json.dumps(metadata['vault']));z.writestr('role-metadata.json',json.dumps({'roles':metadata['roles'],'settings':metadata['roleSettings']}))
  z.writestr('roles-no-passwords.sql',cmd(['docker','exec','supabase-db','pg_dumpall','-U','postgres','--globals-only','--no-role-passwords']))
  for i,obj in enumerate(metadata['storage']):
   data=get('object/'+urllib.parse.quote(obj['bucket'],safe='')+'/'+urllib.parse.quote(obj['name'],safe=''))
   m=obj['metadata']or{};etag=str(m.get('eTag','')).strip('"')
   if m.get('size')is not None and int(m['size'])!=len(data):raise RuntimeError('storage_snapshot_size_changed')
   if re.fullmatch('[a-fA-F0-9]{32}',etag)and hashlib.md5(data).hexdigest()!=etag.lower():raise RuntimeError('storage_snapshot_etag_changed')
   entry='objects/'+str(i).zfill(6);z.writestr(entry,data);total+=len(data);objects.append({**obj,'entry':entry,'sha256':hashlib.sha256(data).hexdigest(),'md5':hashlib.md5(data).hexdigest(),'bytes':len(data)})
  z.writestr('storage-manifest.json',json.dumps(objects))
  snapshot={'at':now.isoformat(),'project':'rikaz-vps-production','snapshot':metadata['snapshot'],'databaseSha256':hashlib.sha256(dump).hexdigest(),'counts':metadata['counts']};z.writestr('snapshot.json',json.dumps(snapshot))
  # Preserve the existing daily configuration scope and add the application's recovery configuration.
  buf=io.BytesIO()
  with tarfile.open(fileobj=buf,mode='w:gz',dereference=True)as tar:
   paths=[pathlib.Path('/opt/rikaz-supabase')/x for x in ['.env','.supabase-version','docker-compose.yml','docker-compose.local.yml','docker-compose.images.json','volumes/functions','volumes/api','volumes/pooler']]
   paths+=list(pathlib.Path('/opt/rikaz-supabase/volumes/db').glob('*.sql'))
   paths += [pathlib.Path(x)for x in ['/etc/rikaz/app','/etc/rikaz/release','/etc/nginx','/etc/letsencrypt','/usr/local/sbin/rikaz-release-entry','/usr/local/sbin/rikaz-supabase-backup']]
   for p in paths:
    if p.exists():tar.add(p,arcname=str(p).lstrip('/'),recursive=True)
  z.writestr('configuration.tar.gz',buf.getvalue())
 archivekey=os.urandom(32);nonce=os.urandom(12);encrypted=nonce+AESGCM(archivekey).encrypt(nonce,payload.getvalue(),AAD)
 out=ROOT/('snapshot-'+now.strftime('%Y%m%dT%H%M%SZ')+'-encrypted-v1');out.mkdir(mode=0o700,parents=True,exist_ok=False)
 (out/'full-recovery.zip.aesgcm').write_bytes(encrypted)
 cmd(['systemd-creds','encrypt','--name=production-backup-key','-',str(out/'archive-key.cred')],input=archivekey,timeout=15)
 proof={'kind':'rikaz-production-full-v1','createdAt':now.isoformat(),'archiveRoot':str(out),'archiveSha256':hashlib.sha256(encrypted).hexdigest(),'databaseBytes':len(dump),'storageObjects':len(objects),'storageBytes':total,'vaultSecrets':len(metadata['vault']),'counts':metadata['counts'],'consistentDatabaseSnapshot':True,'storageFilesHashed':True,'encrypted':True,'keySealed':True,'backupSeconds':round(time.monotonic()-started,2),'restoreVerified':False}
 (out/'proof.json').write_text(json.dumps(proof));(out/'COMPLETE').write_text(now.isoformat());(ROOT/'latest-encrypted-v1.json.tmp').write_text(json.dumps(proof));os.replace(ROOT/'latest-encrypted-v1.json.tmp',ROOT/'latest-encrypted-v1.json')
 print(json.dumps(proof))
if __name__=='__main__':main()
