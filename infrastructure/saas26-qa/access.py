"""Test the real privilege repair against the original permission pattern, never a hosted database."""
import json, os, subprocess
from pathlib import Path

db=os.environ['NODE_QA_CONTAINER']
assert db=='rk-synthetic-'+os.environ['GITHUB_RUN_ID']
def run(query):
    return subprocess.run(['docker','exec','-i',db,'psql','-XqAt','-h','/tmp','-U','qa_root','-d','postgres','-v','ON_ERROR_STOP=1'],input=query,text=True,capture_output=True,check=True).stdout.strip()
assert run('show listen_addresses')=='' and run("show data_directory")=='/qa/data'
patch=Path("infrastructure/saas26-qa/client-grants.sql").read_text()
seed="""
create role postgres;
create role authenticated;
create role anon;
create role service_role;
grant create on schema public to postgres;
alter default privileges for role postgres in schema public grant select,insert,update,delete,truncate,trigger,references on tables to authenticated;
create table public.other_owner(id int);
grant trigger on public.other_owner to authenticated;
set role postgres;
do $$begin
for i in 1..502 loop
  execute format('create table public.qa_%s (id int)',i);
  execute format('alter table public.qa_%s enable row level security',i);
  execute format('grant all on table public.qa_%s to service_role',i);
  if i>483 then execute format('revoke truncate on table public.qa_%s from authenticated',i); end if;
end loop;end $$;
"""
check="""
select count(*),count(*) filter(where has_table_privilege('authenticated',oid,'TRUNCATE')),
count(*) filter(where has_table_privilege('authenticated',oid,'TRIGGER')),
count(*) filter(where has_table_privilege('authenticated',oid,'REFERENCES')),
count(*) filter(where has_table_privilege('authenticated',oid,'SELECT') and has_table_privilege('authenticated',oid,'INSERT') and has_table_privilege('authenticated',oid,'UPDATE') and has_table_privilege('authenticated',oid,'DELETE')),
count(*) filter(where has_table_privilege('service_role',oid,'TRUNCATE')),
count(*) filter(where relrowsecurity)
from pg_class where relnamespace='public'::regnamespace and relowner='postgres'::regrole and relkind='r';
"""
out=run("begin;"+seed+check+"savepoint trial;"+patch+check+"rollback to trial;"+check+patch+patch+check+"""
create table public.after_repair(id int);
select has_table_privilege('authenticated','public.after_repair','TRUNCATE,TRIGGER,REFERENCES'),
has_table_privilege('authenticated','public.after_repair','SELECT'),
has_table_privilege('authenticated','public.other_owner','TRIGGER'),
has_table_privilege('anon','public.after_repair','TRUNCATE,TRIGGER,REFERENCES');
rollback;""").splitlines()
before="502|483|502|502|502|502|502"
after="502|0|0|0|502|502|502"
assert out==[before,after,before,after,"f|t|t|f"],out
print('ACL proof: 502 synthetic tables, administrative grants removed, DML, RLS, service role and non-owned objects preserved, defaults and rollback passed')
