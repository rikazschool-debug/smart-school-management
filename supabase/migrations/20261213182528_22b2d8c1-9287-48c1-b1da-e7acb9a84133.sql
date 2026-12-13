do $$declare d text; begin
 d:=pg_get_functiondef('public._wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text)'::regprocedure); d:=replace(d,'c.revision<>_revision','c.revision is distinct from _revision'); d:=replace(d,'x not in (','x is null or x not in ('); d:=replace(d,$q$jsonb_build_object('connection',c.id$q$,$q$jsonb_build_object('id',gen_random_uuid(),'connection',c.id$q$); execute d;
 d:=pg_get_functiondef('public._wf_read_check(uuid,uuid,integer,text,text,text)'::regprocedure); d:=replace(d,'c.revision<>_revision','c.revision is distinct from _revision'); d:=replace(d,$q$if _action not in ($q$,$q$if _actor is null or _action is null or _resource is null or _revision is null or _action not in ($q$); execute d;
 d:=pg_get_functiondef('public._wf_secret(uuid)'::regprocedure); d:=replace(d,$q$jsonb_build_object('org_id'$q$,$q$jsonb_build_object('read_approval',c.read_approval,'token_generation',c.token_generation,'org_id'$q$); execute d;
 d:=pg_get_functiondef('public._wf_record_test(uuid,uuid,integer,boolean,text,text,jsonb)'::regprocedure); d:=replace(d,'c.id is null or c.revision<>_revision','c.id is null or c.status=''disabled'' or c.revision is distinct from _revision'); execute d;
 d:=pg_get_functiondef('public._wf_oauth_store(uuid,integer,jsonb)'::regprocedure); d:=replace(d,'c.id is null or c.revision<>_revision','c.id is null or c.status=''disabled'' or c.revision is distinct from _revision'); execute d;
end$$;
create or replace function public._wf_connection_security_reset() returns trigger language plpgsql set search_path=public as $$begin
 if new.status is distinct from old.status and (new.status='disabled' or old.status='disabled') and new.revision=old.revision then new.revision:=old.revision+1; end if;
 if new.revision is distinct from old.revision then new.read_approval:=null; new.refresh_lease:=null; new.refresh_lease_until:=null; new.token_generation:=old.token_generation+1; end if;
 if new.status='disabled' then new.read_approval:=null; end if;
 if new.oauth_refresh_cipher is distinct from old.oauth_refresh_cipher and new.token_generation=old.token_generation then new.token_generation:=old.token_generation+1; new.refresh_lease:=null; new.refresh_lease_until:=null; end if;
 return new;
end$$;
create or replace function public._wf_reference_page(_actor uuid,_connection uuid,_revision integer,_organization text,_approval_id uuid,_approval_resource text,_resource text,_rows jsonb,_checkpoint timestamptz) returns integer language plpgsql security definer set search_path=public as $$declare a jsonb; begin
 a:=_wf_read_check(_actor,_connection,_revision,_organization,_approval_resource,'sync');
 if _approval_id is null or (a->>'id')::uuid is distinct from _approval_id then raise exception 'approval_changed'; end if;
 return _wf_reference_sync_checked(_actor,_connection,_revision,_organization,_approval_resource,_resource,_rows,_checkpoint);
end$$;
revoke all on function public._wf_reference_sync(uuid,uuid,text,jsonb,timestamptz),public._wf_reference_sync_checked(uuid,uuid,integer,text,text,text,jsonb,timestamptz) from service_role;
create or replace function public._wf_webhook_receive_checked(_connection uuid,_revision integer,_event_id text,_organization_id text,_event_type text,_occurred_at timestamptz,_payload jsonb,_payload_hash text) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; begin
 select * into c from wf_connections where id=_connection for update;
 if c.id is null or c.status<>'connected' or c.revision is distinct from _revision or c.wafeq_organization_id is distinct from _organization_id then raise exception 'webhook_connection_changed'; end if;
 return _wf_webhook_receive(_connection,_event_id,_organization_id,_event_type,_occurred_at,_payload,_payload_hash);
end$$;
create or replace function public._wf_webhook_claim(_actor uuid,_connection uuid,_revision integer) returns uuid language plpgsql security definer set search_path=public as $$declare c wf_connections; l uuid; begin
 select * into c from wf_connections where id=_connection for update;
 perform _wf_read_check(_actor,_connection,_revision,c.wafeq_organization_id,'webhooks','manage');
 if c.status<>'connected' then raise exception 'verified_connection_required'; end if;
 if c.webhook_config ? 'lease' then raise exception 'webhook_setup_pending_or_unknown'; end if;
 l:=gen_random_uuid(); update wf_connections set webhook_config=webhook_config||jsonb_build_object('lease',l,'status','setting_up','startedAt',now()) where id=c.id; return l;
end$$;
create or replace function public._wf_webhook_finish(_actor uuid,_connection uuid,_revision integer,_lease uuid,_metadata jsonb,_secret text) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; safe jsonb; begin
 select * into c from wf_connections where id=_connection for update;
 perform _wf_connection_authorize(_actor,c.org_id,c.id,'manage');
 if c.status='disabled' or c.revision is distinct from _revision or c.webhook_config->>'lease' is distinct from _lease::text then raise exception 'webhook_setup_changed'; end if;
 safe:=jsonb_build_object('id',_metadata->>'id','url',_metadata->>'url','topics',coalesce(_metadata->'topics','[]'),'status',case when _secret is not null then 'configured' else 'manual_required' end,'lastSetupAt',now(),'reason',case when _secret is null then 'setup_not_verified' end);
 update wf_connections set webhook_config=safe,webhook_cipher=case when nullif(_secret,'') is not null then _wf_crypt(_secret) else webhook_cipher end,updated_at=now() where id=c.id;
 perform _wf_audit(c.org_id,c.id,_actor,'webhook.setup',null,safe,null);
end$$;
create or replace function public._wf_webhook_manual(_actor uuid,_org uuid,_connection uuid,_revision integer,_secret text) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 if c.revision is distinct from _revision or c.status='disabled' or _secret !~ '^whsec_[A-Za-z0-9+/=]+$' then raise exception 'invalid_webhook_settings'; end if;
 update wf_connections set webhook_cipher=_wf_crypt(_secret),webhook_config=(webhook_config-'lease')||jsonb_build_object('status','manual_configured','lastSetupAt',now()),revision=revision+1,updated_at=now() where id=c.id;
 perform _wf_audit(_org,c.id,_actor,'webhook.manual',null,jsonb_build_object('secret_saved',true),null);
end$$;
revoke all on function public._wf_reference_page(uuid,uuid,integer,text,uuid,text,text,jsonb,timestamptz),public._wf_webhook_receive_checked(uuid,integer,text,text,text,timestamptz,jsonb,text),public._wf_webhook_claim(uuid,uuid,integer),public._wf_webhook_finish(uuid,uuid,integer,uuid,jsonb,text),public._wf_webhook_manual(uuid,uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public._wf_reference_page(uuid,uuid,integer,text,uuid,text,text,jsonb,timestamptz),public._wf_webhook_receive_checked(uuid,integer,text,text,text,timestamptz,jsonb,text),public._wf_webhook_claim(uuid,uuid,integer),public._wf_webhook_finish(uuid,uuid,integer,uuid,jsonb,text),public._wf_webhook_manual(uuid,uuid,uuid,integer,text) to service_role;