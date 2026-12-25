-- VPS only. Extend neither the test exception nor the posting/worker/transaction ACL.
-- Keep the existing function identities (including grants), owner, locking and revision fences.
create or replace function public._wf_read_approve(_actor uuid,_org uuid,_connection uuid,_revision integer,_organization text,_resources text[],_expires_at timestamptz,_origin text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c public.wf_connections; a jsonb;
begin
  select * into c from public.wf_connections where id=_connection and org_id=_org for update;
  perform public._wf_connection_authorize(_actor,_org,_connection,'manage');
  if _actor is null or public._wf_owner(_org,_actor) is not true then raise exception 'مدير النظام فقط'; end if;
  if c.id is null or c.revision is distinct from _revision or c.environment is distinct from 'live' or c.status in ('disabled','archived') or c.financial_posting_enabled is true then raise exception 'read_connection_changed'; end if;
  if _expires_at is null or _expires_at<=clock_timestamp() or _expires_at>now()+interval '30 days 10 minutes'
    or _origin is distinct from 'https://app.kalmalki.com' then raise exception 'invalid_read_approval'; end if;
  if cardinality(_resources)=0 or _resources is null or exists(select 1 from unnest(_resources) x where x is null or x not in ('organizations','organization','branches','accounts','bankAccounts','paymentAccounts','costCenters','taxRates','customers','suppliers','items','financial_settings','invoices','payments','creditNotes','debitNotes','bills','expenses','purchaseOrders','journals','oauth')) then raise exception 'invalid_read_resources'; end if;
  if nullif(_organization,'') is null and exists(select 1 from unnest(_resources) x where x is null or x not in ('organizations','oauth')) then raise exception 'organization_required'; end if;
  if c.wafeq_organization_id is not null and nullif(_organization,'') is distinct from c.wafeq_organization_id then raise exception 'organization_changed'; end if;
  a:=jsonb_build_object('id',gen_random_uuid(),'connection',c.id,'revision',c.revision,'organization',nullif(_organization,''),'resources',to_jsonb(_resources),'expiresAt',_expires_at,'duration',case when _expires_at is null then 'until_revoked' else 'fixed' end,'origin',_origin,'approvedBy',_actor);
  update public.wf_connections set read_approval=a,updated_at=now() where id=c.id;
  perform public._wf_audit(_org,c.id,_actor,'read.approve',c.read_approval,a,null);
  return a;
end$$;

create or replace function public._wf_read_check(_actor uuid,_connection uuid,_revision integer,_organization text,_resource text,_action text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c public.wf_connections; a jsonb; live boolean;
begin
  select * into c from public.wf_connections where id=_connection for update;
  if c.id is null then raise exception 'read_connection_missing'; end if;
  perform public._wf_connection_authorize(_actor,c.org_id,c.id,_action);
  a:=c.read_approval;
  live:=case when a is null then false when a->>'duration'='until_revoked' then jsonb_typeof(a->'expiresAt')='null'
    else nullif(a->>'expiresAt','') is not null and (a->>'expiresAt')::timestamptz>clock_timestamp() end;
  if _action is null or _resource is null or _action not in ('manage','sync') or c.environment is distinct from 'live'
    or c.financial_posting_enabled is true or a->>'origin' is distinct from 'https://app.kalmalki.com'
    or a->>'duration' is distinct from 'fixed' or a->>'connection' is distinct from c.id::text
    or public._wf_owner(c.org_id,(a->>'approvedBy')::uuid) is not true
    or public._wf_owner(c.org_id,_actor) is not true
    or _resource='webhooks' or c.status in ('disabled','archived') or c.revision is distinct from _revision or (a->>'revision')::integer is distinct from c.revision or live is not true or (a->'resources' ? _resource) is not true then raise exception 'read_approval_required'; end if;
  if nullif(a->>'organization','') is null then
    if _resource not in ('organizations','oauth') or nullif(_organization,'') is not null then raise exception 'organization_read_unapproved'; end if;
  elsif nullif(_organization,'') is distinct from a->>'organization' or (c.wafeq_organization_id is not null and c.wafeq_organization_id is distinct from a->>'organization') then raise exception 'organization_read_changed'; end if;
  return a;
end$$;


-- A change of credentials invalidates the previous OAuth pair. Token refresh itself does not.
create function public._wf_live_identity_guard() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  if new.environment is distinct from old.environment or new.org_id is distinct from old.org_id
    or new.auth_method is distinct from old.auth_method then raise exception 'wafeq_identity_changed'; end if;
  if new.oauth_client_id is distinct from old.oauth_client_id or new.oauth_client_secret_cipher is distinct from old.oauth_client_secret_cipher then
    new.oauth_access_cipher:=null; new.oauth_refresh_cipher:=null; new.token_expires_at:=null;
    new.refresh_expires_at:=null; new.scopes:='{}'; new.read_approval:=null;
    new.sync_enabled:=false;
  end if;
  return new;
end $$;
revoke all on function public._wf_live_identity_guard() from public,anon,authenticated;
create trigger wf_live_identity_guard before update on public.wf_connections for each row
when(old.environment='live') execute function public._wf_live_identity_guard();
