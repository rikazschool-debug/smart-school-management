do $$ declare d text; old text; begin
 d:=pg_get_functiondef('private._sanad_academic_state(text,jsonb,uuid,uuid)'::regprocedure);
 old:='if not _test_org_is_synthetic(org) or not exists(select 1 from test_sandbox_orgs where org_id=org and retired_at is null) then';
 if position(old in d)=0 then raise exception 'expected_sandbox_guard_missing'; end if;
 execute replace(d,old,'if exists(select 1 from wf_connections where org_id=org) or not _test_org_is_synthetic(org) or not exists(select 1 from test_sandbox_orgs where org_id=org and retired_at is null) then');
end $$;