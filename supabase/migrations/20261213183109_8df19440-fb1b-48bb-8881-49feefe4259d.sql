do $$declare d text; begin
 d:=pg_get_functiondef('public._wf_refresh_claim(uuid,uuid,integer,bigint)'::regprocedure);d:=replace(d,'c.token_generation<>_generation','c.token_generation is distinct from _generation');execute d;
 d:=pg_get_functiondef('public._wf_refresh_finish(uuid,uuid,integer,bigint,uuid,jsonb)'::regprocedure);d:=replace(d,'c.token_generation<>_generation','c.token_generation is distinct from _generation');d:=replace(d,'if c.auth_method','if _lease is null or c.refresh_lease is null or c.refresh_lease_until is null or c.auth_method');execute d;
 d:=pg_get_functiondef('public._wf_fin_claim(uuid,uuid,uuid,uuid)'::regprocedure);d:=replace(d,'if o.id is null','if o.attempts>=5 or o.id is null');execute d;
end$$;
create or replace function public._wf_webhook_test_record(_actor uuid,_org uuid,_connection uuid,_revision integer,_accepted boolean) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 if c.revision is distinct from _revision or c.status='disabled' then raise exception 'webhook_test_changed'; end if;
 update wf_connections set webhook_config=webhook_config||jsonb_build_object('lastTestAt',now(),'lastTestRequested',_accepted,'delivery_verified',false) where id=c.id;
 perform _wf_audit(_org,c.id,_actor,'webhook.test_requested',null,jsonb_build_object('accepted',_accepted,'delivery_verified',false),null);
end$$;
revoke all on function public._wf_webhook_test_record(uuid,uuid,uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public._wf_webhook_test_record(uuid,uuid,uuid,integer,boolean) to service_role;