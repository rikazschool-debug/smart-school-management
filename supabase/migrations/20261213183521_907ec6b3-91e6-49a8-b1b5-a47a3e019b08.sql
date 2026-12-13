do $$declare d text; begin
 d:=pg_get_functiondef('public._wf_oauth_consume(text)'::regprocedure);d:=replace(d,$q$jsonb_build_object('connection_id',c.id$q$,$q$jsonb_build_object('actor',s.actor,'generation',c.token_generation,'approval_id',c.read_approval->>'id','connection_id',c.id$q$);execute d;
end$$;
create or replace function public._wf_oauth_complete(_actor uuid,_connection uuid,_revision integer,_generation bigint,_approval_id uuid,_tokens jsonb) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; a jsonb; begin
 select * into c from wf_connections where id=_connection for update;
 a:=_wf_read_check(_actor,_connection,_revision,coalesce(c.read_approval->>'organization',''),'oauth','manage');
 if _generation is null or c.token_generation is distinct from _generation or _approval_id is null or a->>'id' is distinct from _approval_id::text or c.refresh_lease is not null then raise exception 'oauth_completion_changed'; end if;
 perform _wf_oauth_store(_connection,_revision,_tokens);
end$$;
revoke all on function public._wf_oauth_store(uuid,integer,jsonb) from service_role;
revoke all on function public._wf_oauth_complete(uuid,uuid,integer,bigint,uuid,jsonb) from public,anon,authenticated;
grant execute on function public._wf_oauth_complete(uuid,uuid,integer,bigint,uuid,jsonb) to service_role;
alter table public.wf_mappings add column approved_by uuid,add column approved_at timestamptz;
create or replace function public._wf_mapping_approval_stamp() returns trigger language plpgsql set search_path=public as $$begin
 if new.approved then
  if tg_op='INSERT' or old.approved is distinct from true or new.value is distinct from old.value then new.approved_by:=auth.uid();new.approved_at:=clock_timestamp(); end if;
 else new.approved_by:=null;new.approved_at:=null;end if;
 return new;
end$$;
create trigger wf_mapping_approval_stamp before insert or update on public.wf_mappings for each row execute function public._wf_mapping_approval_stamp();
revoke all on function public._wf_mapping_approval_stamp() from public,anon,authenticated;