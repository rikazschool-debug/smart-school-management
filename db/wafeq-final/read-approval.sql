-- Owner-only read approval durations. Existing approvals and all financial/posting controls stay unchanged.
create or replace function public._wf_read_approve(_actor uuid,_org uuid,_connection uuid,_revision integer,_organization text,_resources text[],_expires_at timestamptz,_origin text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c public.wf_connections; a jsonb;
begin
  select * into c from public.wf_connections where id=_connection and org_id=_org for update;
  perform public._wf_connection_authorize(_actor,_org,_connection,'manage');
  if not public._wf_owner(_org,_actor) then raise exception 'مدير النظام فقط'; end if;
  if c.id is null or c.revision is distinct from _revision or c.environment<>'demo' or c.status='disabled' then raise exception 'read_connection_changed'; end if;
  if (_expires_at is not null and (_expires_at<=now() or _expires_at>now()+interval '365 days 10 minutes'))
    or (_origin !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$' and _origin<>'http://localhost:8080') then raise exception 'invalid_read_approval'; end if;
  if cardinality(_resources)=0 or _resources is null or exists(select 1 from unnest(_resources) x where x is null or x not in ('organizations','organization','branches','accounts','bankAccounts','paymentAccounts','costCenters','taxRates','customers','suppliers','items','financial_settings','invoices','payments','creditNotes','debitNotes','bills','expenses','purchaseOrders','journals','oauth','webhooks')) then raise exception 'invalid_read_resources'; end if;
  if nullif(_organization,'') is null and exists(select 1 from unnest(_resources) x where x is null or x not in ('organizations','oauth')) then raise exception 'organization_required'; end if;
  if c.wafeq_organization_id is not null and nullif(_organization,'') is distinct from c.wafeq_organization_id then raise exception 'organization_changed'; end if;
  a:=jsonb_build_object('id',gen_random_uuid(),'connection',c.id,'revision',c.revision,'organization',nullif(_organization,''),'resources',to_jsonb(_resources),'expiresAt',_expires_at,'duration',case when _expires_at is null then 'until_revoked' else 'fixed' end,'origin',_origin,'approvedBy',_actor);
  update public.wf_connections set read_approval=a,updated_at=now() where id=c.id;
  perform public._wf_audit(_org,c.id,_actor,'read.approve',c.read_approval,a,null);
  return a;
end$$;

create or replace function public._wf_read_revoke(_actor uuid,_org uuid,_connection uuid)
returns void language plpgsql security definer set search_path=public as $$
declare c public.wf_connections;
begin
  select * into c from public.wf_connections where id=_connection and org_id=_org for update;
  perform public._wf_connection_authorize(_actor,_org,_connection,'manage');
  if not public._wf_owner(_org,_actor) then raise exception 'مدير النظام فقط'; end if;
  update public.wf_connections set read_approval=null,updated_at=now() where id=c.id;
  perform public._wf_audit(_org,_connection,_actor,'read.revoke',c.read_approval,null,null);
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
  if _action is null or _resource is null or _action not in ('manage','sync') or c.environment is distinct from 'demo' or c.status in ('disabled','archived') or c.revision is distinct from _revision or (a->>'revision')::integer is distinct from c.revision or live is not true or (a->'resources' ? _resource) is not true then raise exception 'read_approval_required'; end if;
  if nullif(a->>'organization','') is null then
    if _resource not in ('organizations','oauth') or nullif(_organization,'') is not null then raise exception 'organization_read_unapproved'; end if;
  elsif nullif(_organization,'') is distinct from a->>'organization' or (c.wafeq_organization_id is not null and c.wafeq_organization_id is distinct from a->>'organization') then raise exception 'organization_read_changed'; end if;
  return a;
end$$;

-- Server scheduler: ten-minute reads, 7-day/24-hour/expiry alerts; no alerts for until-revoked approvals.
create or replace function public._wf_sync_schedule() returns integer language plpgsql security definer set search_path=public as $$
declare c public.wf_connections; n integer:=0; owner uuid; expires timestamptz; indefinite boolean;
begin
  for c in select * from public.wf_connections where sync_enabled and status='connected' and read_approval is not null loop
    expires:=nullif(c.read_approval->>'expiresAt','')::timestamptz;
    indefinite:=c.read_approval->>'duration'='until_revoked' and jsonb_typeof(c.read_approval->'expiresAt')='null';
    if indefinite or expires>now() then
      if not exists(select 1 from public.wf_sync_queue q where q.connection_id=c.id and (q.last_success_at>now()-interval '10 minutes' or q.next_attempt_at>now() or q.lease_until>now())) then
        if public._wf_sync_request(c.id,'periodic') then n:=n+1; end if;
      end if;
    end if;
    if not indefinite and expires is not null then
      for owner in select m.user_id from public.memberships m where m.org_id=c.org_id and m.role='org_owner' and m.is_active loop
        if expires>now() and expires<=now()+interval '7 days' then
          perform public._notify(owner,null,'wafeq','تصريح قراءة وافق ينتهي خلال 7 أيام','راجع التصريح أو جدّده حتى تستمر المزامنة التلقائية.','/app/integrations?tab=services&svc=wafeq&wf_tab=connection','wf-approval-exp-7d-'||c.id||'-'||(c.read_approval->>'id'));
        end if;
        if expires>now() and expires<=now()+interval '24 hours' then
          perform public._notify(owner,null,'wafeq','تصريح قراءة وافق ينتهي خلال 24 ساعة','جدّد تصريح القراءة حتى تستمر المزامنة التلقائية.','/app/integrations?tab=services&svc=wafeq&wf_tab=connection','wf-approval-exp-24h-'||c.id||'-'||(c.read_approval->>'id'));
        end if;
        if expires<=now() then
          perform public._notify(owner,null,'wafeq','انتهى تصريح قراءة وافق','توقفت المزامنة التلقائية حتى يمنح مدير النظام تصريح قراءة جديدًا.','/app/integrations?tab=services&svc=wafeq&wf_tab=connection','wf-approval-expired-'||c.id||'-'||(c.read_approval->>'id'));
        end if;
      end loop;
    end if;
  end loop;
  return n;
end$$;

create or replace function public._wf_sync_monitor(_actor uuid,_org uuid,_connection uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare c public.wf_connections; q public.wf_sync_queue;
begin
  perform public._wf_guard(_org,_actor,'manage');
  select * into c from public.wf_connections where id=_connection and org_id=_org;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  select * into q from public.wf_sync_queue where connection_id=_connection;
  return jsonb_build_object('sync_enabled',c.sync_enabled,'approval_expires_at',c.read_approval->>'expiresAt','approval_duration',c.read_approval->>'duration','last_success_at',(select max(finished_at) from public.wf_sync_runs where connection_id=c.id and ok),
    'next_attempt_at',case when not c.sync_enabled or q.connection_id is null then null else q.next_attempt_at end,'queue_error',q.last_error,'attempts',coalesce(q.attempts,0),
    'runs',coalesce((select jsonb_agg(to_jsonb(x)-'org_id') from (select * from public.wf_sync_runs where connection_id=c.id order by started_at desc limit 10) x),'[]'),
    'removed',(select count(*) from public.wf_reference where connection_id=c.id and removed_at is not null));
end$$;

revoke all on function public._wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text),public._wf_read_revoke(uuid,uuid,uuid),public._wf_read_check(uuid,uuid,integer,text,text,text),public._wf_sync_schedule(),public._wf_sync_monitor(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public._wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text),public._wf_read_revoke(uuid,uuid,uuid),public._wf_read_check(uuid,uuid,integer,text,text,text),public._wf_sync_schedule(),public._wf_sync_monitor(uuid,uuid,uuid) to service_role;
