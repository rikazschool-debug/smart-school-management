create or replace function public._wf_record_test_checked(_actor uuid,_connection uuid,_revision integer,_approval_id uuid,_ok boolean,_state text,_error text,_organization jsonb default null) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; a jsonb; begin
 select * into c from wf_connections where id=_connection for update;
 a:=_wf_read_check(_actor,_connection,_revision,coalesce(c.read_approval->>'organization',''),'organizations','manage');
 if _approval_id is null or a->>'id' is distinct from _approval_id::text then raise exception 'test_approval_changed'; end if;
 if _ok and (nullif(a->>'organization','') is null or _organization->>'id' is distinct from a->>'organization') then raise exception 'test_organization_unapproved'; end if;
 if _ok and c.wafeq_organization_id is not null and c.wafeq_organization_id is distinct from _organization->>'id' then raise exception 'established_organization_changed'; end if;
 perform _wf_record_test(_actor,_connection,_revision,_ok,_state,_error,_organization);
end$$;
revoke all on function public._wf_record_test_checked(uuid,uuid,integer,uuid,boolean,text,text,jsonb) from public,anon,authenticated;
grant execute on function public._wf_record_test_checked(uuid,uuid,integer,uuid,boolean,text,text,jsonb) to service_role;
create or replace function public._wf_refresh_finish(_actor uuid,_connection uuid,_revision integer,_generation bigint,_lease uuid,_tokens jsonb) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; begin
 select * into c from wf_connections where id=_connection for update;
 perform _wf_read_check(_actor,_connection,_revision,coalesce(c.read_approval->>'organization',''),'oauth','manage');
 if _lease is null or _generation is null or c.refresh_lease is null or c.refresh_lease_until is null or c.auth_method<>'oauth' or c.token_generation is distinct from _generation or c.refresh_lease is distinct from _lease or c.refresh_lease_until<clock_timestamp() or nullif(_tokens->>'access_token','') is null or nullif(_tokens->>'refresh_token','') is null then raise exception 'oauth_stale_completion'; end if;
 update wf_connections set oauth_access_cipher=_wf_crypt(_tokens->>'access_token'),oauth_refresh_cipher=_wf_crypt(_tokens->>'refresh_token'),token_generation=token_generation+1,refresh_lease=null,refresh_lease_until=null,token_expires_at=now()+make_interval(secs=>least(86400,greatest(1,coalesce((_tokens->>'expires_in')::int,3600)))),updated_at=now() where id=c.id;
 perform _wf_audit(c.org_id,c.id,_actor,'oauth.refresh',null,jsonb_build_object('generation',c.token_generation+1),null);
end$$;