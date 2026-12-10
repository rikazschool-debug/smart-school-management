"""Exact historical banking paths. No administrative SQL enters an application release."""
import json,re,hashlib

FINANCE_VERSIONS={'20261210153333','20261210153446','20261210153801','20261210153920','20261210154105','20261210154152','20261210154450','20261210154804','20261210160804'}
ADMIN_VERSIONS={'20261210142533','20261210142706'}
INSTALL_GUARD="DO $$ BEGIN IF current_database()<>'postgres' OR NOT EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd') THEN RAISE EXCEPTION 'Authorized test environment required'; END IF; END $$;"
CLOSED_GUARD="DO $$ BEGIN IF current_database()<>'postgres' OR to_regprocedure('public._bank_fin_gate()') IS NULL OR EXISTS(SELECT 1 FROM private.bank_test_environment WHERE ready) OR EXISTS(SELECT 1 FROM public.bank_connections WHERE environment='production' AND enabled) THEN RAISE EXCEPTION 'Closed bank schema installation required'; END IF; END $$;"
INSTALL_PATCH_GUARD="IF current_database()<>'postgres' OR NOT EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd') THEN RAISE EXCEPTION 'Approved test environment required'; END IF;"
CLOSED_PATCH_GUARD="IF current_database()<>'postgres' OR to_regprocedure('public._bank_fin_gate()') IS NULL OR EXISTS(SELECT 1 FROM private.bank_test_environment WHERE ready) OR EXISTS(SELECT 1 FROM public.bank_connections WHERE environment='production' AND enabled) THEN RAISE EXCEPTION 'Closed bank schema installation required'; END IF;"

def configure(root,files,frozen):
    from policy import ReleaseError,read_sql,digest,sql_analysis
    path=root/'infrastructure/vps-app/banking-migration-paths.json'
    if not path.exists():return [],[]
    if path.is_symlink():raise ReleaseError('banking_paths_not_regular')
    rules=json.loads(path.read_text());by_version={x['version']:x for x in files};seen=set()
    if not isinstance(rules,list):raise ReleaseError('banking_paths_invalid')
    for row in rules:
        if set(row)!={'version','kind','source_sha256','replay_path','replay_sha256'}:raise ReleaseError('banking_path_invalid')
        version=row['version'];item=by_version.get(version)
        if not item or version in frozen or version in seen or item.get('scope','shared')!='shared' or item['sha256']!=row['source_sha256']:raise ReleaseError('banking_historical_source_changed')
        replay=root/row['replay_path']
        if replay.is_symlink()or not replay.is_file()or '..'in replay.parts or digest(read_sql(replay))!=row['replay_sha256']:raise ReleaseError('banking_replay_changed')
        source=read_sql(root/item['path']);replacement=read_sql(replay)
        if row['kind']=='legacy_cloud_worker_administration' and version in ADMIN_VERSIONS:
            # Only these two immutable legacy statements are archived. No generic role exception.
            if version=='20261210142706':
                if re.sub(r'\s+',' ',source.strip()).lower()!='grant rikaz_bank_worker to postgres;':raise ReleaseError('bank_worker_legacy_membership_changed')
            else:
                expected=['begin;','create role rikaz_bank_worker nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;','grant usage on schema public to rikaz_bank_worker;']
                signatures=['_bank_notify_lookup(uuid)','_bank_notify_reject(uuid,text,text,integer,inet)','_bank_notify_ingest(uuid,text,text,integer,inet,jsonb)','_bank_sync_tick(text)','_bank_sync_claim(text,uuid)','_bank_sync_runtime(uuid,uuid)','_bank_sync_commit(uuid,uuid,integer,jsonb,text)','_bank_sync_fail(uuid,uuid,text,boolean)']
                expected += ['grant execute on function public.'+s+' to rikaz_bank_worker;' for s in signatures]+['commit;']
                if re.sub(r'\s+',' ',source.strip()).lower()!=' '.join(expected):raise ReleaseError('bank_worker_legacy_role_changed')
            if replacement.strip()!='SELECT 1;':raise ReleaseError('administrative_replay_must_be_noop')
        elif row['kind']=='cloud_finance_closed_replay'and version in FINANCE_VERSIONS:
            if not row['replay_path'].startswith('supabase/vps-migrations/')or replacement!=source.replace(INSTALL_GUARD,CLOSED_GUARD).replace(INSTALL_PATCH_GUARD,CLOSED_PATCH_GUARD):raise ReleaseError('bank_finance_runtime_guard_changed')
            if sql_analysis(replacement)['blocked']:raise ReleaseError('banking_replay_forbidden')
        else:raise ReleaseError('unreviewed_banking_path')
        item['scope']='cloud';item['qa_replay_path']=row['replay_path'];item['qa_replay_sha256']=row['replay_sha256'];item['banking_path_kind']=row['kind'];seen.add(version)
    if seen!=FINANCE_VERSIONS|ADMIN_VERSIONS:raise ReleaseError('banking_paths_incomplete')
    lineage_path=root/'infrastructure/vps-app/migration-lineage.json'
    lineage=json.loads(lineage_path.read_text())
    if len(lineage)!=2:raise ReleaseError('banking_lineage_incomplete')
    for x in lineage:
        if set(x)!={'version','target','source_sha256','historical_source_md5','historical_commit'}or x['target']!='cloud'or x['version']not in {'20261209071813','20261209101802'}or by_version[x['version']]['sha256']!=x['source_sha256']or not re.fullmatch('[0-9a-f]{32}',x['historical_source_md5'])or not re.fullmatch('[0-9a-f]{40}',x['historical_commit']):raise ReleaseError('banking_lineage_invalid')
    return rules,lineage
