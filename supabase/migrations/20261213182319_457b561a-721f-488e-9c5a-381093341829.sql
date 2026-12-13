alter table public.wf_connections add column read_approval jsonb, add column token_generation bigint not null default 0, add column refresh_lease uuid, add column refresh_lease_until timestamptz, add column webhook_config jsonb not null default '{}';
create or replace function public.wf_read_approve(_org uuid,_connection uuid,_revision integer,_organization text,_resources text[],_expires_at timestamptz,_origin text) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; a jsonb; begin
 select * into c from wf_connections where id=_connection and org_id=_org for update;
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'manage');
 if c.id is null or c.revision<>_revision or c.environment<>'demo' or c.status='disabled' then raise exception 'read_connection_changed'; end if;
 if _expires_at<=now() or _expires_at>now()+interval '24 hours' or _origin !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$' then raise exception 'invalid_read_approval'; end if;
 if cardinality(_resources)=0 or _resources is null or exists(select 1 from unnest(_resources) x where x not in ('organizations','organization','branches','accounts','bankAccounts','paymentAccounts','costCenters','taxRates','customers','suppliers','items','financial_settings','invoices','payments','creditNotes','debitNotes','bills','expenses','purchaseOrders','journals','oauth','webhooks')) then raise exception 'invalid_read_resources'; end if;
 if nullif(_organization,'') is null and exists(select 1 from unnest(_resources) x where x not in ('organizations','oauth')) then raise exception 'organization_required'; end if;
 if c.wafeq_organization_id is not null and nullif(_organization,'') is distinct from c.wafeq_organization_id then raise exception 'organization_changed'; end if;
 a:=jsonb_build_object('connection',c.id,'revision',c.revision,'organization',nullif(_organization,''),'resources',to_jsonb(_resources),'expiresAt',_expires_at,'origin',_origin,'approvedBy',auth.uid());
 update wf_connections set read_approval=a,updated_at=now() where id=c.id;
 perform _wf_audit(_org,c.id,auth.uid(),'read.approve',null,a,null); return a;
end$$;
create or replace function public.wf_read_revoke(_org uuid,_connection uuid) returns void language plpgsql security definer set search_path=public as $$begin
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'manage'); perform 1 from wf_connections where id=_connection for update;
 update wf_connections set read_approval=null,updated_at=now() where id=_connection;
 perform _wf_audit(_org,_connection,auth.uid(),'read.revoke',null,null,null);
end$$;
create or replace function public._wf_read_check(_actor uuid,_connection uuid,_revision integer,_organization text,_resource text,_action text) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; a jsonb; begin
 select * into c from wf_connections where id=_connection for update;
 if c.id is null then raise exception 'read_connection_missing'; end if;
 perform _wf_connection_authorize(_actor,c.org_id,c.id,_action);
 a:=c.read_approval;
 if _action not in ('manage','sync') or c.environment<>'demo' or c.status='disabled' or c.revision<>_revision or a is null or (a->>'revision')::integer<>c.revision or (a->>'expiresAt')::timestamptz<=clock_timestamp() or not (a->'resources' ? _resource) then raise exception 'read_approval_required'; end if;
 if nullif(a->>'organization','') is null then
  if _resource not in ('organizations','oauth') or nullif(_organization,'') is not null then raise exception 'organization_read_unapproved'; end if;
 elsif nullif(_organization,'') is distinct from a->>'organization' or (c.wafeq_organization_id is not null and c.wafeq_organization_id is distinct from a->>'organization') then raise exception 'organization_read_changed'; end if;
 return a;
end$$;
create or replace function public._wf_reference_sync_checked(_actor uuid,_connection uuid,_revision integer,_organization text,_approval_resource text,_resource text,_rows jsonb,_checkpoint timestamptz) returns integer language plpgsql security definer set search_path=public as $$declare c wf_connections; r jsonb; expected text; begin
 perform _wf_read_check(_actor,_connection,_revision,_organization,_approval_resource,'sync');
 select * into c from wf_connections where id=_connection;
 if c.status<>'connected' or c.wafeq_organization_id is distinct from _organization then raise exception 'verified_organization_required'; end if;
 expected:=case _approval_resource when 'organization' then 'organizations' when 'bankAccounts' then 'bank_accounts' when 'paymentAccounts' then 'payment_accounts' when 'costCenters' then 'cost_centers' when 'taxRates' then 'tax_rates' when 'creditNotes' then 'credit_notes' when 'debitNotes' then 'debit_notes' when 'purchaseOrders' then 'purchase_orders' when 'journals' then 'manual_journals' else _approval_resource end;
 if expected is distinct from _resource or jsonb_typeof(_rows)<>'array' or jsonb_array_length(_rows)>1000 then raise exception 'invalid_reference_page'; end if;
 for r in select value from jsonb_array_elements(_rows) loop
  if (r ? 'organization_id' and r->>'organization_id' is distinct from _organization) or (_resource='organizations' and r->>'id' is distinct from _organization) then raise exception 'cross_organization_reference'; end if;
 end loop;
 return _wf_reference_sync(_actor,_connection,_resource,_rows,_checkpoint);
end$$;
create or replace function public._wf_webhook_context(_connection uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare c wf_connections; begin
 select c0.* into c from wf_connections c0 join organizations o on o.id=c0.org_id where c0.id=_connection and c0.environment='demo' and c0.status='connected' and c0.wafeq_organization_id is not null and o.is_active and section_enabled(c0.org_id,'wafeq');
 if c.id is null or c.webhook_cipher is null then raise exception 'webhook_unavailable'; end if;
 return jsonb_build_object('signing_secret',_wf_decrypt(c.webhook_cipher),'revision',c.revision,'organization',c.wafeq_organization_id);
end$$;
create or replace function public._wf_refresh_claim(_actor uuid,_connection uuid,_revision integer,_generation bigint) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; l uuid; begin
 select * into c from wf_connections where id=_connection for update;
 perform _wf_read_check(_actor,_connection,_revision,coalesce(c.read_approval->>'organization',''),'oauth','manage');
 if c.auth_method<>'oauth' or c.token_generation<>_generation then raise exception 'oauth_generation_changed'; end if;
 -- An expired claim is ambiguous: a rotating refresh token may already have been consumed. Never automatically reclaim it.
 if c.refresh_lease is not null then raise exception 'oauth_refresh_in_progress_or_unknown'; end if;
 l:=gen_random_uuid(); update wf_connections set refresh_lease=l,refresh_lease_until=now()+interval '30 seconds' where id=c.id;
 return jsonb_build_object('lease',l,'generation',c.token_generation);
end$$;
create or replace function public._wf_refresh_finish(_actor uuid,_connection uuid,_revision integer,_generation bigint,_lease uuid,_tokens jsonb) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; begin
 select * into c from wf_connections where id=_connection for update;
 perform _wf_read_check(_actor,_connection,_revision,coalesce(c.read_approval->>'organization',''),'oauth','manage');
 if c.auth_method<>'oauth' or c.token_generation<>_generation or c.refresh_lease is distinct from _lease or c.refresh_lease_until<clock_timestamp() or nullif(_tokens->>'access_token','') is null or nullif(_tokens->>'refresh_token','') is null then raise exception 'oauth_stale_completion'; end if;
 update wf_connections set oauth_access_cipher=_wf_crypt(_tokens->>'access_token'),oauth_refresh_cipher=_wf_crypt(_tokens->>'refresh_token'),token_generation=token_generation+1,refresh_lease=null,refresh_lease_until=null,token_expires_at=now()+make_interval(secs=>least(86400,greatest(1,coalesce((_tokens->>'expires_in')::int,3600)))),updated_at=now() where id=c.id;
 perform _wf_audit(c.org_id,c.id,_actor,'oauth.refresh',null,jsonb_build_object('generation',c.token_generation+1),null);
end$$;
create or replace function public._wf_connection_security_reset() returns trigger language plpgsql set search_path=public as $$begin
 if new.revision is distinct from old.revision then new.read_approval:=null; new.refresh_lease:=null; new.refresh_lease_until:=null; new.token_generation:=old.token_generation+1; end if;
 if new.status='disabled' then new.read_approval:=null; end if;
 if new.oauth_refresh_cipher is distinct from old.oauth_refresh_cipher and new.token_generation=old.token_generation then new.token_generation:=old.token_generation+1; new.refresh_lease:=null; new.refresh_lease_until:=null; end if;
 return new;
end$$;
create trigger wf_connection_security_reset before update on public.wf_connections for each row execute function public._wf_connection_security_reset();
create or replace function public.wf_connection_security(_org uuid,_connection uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare c wf_connections; begin
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'manage'); select * into c from wf_connections where id=_connection;
 return jsonb_build_object('read_approval',c.read_approval,'webhook',c.webhook_config,'signing_secret_saved',c.webhook_cipher is not null,'token_generation',c.token_generation,'refresh_pending',c.refresh_lease is not null);
end$$;
revoke all on function public.wf_read_approve(uuid,uuid,integer,text,text[],timestamptz,text),public.wf_read_revoke(uuid,uuid),public.wf_connection_security(uuid,uuid) from public,anon;
grant execute on function public.wf_read_approve(uuid,uuid,integer,text,text[],timestamptz,text),public.wf_read_revoke(uuid,uuid),public.wf_connection_security(uuid,uuid) to authenticated;
revoke all on function public._wf_read_check(uuid,uuid,integer,text,text,text),public._wf_reference_sync_checked(uuid,uuid,integer,text,text,text,jsonb,timestamptz),public._wf_webhook_context(uuid),public._wf_refresh_claim(uuid,uuid,integer,bigint),public._wf_refresh_finish(uuid,uuid,integer,bigint,uuid,jsonb),public._wf_connection_security_reset() from public,anon,authenticated;
grant execute on function public._wf_read_check(uuid,uuid,integer,text,text,text),public._wf_reference_sync_checked(uuid,uuid,integer,text,text,text,jsonb,timestamptz),public._wf_webhook_context(uuid),public._wf_refresh_claim(uuid,uuid,integer,bigint),public._wf_refresh_finish(uuid,uuid,integer,bigint,uuid,jsonb) to service_role;