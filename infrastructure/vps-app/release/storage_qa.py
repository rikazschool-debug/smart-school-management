import base64,hashlib,hmac,json,os,pathlib,secrets,subprocess,sys,tempfile,time,uuid
import argparse
p=argparse.ArgumentParser();p.add_argument('--root',type=pathlib.Path,required=True);p.add_argument('--archive',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--verify-image');args=p.parse_args()
src=args.root.resolve();out=args.output.resolve().parent;out.mkdir(parents=True,exist_ok=True);sys.path.insert(0,str(src/'infrastructure/vps-app/release'))
import qa
os.environ["RK_RELEASE_QA_DIAGNOSTICS"]=str(out)
volume='rk-storage-qa-'+uuid.uuid4().hex;nonce=uuid.uuid4().hex;name='rk-storage-api-'+nonce[:12];image='supabase/storage-api@sha256:8526956cb462e9f7d392e9848ec77133b2769982ed614e9753cc687e8e4339a6'
def run(args,**kw):
 p=subprocess.run(args,capture_output=True,**kw)
 if p.returncode:raise RuntimeError('storage_qa_operation_failed:'+str(args[:2]))
 return p.stdout
# On a cold CI host keep verified image transfer outside the 30s container timeout.
if subprocess.run(['docker','image','inspect',image],capture_output=True).returncode:
 run(['docker','pull',image],timeout=180)
digests=json.loads(run(['docker','image','inspect',image]))[0].get('RepoDigests')or[]
if image not in {ref.removeprefix('docker.io/')for ref in digests}:
 raise RuntimeError('storage_qa_image_digest_mismatch')
print('Storage QA image digest verified before isolated startup',flush=True)
run(['docker','volume','create','--label','rikaz.storage-qa='+nonce,volume]);run(['docker','run','--rm','--network','none','--read-only','--cap-drop','ALL','--mount','type=volume,src='+volume+',dst=/socket','--entrypoint','chmod',qa.IMAGE,'1777','/socket'])
extras=[]
original=qa.run
def shared(args,*a,**kw):
 if args[:2]==['docker','run']and any(str(x).startswith('rikaz.release-qa=')for x in args):
  n=next(n for n,x in enumerate(args)if x=='--tmpfs'and args[n+1].startswith('/tmp:'));args=args[:n]+['--mount','type=volume,src='+volume+',dst=/tmp']+args[n+2:]
 return original(args,*a,**kw)
qa.run=shared
try:
 with qa.Sandbox(src)as s,tempfile.TemporaryDirectory(prefix='rk-storage-review-')as temporary:
  qa.bootstrap_roles(s,src);s.db.sql('ALTER DATABASE postgres OWNER TO postgres;')
  run(['docker','exec','-i',s.name,'pg_restore','-h','/tmp','-U','qa_root','-d','postgres','--exit-on-error'],input=args.archive.read_bytes(),timeout=180)
  definitions=json.loads((src/'infrastructure/vps-app/storage-buckets.json').read_text());assert len(definitions)==8 and all(x['public']is False for x in definitions)
  def sqlq(value):return "'"+str(value).replace("'","''")+"'"
  for b in definitions:
   if b['id']in ['au-files','org-logos']:continue
   mimes='NULL'if not b.get('allowed_mime_types')else'ARRAY['+','.join(sqlq(x)for x in b['allowed_mime_types'])+']'
   s.db.sql('INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)VALUES('+sqlq(b['id'])+','+sqlq(b['id'])+',false,'+str(b['file_size_limit'])+','+mimes+');')
  s.db.sql('ALTER ROLE supabase_storage_admin LOGIN;ALTER ROLE supabase_storage_admin SET search_path=storage;')
  d=pathlib.Path(temporary);d.chmod(0o755);(d/'files').mkdir();uid=os.getuid()or 1000;gid=os.getgid()or 1000
  if os.geteuid()==0:os.chown(d/'files',uid,gid)
  secret=secrets.token_urlsafe(48);enc=lambda x:base64.urlsafe_b64encode(json.dumps(x,separators=(',',':')).encode()).decode().rstrip('=')
  def token(role, uid=None):
   msg=enc({'alg':'HS256','typ':'JWT'})+'.'+enc({'role':role,**({'sub':uid} if uid else {}),'iss':'supabase','aud':'authenticated','iat':int(time.time()),'exp':int(time.time())+600});return msg+'.'+base64.urlsafe_b64encode(hmac.new(secret.encode(),msg.encode(),hashlib.sha256).digest()).decode().rstrip('=')
  service,anon=token('service_role'),token('anon')
  values={'PORT':'5000','SERVER_HOST':'127.0.0.1','DATABASE_URL':'postgresql://supabase_storage_admin@localhost/postgres?host=/qa-socket','AUTH_JWT_SECRET':secret,'PGRST_JWT_SECRET':secret,'ANON_KEY':anon,'SERVICE_KEY':service,'STORAGE_BACKEND':'file','FILE_STORAGE_BACKEND_PATH':'/files','TENANT_ID':'qa-storage','GLOBAL_S3_BUCKET':'qa-files','REGION':'us-east-1','FILE_SIZE_LIMIT':'26214400','ENABLE_IMAGE_TRANSFORMATION':'false','LOG_LEVEL':'fatal','POSTGREST_URL':'http://127.0.0.1:3000','SUPABASE_URL':'http://127.0.0.1:9999'}
  env=d/'storage.env';env.write_text(''.join(k+'='+v+'\n'for k,v in values.items()));env.chmod(0o600)
  run(['docker','run','--pull=never','-d','--name',name,'--label','rikaz.storage-qa='+nonce,'--network','container:'+s.name,'--read-only','--user',str(uid)+':'+str(gid),'--cap-drop','ALL','--security-opt','no-new-privileges','--memory','768m','--cpus','1','--tmpfs','/tmp:rw,mode=1777,size=64m','--mount','type=volume,src='+volume+',dst=/qa-socket,readonly','--mount','type=bind,src='+str(d/'files')+',dst=/files','--env-file',str(env),image],timeout=30)
  def api(path,method='GET',body=None,key=service):
   program="let x='';for await(const b of process.stdin)x+=b;const d=JSON.parse(x);const r=await fetch('http://127.0.0.1:5000'+d.path,{method:d.method,headers:{Authorization:'Bearer '+d.key,apikey:d.key,'Content-Type':'application/json'},...(d.body===null?{}:{body:JSON.stringify(d.body)}),signal:AbortSignal.timeout(10000)});console.log(JSON.stringify({status:r.status,body:await r.text()}))"
   return json.loads(run(['docker','exec','-i',name,'node','--input-type=module','-e',program],input=json.dumps({'path':path,'method':method,'body':body,'key':key}).encode(),timeout=15))
  for _ in range(40):
   try:
    if api('/status')['status']==200:break
   except Exception:pass
   time.sleep(.5)
  else:raise RuntimeError('storage_qa_startup_failed')
  before=api('/bucket');assert before['status']==200;before=json.loads(before['body']);assert len(before)==6
  created=[]
  def ensure(items):
   current={b['id']:b for b in json.loads(api('/bucket')['body'])}
   for b in items:
    assert b['public']is False
    if b['id']in current:
     row=current[b['id']];assert all(row.get(k)==b.get(k)for k in ['public','file_size_limit','allowed_mime_types']),'existing_bucket_metadata_conflict';continue
   from storage_prepare import ensure_private_buckets
   created.extend(ensure_private_buckets(definitions,lambda path,method,body:api(path,method,body))['created'])
  ensure(definitions);ensure(definitions)
  after=json.loads(api('/bucket')['body']);byid={b['id']:b for b in after};assert len(after)==8 and created==['au-files','org-logos']and all(byid[b['id']]==b for b in before)
  wrong=[{**definitions[0],'file_size_limit':1}]
  try:ensure(wrong)
  except AssertionError as e:assert str(e)=='existing_bucket_metadata_conflict'
  else:raise RuntimeError('bucket_conflict_not_refused')
  forbidden=api('/bucket',key=anon)
  # This Storage API uses RLS-filtered 200 [] for anonymous listing.
  # A successful, nonempty enumeration must still fail the acceptance.
  assert forbidden['status']in[400,401,403]or(forbidden['status']==200 and json.loads(forbidden['body'])==[]),'anonymous_bucket_enumeration'
  denied_create=api('/bucket','POST',{'id':'qa-anonymous-denied','name':'qa-anonymous-denied','public':False},key=anon)
  assert denied_create['status']in[400,401,403],'anonymous_bucket_creation'
  # These identities and reports exist only in the network-none disposable database.
  identities={k:str(uuid.uuid4()) for k in ['admin','owner','foreign','reader','member']}; orgA=str(uuid.uuid4());orgB=str(uuid.uuid4());report=str(uuid.uuid4())
  for role,uid in identities.items():
   s.db.sql("INSERT INTO auth.users(id,email,role,aud,created_at,updated_at)VALUES('"+uid+"','"+role+"@storage-closure.test','authenticated','authenticated',now(),now());")
  s.db.sql("INSERT INTO platform_admins(user_id)VALUES('"+identities['admin']+"');SET request.jwt.claim.sub='"+identities['admin']+"';INSERT INTO organizations(id,name,created_by)VALUES('"+orgA+"','Storage QA A','"+identities['admin']+"'),('"+orgB+"','Storage QA B','"+identities['admin']+"');INSERT INTO schools(id,org_id,name)VALUES('"+report+"','"+orgA+"','Storage QA school');INSERT INTO memberships(org_id,user_id,role,school_id)VALUES('"+orgA+"','"+identities['owner']+"','org_owner',NULL),('"+orgB+"','"+identities['foreign']+"','org_owner',NULL),('"+orgA+"','"+identities['reader']+"','teacher','"+report+"'),('"+orgA+"','"+identities['member']+"','teacher','"+report+"');")
  s.db.sql("INSERT INTO au_reports(id,org_id,idem,source,title,columns,rows,summary,row_count)VALUES('"+report+"','"+orgA+"','storage-closure','qa','Synthetic report','[]','[]','{}',0);INSERT INTO au_report_access(report_id,user_id)VALUES('"+report+"','"+identities['reader']+"');")
  tokens={k:token('authenticated',v)for k,v in identities.items()};checks=[]
  program="""let x='';for await(const b of process.stdin)x+=b;const d=JSON.parse(x);const headers={Authorization:'Bearer '+d.key,apikey:d.key,'Content-Type':d.mime||'application/json'};const body=d.raw?Buffer.from(d.raw,'base64'):d.body===null?undefined:JSON.stringify(d.body);const r=await fetch('http://127.0.0.1:5000'+d.path,{method:d.method,headers,body,signal:AbortSignal.timeout(10000)});const data=await r.arrayBuffer();console.log(JSON.stringify({status:r.status,body:d.rawResult?null:Buffer.from(data).toString(),sha:await import('node:crypto').then(m=>m.createHash('sha256').update(Buffer.from(data)).digest('hex'))}));"""
  def access(path,method='GET',key=anon,body=None,raw=None,mime=None,rawResult=False):
   return json.loads(run(['docker','exec','-i',name,'node','--input-type=module','-e',program],input=json.dumps(dict(path=path,method=method,key=key,body=body,raw=base64.b64encode(raw).decode()if raw else None,mime=mime,rawResult=rawResult)).encode(),timeout=15))
  def check(label,result,allowed=True):
   ok=(200<=result['status']<300)if allowed else result['status']in[400,401,403,404]
   checks.append({'name':label,'status':result['status'],'passed':ok});assert ok,(label,result['status'])
  png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=');logo=orgA+'/qa.png'
  check('owner_upload_own_logo',access('/object/org-logos/'+logo,'POST',tokens['owner'],raw=png,mime='image/png'))
  for role in ['foreign','reader','member']:
   check(role+'_cannot_upload_other_or_nonowned_logo',access('/object/org-logos/'+orgA+'/'+role+'.png','POST',tokens[role],raw=png,mime='image/png'),False)
  check('anonymous_cannot_upload_logo',access('/object/org-logos/'+orgA+'/anon.png','POST',anon,raw=png,mime='image/png'),False)
  for role in ['owner','reader','member']:
   res=access('/object/authenticated/org-logos/'+logo,key=tokens[role],rawResult=True);check(role+'_reads_org_logo',res);assert res['sha']==hashlib.sha256(png).hexdigest()
  for role,key in [('foreign',tokens['foreign']),('anonymous',anon)]:check(role+'_cannot_read_logo',access('/object/authenticated/org-logos/'+logo,key=key),False)
  check('private_logo_has_no_public_route',access('/object/public/org-logos/'+logo),False)
  signed=access('/object/sign/org-logos/'+logo,'POST',tokens['owner'],{'expiresIn':60});check('owner_signs_logo',signed);signedpath=json.loads(signed['body']).get('signedURL')or json.loads(signed['body']).get('signedUrl');assert signedpath
  check('authorized_signed_logo_download',access(signedpath,key=anon,rawResult=True));check('foreign_cannot_sign_logo',access('/object/sign/org-logos/'+logo,'POST',tokens['foreign'],{'expiresIn':60}),False)
  fileId=str(uuid.UUID(s.db.sql("SELECT id FROM public.au_files WHERE report_id='"+report+"' AND format='pdf';").strip()))
  # A friendly filename must never bypass the org/report/file binding.
  s.db.sql("DO $$ BEGIN UPDATE public.au_files SET path='"+orgA+"/"+report+"/qa.pdf',status='ready' WHERE id='"+fileId+"'; RAISE EXCEPTION 'invalid_report_path_accepted'; EXCEPTION WHEN check_violation THEN IF SQLERRM <> 'tenant_relation_mismatch' THEN RAISE; END IF; END $$;")
  pdf=b'%PDF-1.4\n% Synthetic isolated access test\n%%EOF';filePath=orgA+'/'+report+'/'+fileId+'.pdf'
  check('service_uploads_private_report',access('/object/au-files/'+filePath,'POST',service,raw=pdf,mime='application/pdf'))
  s.db.sql("UPDATE au_files SET path='"+filePath+"',status='ready',bytes="+str(len(pdf))+" WHERE report_id='"+report+"' AND format='pdf';")
  for role in ['owner','reader']:
   res=access('/object/authenticated/au-files/'+filePath,key=tokens[role],rawResult=True);check(role+'_reads_allowed_report',res);assert res['sha']==hashlib.sha256(pdf).hexdigest()
  for role,key in [('foreign',tokens['foreign']),('member',tokens['member']),('anonymous',anon)]:check(role+'_cannot_read_report',access('/object/authenticated/au-files/'+filePath,key=key),False)
  check('owner_cannot_write_worker_report',access('/object/au-files/'+orgA+'/owner.pdf','POST',tokens['owner'],raw=pdf,mime='application/pdf'),False)
  check('reader_can_sign_report',access('/object/sign/au-files/'+filePath,'POST',tokens['reader'],{'expiresIn':60}))
  s.db.sql("DELETE FROM au_report_access WHERE report_id='"+report+"'AND user_id='"+identities['reader']+"';")
  check('revoked_reader_cannot_read_report',access('/object/authenticated/au-files/'+filePath,key=tokens['reader']),False)
  check('revoked_reader_cannot_sign_report',access('/object/sign/au-files/'+filePath,'POST',tokens['reader'],{'expiresIn':60}),False)
  check('foreign_cannot_delete_logo',access('/object/org-logos','DELETE',tokens['foreign'],{'prefixes':[logo]}),True)
  # Storage DELETE intentionally returns an empty success for hidden objects; prove the object remains.
  check('foreign_delete_did_not_remove_logo',access('/object/authenticated/org-logos/'+logo,key=tokens['owner'],rawResult=True))
  assert s.db.json("SELECT jsonb_build_object('n',count(*))FROM storage.objects")=={'n':2}
  args.output.write_text(json.dumps({'passed':True,'checks':checks,'syntheticObjects':2,'source':'official VPS empty replay','network':'none','originalDatabaseChanged':False,'originalStorageApiCalled':False}));print(json.dumps({'storageAccess':True,'checks':len(checks)}))

  if args.verify_image:
   # Every listener shares the existing network-none namespace; no host port or external provider is available.
   rest='rk-callback-rest-'+nonce[:12];gateway='rk-callback-gateway-'+nonce[:12];extras.extend([rest,gateway])
   s.db.sql('ALTER ROLE authenticator LOGIN;')
   restenv=d/'rest.env';restenv.write_text('PGRST_DB_URI=postgresql://authenticator@localhost/postgres?host=/qa-socket\nPGRST_DB_SCHEMAS=public\nPGRST_DB_ANON_ROLE=anon\nPGRST_JWT_SECRET='+secret+'\nPGRST_SERVER_HOST=127.0.0.1\nPGRST_SERVER_PORT=3000\n');restenv.chmod(0o600)
   run(['docker','run','-d','--name',rest,'--label','rikaz.storage-qa='+nonce,'--network','container:'+s.name,'--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','256m','--cpus','1','--mount','type=volume,src='+volume+',dst=/qa-socket,readonly','--env-file',str(restenv),'postgrest/postgrest@sha256:c7cd7e265a85b05248abf53f4473fcec7e327c282d0bd0cf60f1551996d09fcf'])
   gatewayjs=d/'callback-gateway.mjs';gatewayjs.write_text("import http from 'node:http';http.createServer((req,res)=>{if(!req.url.startsWith('/rest/v1/')){res.writeHead(404);res.end();return;}const proxy=http.request({hostname:'127.0.0.1',port:3000,path:req.url.slice(8),method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});proxy.on('error',()=>{res.writeHead(503);res.end();});req.pipe(proxy);}).listen(8000,'127.0.0.1');")
   run(['docker','run','-d','--name',gateway,'--label','rikaz.storage-qa='+nonce,'--network','container:'+s.name,'--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','128m','--cpus','1','--mount','type=bind,src='+str(d)+',dst=/qa,readonly',args.verify_image,'node','/qa/callback-gateway.mjs'])
   fixture={'isolated':True,'liveOrg':orgA,**{k:str(uuid.uuid4())for k in ['liveAcct','liveEvt','acctOld','acctHistorical']}};ids={k:str(uuid.uuid4())for k in ['guardianA','guardianB','guardianOld','schoolB','item','application']};instance=uuid.uuid4().hex
   sql="UPDATE rk_delivery_config SET instance='"+instance+"',not_before=now()-interval '1 minute' WHERE singleton;INSERT INTO schools(id,org_id,name)VALUES('"+ids['schoolB']+"','"+orgB+"','Callback QA B');"
   for key,school in [('guardianA',report),('guardianB',ids['schoolB']),('guardianOld',report)]:sql+="INSERT INTO guardians(id,school_id,full_name,is_synthetic)VALUES('"+ids[key]+"','"+school+"','Synthetic "+key+"',true);"
   for key,g,school,status,when in [('liveAcct','guardianA',report,'accepted','now()'),('acctOld','guardianB',ids['schoolB'],'queued','now()'),('acctHistorical','guardianOld',report,'queued',"now()-interval '1 day'")]:sql+="INSERT INTO acct_outbox(id,guardian_id,school_id,status,created_at,delivery_ref)VALUES('"+fixture[key]+"','"+ids[g]+"','"+school+"','"+status+"',"+when+",'rk-"+instance+"-acct-"+fixture[key]+"');"
   sql+="INSERT INTO evt_items(id,org_id,school_id,kind,title,created_by)VALUES('"+ids['item']+"','"+orgA+"','"+report+"','general','Synthetic callback event','"+identities['owner']+"');INSERT INTO evt_applications(id,item_id,org_id,school_id,ref,category,source,form_version,fields,answers,participant_name)VALUES('"+ids['application']+"','"+ids['item']+"','"+orgA+"','"+report+"','callback-qa','external','link',1,'[]','{}','Synthetic participant');INSERT INTO evt_outbox(id,app_id,item_id,kind,dedupe_key,phone,status,delivery_ref)VALUES('"+fixture['liveEvt']+"','"+ids['application']+"','"+ids['item']+"','status','callback-qa','966500000001','accepted','rk-"+instance+"-evt-"+fixture['liveEvt']+"');"
   s.db.sql("SET request.jwt.claim.sub='"+identities['admin']+"';SELECT public._test_sandbox_register('"+orgA+"','closure-callback-a');SELECT public._test_sandbox_register('"+orgB+"','closure-callback-b');"+sql);(d/'callback-fixture.json').write_text(json.dumps(fixture));(d/'callback-fixture.json').chmod(0o600)
   callbackenv=d/'callback.env';callbackenv.write_text('SUPABASE_URL=http://127.0.0.1:8000\nSUPABASE_SERVICE_ROLE_KEY='+service+'\nSUPABASE_ANON_KEY='+anon+'\nRIKAZ_ISOLATED_STACK=1\nRIKAZ_CALLBACK_ACCEPTANCE=1\nRIKAZ_ACCEPTANCE_FIXTURE=/qa/callback-fixture.json\nRIKAZ_MESSAGE_WORKER_SECRET='+secrets.token_urlsafe(48)+'\nWATI_WEBHOOK_SECRET='+secrets.token_urlsafe(48)+'\nRIKAZ_OUTBOUND_ENABLED=true\nRIKAZ_DELIVERY_MODE=test\nRIKAZ_TEST_PHONE_ALLOWLIST=966500000001\nRIKAZ_LIVE_ACCEPTANCE=0\nWATI_INBOX_ENABLED=false\n');callbackenv.chmod(0o600)
   ready="const r=await fetch('http://127.0.0.1:8000/rest/v1/acct_outbox?select=id&limit=1',{headers:{Authorization:'Bearer '+process.env.SUPABASE_SERVICE_ROLE_KEY}});if(r.status!==200)process.exit(1);"
   runner_uid=os.getuid();runner_gid=os.getgid()
   callback_command='cp -R /review/src /work/; cp /review/package.json /review/vitest.config.ts /review/tsconfig.json /work/; mkdir /work/node_modules; for module in /app/node_modules/*; do ln -s "$module" "/work/node_modules/${module##*/}"; done; exec node /app/node_modules/vitest/vitest.mjs run src/test/provider-callback-acceptance.test.ts --reporter=json --outputFile=/proof/callback-results.json'
   testbase=['docker','run','--rm','--label','rikaz.storage-qa='+nonce,'--network','container:'+s.name,'--cap-drop','ALL','--security-opt','no-new-privileges','--user',str(runner_uid)+':'+str(runner_gid),'--tmpfs','/work:rw,nosuid,uid='+str(runner_uid)+',gid='+str(runner_gid)+',mode=0700,size=512m','-e','HOME=/work','--memory','2g','--cpus','2','--mount','type=bind,src='+str(d)+',dst=/qa,readonly','--mount','type=bind,src='+str(src)+',dst=/review,readonly','--mount','type=bind,src='+str(out)+',dst=/proof','--workdir','/work','--env-file',str(callbackenv),args.verify_image]
   for attempt in range(30):
    probe=subprocess.run(testbase+['node','--input-type=module','-e',ready],capture_output=True)
    if probe.returncode==0:break
    time.sleep(.5)
   else:raise RuntimeError('isolated_callback_gateway_not_ready')
   result=subprocess.run(testbase+['/bin/sh','-ec',callback_command],capture_output=True,text=True,timeout=180);(out/'callback-private.log').write_text(result.stdout+result.stderr)
   if result.returncode or not(out/'callback-results.json').is_file():raise RuntimeError('isolated_callback_runner_failed_see_private_log')
   data=json.loads((out/'callback-results.json').read_text());assert result.returncode==0 and data['numPassedTests']==3 and data['numPendingTests']==0,'callback_acceptance_failed'
   (out/'callback-acceptance.json').write_text(json.dumps({'passed':True,'tests':3,'realProviderRequests':0,'network':'none','source':'actual callback handlers and service-only RPCs','foreignAndHistoricalQueuesUnchanged':True}));print(json.dumps({'callbackAcceptance':True,'tests':3}),flush=True)
  result={'passed':True,'initialPrivateBuckets':6,'finalPrivateBuckets':8,'createdExactlyOnce':created,'existingSixUnchanged':True,'metadataConflictRefused':True,'anonymousBucketEnumerationRefused':True,'anonymousListingStatus':forbidden['status'],'anonymousBucketCreationStatus':denied_create['status'],'syntheticObjectsCreated':2,'originalObjectsCopied':0,'network':'none','originalDatabaseChanged':False,'originalStorageApiCalled':False,'actualStorageApiImage':image};(out/'storage-bucket-provisioning-qa.json').write_text(json.dumps(result));print(json.dumps(result))
except Exception:
 p=subprocess.run(['docker','logs','--tail','25',name],capture_output=True);(out/'storage-api-private-error.log').write_bytes(p.stdout+p.stderr);raise
finally:
 for extra in reversed(extras):
  info=subprocess.run(['docker','inspect',extra],capture_output=True)
  if info.returncode==0:
   assert json.loads(info.stdout)[0]['Config']['Labels']['rikaz.storage-qa']==nonce;subprocess.run(['docker','rm','-f',extra],capture_output=True)
 p=subprocess.run(['docker','inspect',name],capture_output=True)
 if p.returncode==0:
  assert json.loads(p.stdout)[0]['Config']['Labels']['rikaz.storage-qa']==nonce;subprocess.run(['docker','rm','-f',name],capture_output=True)
 p=json.loads(subprocess.check_output(['docker','volume','inspect',volume]))[0];assert p['Labels']['rikaz.storage-qa']==nonce;subprocess.run(['docker','volume','rm',volume],capture_output=True)
