create or replace function public._wf_event_read_finish_fenced(_actor uuid,_org uuid,_connection uuid,_revision integer,_approval_id uuid,_resource text,_event_id text,_matched boolean,_attempt integer) returns void language plpgsql security definer set search_path=public as $$declare e wf_webhook_events; begin
 select * into e from wf_webhook_events where connection_id=_connection and event_id=_event_id for update;
 if e.id is null or _attempt is null or e.attempts<>_attempt or e.state<>'reading' or e.processed_at<now()-interval '10 minutes' then raise exception 'event_claim_changed'; end if;
 perform _wf_event_read_finish(_actor,_org,_connection,_revision,_approval_id,_resource,_event_id,_matched);
end$$;
revoke all on function public._wf_event_read_finish_fenced(uuid,uuid,uuid,integer,uuid,text,text,boolean,integer) from public,anon,authenticated;
grant execute on function public._wf_event_read_finish_fenced(uuid,uuid,uuid,integer,uuid,text,text,boolean,integer) to service_role;
do $$declare d text; begin
 d:=pg_get_functiondef('public._wf_event_claim(uuid,uuid,uuid,integer,uuid)'::regprocedure);
 d:=replace(d,$q$state in('received','needs_review')$q$,$q$state='received'$q$);
 d:=replace(d,$q$'payload',e.payload)$q$,$q$'payload',e.payload,'attempt',e.attempts+1)$q$); execute d;
 d:=pg_get_functiondef('public._wf_sync_finish(uuid,uuid,boolean,text)'::regprocedure);
 d:=replace(d,$q$case when attempts>=8 then null else now()+make_interval(secs=>least(3600,60*attempts)) end$q$,$q$case when attempts>=8 then 'infinity'::timestamptz else now()+make_interval(secs=>least(3600,60*attempts)) end$q$); execute d;
end$$;