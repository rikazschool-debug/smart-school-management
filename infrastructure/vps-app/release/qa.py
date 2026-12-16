"""Replay reviewed SQL in same-image, network-none PostgreSQL. Never targets production."""
from __future__ import annotations
import argparse,hashlib,json,pathlib,subprocess,time,uuid,os
from policy import ReleaseError,canonical,digest,make_manifest,read_sql,history_key,sql_analysis,target_migrations,registry_prerequisite_codes,registry_prerequisite_query
from database import Database
from catalog_states import CatalogStates

IMAGE='supabase/postgres@sha256:f371b5f3f2ac0a05703f33d6e6134515fb2498cab708fb948a0aeb7481467c00'
LABEL='rikaz.release-qa'

def run(args,**kwargs):
    p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,**kwargs)
    if p.returncode:raise ReleaseError('isolated_container_operation_failed')
    return p.stdout

def ident(value):return'"'+value.replace('"','""')+'"'

class Sandbox:
    def __init__(self,root):self.root=root;self.name='rk-release-qa-'+uuid.uuid4().hex[:12];self.nonce=uuid.uuid4().hex;self.db=None
    def __enter__(self):
        # Vault needs a server-managed root key. Generate it inside this sandbox's
        # tmpfs only; never mount, copy or log either environment's real key.
        command="umask 077; initdb -D /qa/data -U qa_root --auth-local=trust --auth-host=reject >/qa/init.log 2>&1; exec postgres -D /qa/data -c shared_preload_libraries=pgsodium,supabase_vault,pg_cron,pg_net -c pgsodium.getkey_script=/usr/share/postgresql/extension/pgsodium_getkey -c cron.database_name=postgres -c cron.launch_active_jobs=off -c listen_addresses='' -c unix_socket_directories=/tmp -c ssl=off -c max_connections=40 -c shared_buffers=64MB -c wal_level=logical"
        settings=json.loads((self.root/'infrastructure/vps-app/baseline/managed-fixture.json').read_text())['sandbox_session_settings']
        flags=[]
        for key,value in settings.items():
            if key!='session_preload_libraries'and not key.startswith('supautils.'):raise ReleaseError('unexpected_qa_server_setting')
            flags+=['-c',key+'='+value]
        run(['docker','run','-d','--name',self.name,'--label',LABEL+'='+self.nonce,'--network','none','--user','100:101','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','1536m','--cpus','1','--pids-limit','150','--tmpfs','/qa:rw,uid=100,gid=101,mode=0700,size=1024m','--tmpfs','/tmp:rw,uid=100,gid=101,mode=1777,size=32m','--tmpfs','/etc/postgresql-custom:rw,noexec,nosuid,uid=100,gid=101,mode=0700,size=1m','--entrypoint','/bin/bash',IMAGE,'-euc',command+' "$@"','qa-postgres',*flags])
        for _ in range(120):
            p=subprocess.run(['docker','exec',self.name,'pg_isready','-h','/tmp','-U','qa_root','-d','postgres'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            if p.returncode==0:break
            time.sleep(.25)
        else:
            diagnostic=os.environ.get('RK_RELEASE_QA_DIAGNOSTICS')
            if diagnostic:
                logs=subprocess.run(['docker','logs',self.name],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
                pathlib.Path(diagnostic).joinpath('qa-startup-error.log').write_bytes(logs.stdout+logs.stderr)
            self.cleanup();raise ReleaseError('isolated_postgres_start_timeout')
        info=json.loads(run(['docker','inspect',self.name]))[0]
        if info['HostConfig']['NetworkMode']!='none'or info['HostConfig']['PortBindings']:raise ReleaseError('qa_isolation_not_established')
        self.db=Database(self.name,'qa_root','/tmp');return self
    def cleanup(self):
        p=subprocess.run(['docker','inspect',self.name],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        if p.returncode:return
        c=json.loads(p.stdout)[0]
        if c['Config'].get('Labels',{}).get(LABEL)!=self.nonce or c['HostConfig']['NetworkMode']!='none':
            raise ReleaseError('qa_cleanup_identity_mismatch')
        run(['docker','rm','-f',self.name])
    def __exit__(self,*args):self.cleanup()

def bootstrap_roles(sandbox,root):
    fixture=root/'infrastructure/vps-app/baseline'
    metadata=json.loads((fixture/'managed-fixture.json').read_text());source=(fixture/'managed-schema.sql').read_bytes()
    if digest(source)!=metadata['schema_sha256']:raise ReleaseError('managed_fixture_modified')
    lines=[]
    for role in metadata['roles']:
        attrs=[(''if role[k]else'NO')+v for k,v in [('superuser','SUPERUSER'),('inherit','INHERIT'),('createrole','CREATEROLE'),('createdb','CREATEDB'),('replication','REPLICATION'),('bypassrls','BYPASSRLS'),('login','LOGIN')]]
        lines.append('CREATE ROLE '+ident(role['name'])+' '+' '.join(attrs)+';')
    for membership in metadata['memberships']:
        lines.append('GRANT '+ident(membership['role'])+' TO '+ident(membership['member'])+' WITH ADMIN '+str(membership['admin']).upper()+', INHERIT '+str(membership['inherit']).upper()+', SET '+str(membership['set']).upper()+';')
    # Verified read-only on both installations, 2026-11-28. pg_dump does not
    # preserve role settings; pgcrypto's gen_random_bytes lives in extensions.
    # Reproduce that managed migration session in QA, without changing live roles.
    lines.append(r'ALTER ROLE postgres SET search_path TO "\$user", public, extensions;')
    from policy import preserved_vps_runtime
    runtime=preserved_vps_runtime(root)
    for name in(runtime or{}).get('restore_roles',[]):
        if name in{r['name']for r in metadata['roles']}:raise ReleaseError('preserved_runtime_role_collision')
        # Identity for restoring ACLs only: no password, login, memberships, or elevated attributes.
        lines.append('CREATE ROLE '+ident(name)+' NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS NOINHERIT;')
    sandbox.db.sql('\n'.join(lines))
    return metadata

def bootstrap(sandbox,root):
    fixture=root/'infrastructure/vps-app/baseline';metadata=bootstrap_roles(sandbox,root)
    source=(fixture/'managed-schema.sql').read_bytes()
    sandbox.db.sql(source.decode())
    if metadata['cron_extension_owner']!='supabase_admin':raise ReleaseError('unexpected_platform_extension_owner')
    sandbox.db.sql('SET ROLE supabase_admin;CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;'+''.join('GRANT EXECUTE ON FUNCTION '+signature+' TO postgres WITH GRANT OPTION;'for signature in metadata['cron_postgres_execute_grants'])+'RESET ROLE;GRANT USAGE ON SCHEMA cron TO postgres;')
    sandbox.db.sql("ALTER DATABASE postgres OWNER TO postgres;CREATE SCHEMA IF NOT EXISTS supabase_migrations AUTHORIZATION postgres;CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations(version text PRIMARY KEY,name text,statements text[]);ALTER TABLE supabase_migrations.schema_migrations OWNER TO postgres;")
    # No production roles/passwords or application data are loaded. Role attributes reproduce
    # the reviewed empty installation only; all listeners and outgoing networks stay disabled.

def replay(root,manifest,target='vps',output=None,applied_versions=None,integration_acceptance=False,empty_archive=None):
    base=json.loads((root/'infrastructure/vps-app/baseline/manifest.json').read_text());catalogs=CatalogStates();states=catalogs.states;versions=[]
    extra=base['vps_only']if target=='vps'else[]
    optional=base.get('optional_vps_only',[])if target=='vps'else[]
    common_versions={x['version']for x in base['common_migrations']}
    # Bootstrap exceptions have their own approved chronology. Apply the known optional
    # overlay before new shared releases, even if its reserved timestamp is later.
    historical_stream=sorted([x for x in manifest['migrations']if x['version']in common_versions]+extra,key=lambda x:x['version'])
    additions=[x for x in target_migrations(manifest,target)if x['version']not in common_versions]
    if applied_versions is not None:
        applied=set(applied_versions)
        additions.sort(key=lambda x:x['version']not in applied)
    stream=historical_stream+sorted(optional,key=lambda x:x['version'])+additions
    historical={x['version']:x for x in base['common_migrations']}
    baseline_versions=common_versions|{x['version']for x in extra}
    with Sandbox(root)as sandbox:
        bootstrap(sandbox,root)
        # Ordinary application owner, exactly as in the approved migration path.
        db=Database(sandbox.name,'postgres','/tmp')
        if target=='vps':
            # Existing MCP setup predates the release ledger; reproduce its observed grants
            # in QA only. This does not grant anything on a live database.
            grants=json.loads((root/'infrastructure/vps-app/baseline/managed-fixture.json').read_text())['vps_existing_public_schema_grants']
            if grants!=['USAGE','CREATE']:raise ReleaseError('unknown_existing_mcp_schema_grants')
            db.sql('GRANT USAGE,CREATE ON SCHEMA public TO rikaz_mcp_admin;')
        else:
            # The empty VPS fixture includes its MCP bootstrap, absent on the test cloud.
            # Match that independently observed difference without touching either live DB.
            db.sql('REVOKE ALL ON SCHEMA public FROM rikaz_mcp_admin;')
        for item in stream:
            print(canonical({'phase':'replay','target':target,'version':item['version']}),flush=True)
            if item['version']=='20261215081021':
                # The closed historical replay deliberately contains no test identity row.
                # New test-only schema needs that identity, but never a ready/executable gate.
                from bank_admin import isolated_closed_bank_marker
                isolated_closed_bank_marker(db,item)
            source=read_sql(root/item['path'])
            # Existing files are immutable baseline input, including their historical syntax.
            # New files use the guarded transactional runner, matching the eventual live path.
            if item['version']in baseline_versions:
                frozen=historical.get(item['version'],{})
                if frozen.get('replay_path'):
                    source=read_sql(root/frozen['replay_path'])
                    if digest(source)!=frozen['replay_sha256']:raise ReleaseError('approved_historical_input_changed')
                # CLI's original per-file transaction is significant: old files use
                # temporary ON COMMIT DROP tables across several statements.
                try:body=sql_analysis(source)['execution_sql']
                except ReleaseError as error:
                    # Historical comment-only files still have a ledger version. New empty
                    # migrations are rejected by make_manifest; history is never rewritten.
                    if str(error)!='empty_migration':raise
                    body=''
                db.sql('BEGIN;\n'+body+'\nCOMMIT;')
                tag='$baseline_'+digest(source)[:16]+'$'
                db.sql("INSERT INTO supabase_migrations.schema_migrations(version,name,statements)VALUES('"+item['version']+"','"+item['name']+"',ARRAY["+tag+source+tag+"]);" )
            else:
                execution=item
                if item.get('qa_replay_path'):
                    if target!='cloud'or not db.container.startswith('rk-release-qa-'):raise ReleaseError('operational_overlay_requires_isolated_cloud')
                    execution={**item,'path':item['qa_replay_path']}
                    if digest(read_sql(root/execution['path']))!=item['qa_replay_sha256']:raise ReleaseError('operational_overlay_changed')
                    if item.get('banking_path_kind')=='legacy_cloud_worker_administration'and item['version']=='20261210142533':
                        from bank_admin import isolated_worker_role
                        isolated_worker_role(db,root)
                from empty_data_replay import isolated_data_transaction
                isolated=isolated_data_transaction(db,item,source,versions)
                if isolated is not None:db.sql(isolated)
                else:db.apply(execution,root,versions)
            versions.append(item['version']);versions.sort()
            if baseline_versions.issubset(versions):
                catalogs.append(history_key(versions),versions,db.catalog(root))
        acceptance=None
        if integration_acceptance:
            if target!='vps' or not sandbox.name.startswith('rk-release-qa-'):raise ReleaseError('integration_acceptance_requires_isolated_vps')
            acceptance=db.json((root/'infrastructure/vps-app/release/integration-acceptance.sql').read_text(),readonly=False)
        counts=db.json("SELECT jsonb_build_object('users',(SELECT count(*)FROM auth.users),'schools',(SELECT count(*)FROM schools),'accounts',(SELECT count(*)FROM acct_outbox),'events',(SELECT count(*)FROM evt_outbox),'cron',current_setting('cron.launch_active_jobs'))")
        if counts['users']or counts['schools']or counts['accounts']or counts['events']or counts['cron']!='off':
            raise ReleaseError('replay_contains_business_data_or_active_jobs')
        if empty_archive is not None:
            # Export only the freshly replayed network-none installation, before any fixture.
            # Never reuse this option with a live Database or overwrite an existing archive.
            if not sandbox.name.startswith('rk-release-qa-')or empty_archive.exists()or empty_archive.is_symlink():raise ReleaseError('empty_replay_archive_refused')
            empty_archive.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
            with empty_archive.open('xb')as stream:
                process=subprocess.run(['docker','exec',sandbox.name,'pg_dump','-h','/tmp','-U','qa_root','-d','postgres','-Fc'],stdout=stream,stderr=subprocess.PIPE)
            empty_archive.chmod(0o600)
            if process.returncode:raise ReleaseError('empty_replay_archive_failed')
        shared={m['version']for m in target_migrations(manifest,'cloud')}
        repairs=[r['migration']for r in manifest.get('migration_prerequisites',[])if r['migration']in shared]
        registry_codes=registry_prerequisite_codes(root,manifest,repairs)
        registry=db.json(registry_prerequisite_query(registry_codes))if registry_codes else{}
        proof={'passed':True,'target':target,'source_commit':manifest['commit'],'manifest_id':manifest['manifest_id'],'migrations_replayed':len(versions),'optional_bootstrap_tested_in_qa':len(optional),'catalog_format':2,'states':states,'network':'none','public_ports':False,'real_provider_calls':False,'production_data_copied':False,'counts':counts,'integration_acceptance':acceptance,'prerequisite_registry':registry}
    proof['temporary_container_removed']=True
    if output:output.write_text(canonical(proof))
    return proof

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--root',type=pathlib.Path,required=True);p.add_argument('--manifest',type=pathlib.Path,required=True);p.add_argument('--target',choices=['vps','cloud'],required=True);p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--integration-acceptance',action='store_true');p.add_argument('--empty-archive',type=pathlib.Path);a=p.parse_args()
    try:
        result=replay(a.root.resolve(),json.loads(a.manifest.read_text()),a.target,a.output,integration_acceptance=a.integration_acceptance,empty_archive=a.empty_archive)
        print(canonical({k:v for k,v in result.items()if k!='states'}))
    except ReleaseError as e:
        print(canonical({'passed':False,'error':str(e),'production_touched':False}));raise SystemExit(1)
