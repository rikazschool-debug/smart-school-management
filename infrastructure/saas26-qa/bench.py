"""Synthetic, loopback-free GitHub runner. PostgreSQL tools use a private Unix socket."""
import json, os, statistics, subprocess, tempfile
from pathlib import Path

assert os.environ.get("GITHUB_REF") == "refs/heads/codex/saas26-pg-isolated"
assert os.environ["PGHOST"].startswith("/tmp/") and os.environ["PGDATABASE"] == "postgres"
container=os.environ['NODE_QA_CONTAINER']
assert container=='rk-synthetic-'+os.environ['GITHUB_RUN_ID']
docker=['docker','exec','-i','-e','PGUSER=qa_root','-e','PGHOST=/tmp','-e','PGDATABASE=postgres',container]
def sql(statement):
    return subprocess.run(docker+["psql","-XqAt","-v","ON_ERROR_STOP=1"],input=statement,text=True,
                          stdout=subprocess.PIPE,check=True).stdout.strip()
assert sql("show listen_addresses") == ""
assert sql("show data_directory") == "/qa/data"
migration=next(Path("supabase/migrations").glob("20261226161549_*.sql")).read_text()
sql(Path("infrastructure/saas26-qa/model.sql").read_text())
sql("""
create unique index students_pk on students(id);
create unique index obligations_pk on sf_obligations(id);
create unique index collections_pk on sf_collections(id);
create index members_idx on memberships(user_id,org_id);
create index reports_org on au_reports(org_id);
create index files_by_report on au_files(report_id);
create index files_by_path on au_files(path);
insert into students select md5('s'||i)::uuid,(array(select id from schools order by id))[1+i%5] from generate_series(1,10000)i;
insert into sf_obligations select md5(id::text)::uuid,id,school_id from students where not exists(select 1 from sf_obligations where student_id=students.id);
insert into sf_collections select f.id,s.org_id,f.school_id,f.student_id from sf_obligations f join schools s on s.id=f.school_id;
insert into sf_allocations select id,id from sf_collections;
insert into sf_receipts select org_id,school_id,student_id,id from sf_collections;
insert into au_reports select id,org_id,school_id,null from sf_collections;
analyze;
""")
def state():
    return [sql("select count(*),md5(string_agg(t::text,'|' order by t::text)) from "+table+" t;") for table in
            ["schools","students","sf_collections","sf_obligations","sf_allocations","sf_receipts","au_reports","memberships","storage.objects"]]
baseline=state()
assert baseline[2].startswith("10001|")
data={"version":sql("show server_version"),"head":os.environ["GITHUB_SHA"],"results":[]}
def exercise(phase):
    tests={
        "allocate200":"insert into sf_allocations select id,id from sf_collections order by id limit 200;",
        "receive":"insert into sf_collections select gen_random_uuid(),org_id,school_id,student_id from sf_collections order by id limit 1;",
        "cycle":"""insert into sf_collections select md5(:client_id::text)::uuid,org_id,school_id,student_id from sf_collections order by id limit 1;
insert into sf_allocations select md5(:client_id::text)::uuid,id from sf_obligations order by id limit 1;
insert into sf_receipts select org_id,school_id,student_id,id from sf_collections where id=md5(:client_id::text)::uuid;""",
        "report":"""set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
select 1 / ((count(*) = 4002)::int) from au_reports;"""}
    for name,stmt in tests.items():
        for clients in (1,4,8):
            with tempfile.TemporaryDirectory() as d:
                Path(d,"work.sql").write_text("BEGIN;\n"+stmt+"\nROLLBACK;\n")
                cmd="set -euo pipefail; tmp=$(mktemp -d); cd \"$tmp\"; cat >work.sql; pgbench -n -c "+str(clients)+" -j "+str(min(4,clients))+" -M prepared -t 35 -f work.sql -l 1>&2; cat pgbench_log.*"
                out=subprocess.run(docker+['bash','-c',cmd],text=True,check=True,input=Path(d,"work.sql").read_text(),stdout=subprocess.PIPE).stdout
                samples=[line.split() for line in out.splitlines()]
                assert len(samples)==35*clients and all(r[2].isdigit() for r in samples)
                times=[int(r[2])/1000 for c in range(clients) for r in [x for x in samples if int(x[0])==c][5:]]
                assert len(times)==clients*30,(name,clients,len(times))
                item=dict(phase=phase,work=name,clients=clients,samples=len(times),medianMs=round(statistics.median(times),3),p95Ms=sorted(times)[int(.95*len(times))-1])
                print(item,flush=True)
                data["results"].append(item)
    assert baseline==state()
def verify():
    assert sql("select count(*),count(distinct tgrelid) from pg_trigger where tgname like 'rk_%' and tgenabled='O'")=="171|165"
    assert sql("select count(*) from pg_policies where policyname like 'rk_%' and permissive='RESTRICTIVE'")=="9"
    sql("""do $$begin
    begin
      insert into sf_allocations select c.id,f.id from sf_collections c join sf_obligations f on f.school_id<>c.school_id limit 1;
      raise exception 'incorrect financial association accepted';
    exception when check_violation then if sqlerrm <> 'tenant_relation_mismatch' then raise; end if; end;
    begin
      insert into sf_allocations select c.id,f.id from sf_collections c join sf_obligations f on f.school_id=c.school_id and f.student_id<>c.student_id limit 1;
      raise exception 'incorrect student accepted';
    exception when check_violation then if sqlerrm <> 'tenant_relation_mismatch' then raise; end if; end;
    end $$;""")
exercise("before")
sql("begin;"+migration+"rollback;")
assert state()==baseline and sql("select count(*) from pg_trigger where tgname like 'rk_%'")=="0"
sql("begin;"+migration+"commit;")
verify()
exercise("guarded")
old="""    select c.org_id,c.school_id into tenant,school from public.sf_collections c
      join public.sf_obligations f on c.student_id=f.student_id and c.school_id=f.school_id
      where c.id=new.collection_id and f.id=new.obligation_id;
    ok:=tenant is not null;"""
new="""    -- Validate both financial parents and the school's owner in one indexed lookup.
    if exists(select 1 from public.sf_collections c
      join public.sf_obligations f on c.student_id=f.student_id and c.school_id=f.school_id
      join public.schools s on s.id=c.school_id and s.org_id=c.org_id
      where c.id=new.collection_id and f.id=new.obligation_id) then
      return new;
    end if;
    raise exception 'tenant_relation_mismatch' using errcode='23514';"""
assert migration.count(old)==1
part=migration.split('create function public._rk_tenant_relation()')[1].split('end $$;')[0]
sql("create or replace function public._rk_tenant_relation()"+part.replace(old,new)+"end $$;")
verify()
exercise("joined")
data.update(rollback=True,stableTables=len(baseline),wrongSchoolRejected=True,wrongStudentRejected=True)
Path("tenant-bench.json").write_text(json.dumps(data,indent=2))
