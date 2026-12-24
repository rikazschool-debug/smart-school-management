"""Exact historical banking paths. No administrative SQL enters an application release."""
import json,re,hashlib

FINANCE_VERSIONS={'20261210153333','20261210153446','20261210153801','20261210153920','20261210154105','20261210154152','20261210154450','20261210154804','20261210160804','20261215081021','20261215084948','20261215090511'}
ADMIN_VERSIONS={'20261210142533','20261210142706'}
TEST_AUTH_SOURCES={
 '20261216182136':'6d29e89ea3675832b14ef4306a00d5fc3ae5ec81ffe1eb5cb0a348ccb1b29ed3',
 '20261216183715':'fcf8943e681c8f9689acab034255d2dd0899b3eb36320d98855ce1b370159c1a',
}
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
        elif row['kind']=='cloud_one_time_financial_authorization'and version in TEST_AUTH_SOURCES:
            # Fixed cloud test permissions never enter the VPS migration stream.
            if item['sha256']!=TEST_AUTH_SOURCES[version]or row['replay_path']!=item['path']or replacement!=source:
                raise ReleaseError('cloud_test_authorization_changed')
        else:raise ReleaseError('unreviewed_banking_path')
        item['scope']='cloud';item['qa_replay_path']=row['replay_path'];item['qa_replay_sha256']=row['replay_sha256'];item['banking_path_kind']=row['kind'];seen.add(version)
    if seen!=FINANCE_VERSIONS|ADMIN_VERSIONS|set(TEST_AUTH_SOURCES):raise ReleaseError('banking_paths_incomplete')
    lineage_path=root/'infrastructure/vps-app/migration-lineage.json'
    lineage=json.loads(lineage_path.read_text())
    if len(lineage)!=2:raise ReleaseError('banking_lineage_incomplete')
    for x in lineage:
        if set(x)!={'version','target','source_sha256','historical_source_md5','historical_commit'}or x['target']!='cloud'or x['version']not in {'20261209071813','20261209101802'}or by_version[x['version']]['sha256']!=x['source_sha256']or not re.fullmatch('[0-9a-f]{32}',x['historical_source_md5'])or not re.fullmatch('[0-9a-f]{40}',x['historical_commit']):raise ReleaseError('banking_lineage_invalid')
    return rules,lineage

def historical_cloud_observations(root,files):
    from policy import ReleaseError
    path=root/'infrastructure/vps-app/historical-cloud-ledger.json'
    if not path.exists():
        if(root/'infrastructure/vps-app/banking-migration-paths.json').exists():raise ReleaseError('historical_cloud_observations_missing')
        return []
    if path.is_symlink():raise ReleaseError('historical_cloud_observation_not_regular')
    rows=json.loads(path.read_text());items={m['version']:m for m in files};seen=set()
    for x in rows:
        if set(x)!={'version','target','source_sha256','observed_name','observed_source_md5','observed_ledger_md5','verification','reference_report_sha256'}or x['version']not in {'20261127134500','20261127200000'}or x['version']in seen or x['target']!='cloud'or any(x[k]is not None for k in ['observed_name','observed_source_md5','observed_ledger_md5'])or x['verification']!='full_isolated_catalog_and_registry_required'or x['reference_report_sha256']!='0c0835488daafa1448a9ced97d7a9ae038b009ed1a3e6b314dd3a211920a4efb':raise ReleaseError('historical_cloud_observation_invalid')
        if items.get(x['version'],{}).get('sha256')!=x['source_sha256']:raise ReleaseError('historical_cloud_observation_source_changed')
        seen.add(x['version'])
    if seen!={'20261127134500','20261127200000'}:raise ReleaseError('historical_cloud_observations_incomplete')
    return rows

def observed_empty_history_matches(manifest,target,row,item):
    return target=='cloud'and any(x['version']==row['version']and x['source_sha256']==item['sha256']and row.get('name')is None and row.get('source_md5')is None and row.get('ledger_md5')is None for x in manifest.get('historical_cloud_ledger_observations',[]))

def legacy_registry_query(root,manifest):
    """Verify literal instant-coverage catalogue rows; no business records or SQL writes."""
    from policy import ReleaseError,read_sql
    from pglast import parser
    if not manifest.get('historical_cloud_ledger_observations'):return None
    item=next(x for x in manifest['migrations']if x['version']=='20261127134500')
    nodes=json.loads(parser.parse_sql_json(read_sql(root/item['path'])))['stmts']
    inserts=[x['stmt']['InsertStmt']for x in nodes if 'InsertStmt'in x['stmt']and x['stmt']['InsertStmt']['relation'].get('relname')=='au_source_tables']
    if len(inserts)!=1:raise ReleaseError('legacy_registry_source_changed')
    node=inserts[0];columns=[x['ResTarget']['name']for x in node['cols']]
    if columns!=['event_code','table_name']:raise ReleaseError('legacy_registry_columns_changed')
    pairs=[]
    for row in node['selectStmt']['SelectStmt']['valuesLists']:
        values=row['List']['items']if isinstance(row,dict)else row
        pair=[v.get('A_Const',{}).get('sval',{}).get('sval')for v in values]
        if len(pair)!=2 or any(not isinstance(v,str)for v in pair):raise ReleaseError('legacy_registry_values_changed')
        pairs.append('('+','.join("'"+v.replace("'","''")+"'"for v in pair)+')')
    return "SELECT jsonb_build_object('missing',count(*))AS legacy_registry FROM(VALUES"+','.join(pairs)+")v(event_code,table_name)LEFT JOIN public.au_source_tables a USING(event_code,table_name)WHERE a.event_code IS NULL"
