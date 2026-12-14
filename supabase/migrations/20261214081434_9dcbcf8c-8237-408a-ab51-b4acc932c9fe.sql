create or replace function public._wf_oauth_begin(_actor uuid,_connection uuid,_state_hash text,_verifier text)
returns void language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections;
begin
  select * into c from public.wf_connections where id=_connection;
  perform public._wf_connection_authorize(_actor,c.org_id,_connection,'manage');
  if c.auth_method<>'oauth' then raise exception 'ليس اتصال OAuth'; end if;
  insert into public.wf_oauth_states(state_hash,connection_id,verifier_cipher,expires_at,actor,connection_revision)
  values(_state_hash,_connection,public._wf_crypt(_verifier),now()+interval '10 minutes',_actor,c.revision);
  perform public._wf_audit(c.org_id,c.id,_actor,'oauth.begin',null,jsonb_build_object('expires_in',600,'revision',c.revision),null);
end
$$;
