"""Use a verified synthetic release dump only, never a database URL."""
import sys,os,pathlib,hashlib,subprocess,uuid,re
root=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'infrastructure/vps-app/release'))
import qa
raw=pathlib.Path(sys.argv[1]).read_bytes()
assert hashlib.sha256(raw).hexdigest()=='8eec6c41edc9b6d5a2159afd5d44d6163bbba2970fd41e9b35636366aaa762ba'
with qa.Sandbox(root) as s:
    qa.bootstrap_roles(s,root)
    s.db.sql('ALTER DATABASE postgres OWNER TO postgres;')
    qa.run(['docker','exec','-i',s.name,'pg_restore','-h','/tmp','-U','qa_root','-d','postgres','--no-subscriptions','--exit-on-error'],input=raw,timeout=180)
    def run(q):
        p=subprocess.run(['docker','exec','-i',s.name,'psql','-X','-h','/tmp','-U','qa_root','-d','postgres','-qAt','-v','ON_ERROR_STOP=1'],input=q.encode(),capture_output=True)
        if p.returncode:
            print(p.stderr.decode()[:440])
            raise RuntimeError('isolated_WA_scenario')
        return p.stdout.decode().strip()
    assert run("SELECT count(*) FROM pg_trigger WHERE tgname IN('rk_school_one','rk_school_many','rk_tenant_identity','rk_tenant_relation')")=='171'
    run((root/'infrastructure/saas26-qa/client-grants.sql').read_text())
    import json
    query="""select coalesce(jsonb_agg(jsonb_build_object('name',p.proname,'signature',oidvectortypes(p.proargtypes),'result',pg_get_function_result(p.oid),'sha',encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'),'stable',p.provolatile='s','owner',pg_get_userbyid(p.proowner),'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),'inPolicies',exists(select 1 from pg_depend d where d.classid='pg_policy'::regclass and d.refclassid='pg_proc'::regclass and d.refobjid=p.oid)) order by p.proname,p.oid::regprocedure::text),'[]') from pg_proc p where p.pronamespace='public'::regnamespace and left(p.proname,1)='_' and p.prosecdef and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'));"""
    before=json.loads(run(query))
    print("Catalog summary",len(before),"anon",sum(i['anon'] for i in before),"direct RLS",sum(i['inPolicies'] for i in before),flush=True)
    assert all(not i['anon'] and i['authenticated'] for i in before)
    # Preserve service privileges and row policies in an isolated fixture.
    run("""create table public.user_blocks(user_id uuid,blocked_id uuid,school_id uuid,created_at timestamptz);
    alter table public.user_blocks owner to supabase_admin;
    alter table public.user_blocks enable row level security;
    create policy synthetic_owner on public.user_blocks for select using (auth.uid()=user_id);
    grant all on table public.user_blocks to anon,authenticated,service_role;""")
    acl="""select jsonb_agg(jsonb_build_array(r,p,has_table_privilege(r,'public.user_blocks',p)) order by r,p) from unnest(array['anon','authenticated','service_role']) r,unnest(array['INSERT','DELETE','UPDATE','SELECT','TRUNCATE','REFERENCES','TRIGGER']) p;"""
    orig=json.loads(run(acl))
    patch=(root/'infrastructure/saas26-qa/owner-rehearsal.sql').read_text()
    for action in ['ROLLBACK','COMMIT']:
        run("begin;set local role supabase_admin;"+patch+action+";")
        result=json.loads(run(acl))
        if action=='ROLLBACK':assert orig==result
        else:assert result==[[r,p,not(r!='service_role' and p in ['TRUNCATE','REFERENCES','TRIGGER'])]for r,p,v in orig]
    assert run("select count(*) from pg_policies where tablename='user_blocks' and policyname='synthetic_owner'")=='1'
    assert before==json.loads(run(query))
    print("PROOF_CATALOG="+json.dumps(before,separators=(',',':')))
    print("PASS: owner only. Six administrative grants removed. DML, RLS, service and rollback verified.")
