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
    def uid():return str(uuid.uuid4())
    admin=uid()
    org=[uid() for _ in range(3)]
    owners=[uid()for _ in org]
    schools=[[uid(),uid()],[uid(),uid()],[uid()]]
    conv=[uid()for _ in org]
    teacher=uid()
    for u in [admin,teacher]+owners:
        run(f"insert into auth.users(id,email,role,aud,created_at,updated_at) values('{u}','{u}@inbox.invalid','authenticated','authenticated',now(),now());")
    run(f"insert into platform_admins(user_id) values('{admin}')")
    for i,o in enumerate(org):
        q=f"set request.jwt.claim.sub='{admin}';insert into organizations(id,name,created_by)values('{o}','QA group {i}','{admin}');"
        for j,school in enumerate(schools[i]):
            q+=f"insert into schools(id,org_id,name) values('{school}','{o}','School {i}-{j}');"
        q+=f"insert into memberships(org_id,user_id,role,school_id) values('{o}','{owners[i]}','org_owner',null);"
        q+=f"insert into wa_conversations(id,wati_conv_id,org_id,contact_name,unread) values('{conv[i]}','qa{i}','{o}','Contact {i}',1);"
        run(q)
    run(f"insert into memberships(org_id,user_id,role,school_id) values('{org[0]}','{teacher}','teacher','{schools[0][0]}');")
    def actor(u,sql):
        return run(f"begin;set local role authenticated;set local request.jwt.claim.sub='{u}';"+sql+';rollback;')
    def deny(u,query):
        actor(u,"do $$begin perform "+query+";raise exception 'expected refusal';exception when insufficient_privilege then null;when raise_exception then if sqlerrm<>'forbidden' then raise;end if;end$$")
    for i,o in enumerate(org):
        run(f"insert into wa_connection(id,org_id)values('wati_main','{o}')on conflict(id)do update set org_id=excluded.org_id;")
        for j,u in enumerate(owners):
            assert actor(u,f"select wa_org_ok('{o}')")==('t' if j==i else 'f')
            if i!=j:
                deny(u,"wa_conversations_list(null,null)")
                deny(u,f"wa_messages_list('{conv[i]}')")
                assert actor(u,f"select wa_org_ok('{org[j]}')")=='f'
            else:
                assert actor(u,"select jsonb_array_length(wa_conversations_list(null,null)),wa_conversations_list(null,null)->0->>'id'")=='1|'+conv[i]
                assert actor(u,f"select wa_messages_list('{conv[i]}')->'conversation'->>'id'")==conv[i]
                for k in range(3):
                    if i!=k:deny(u,f"wa_messages_list('{conv[k]}')")
        for u in [admin,teacher]:
            assert actor(u,f"select wa_org_ok('{o}')")=='f'
            deny(u,f"wa_messages_list('{conv[i]}')")
        print('Linked inbox',i,'verified. Other group, standalone, platform shortcut, and unassigned teacher denied.')
    assert run("select sum(unread) from wa_conversations where wati_conv_id in ('qa0','qa1','qa2')")=='3'
    print('PASS: three independent owner contexts, five schools, no outbound provider. Single linked inbox changed only in the synthetic restore.')
