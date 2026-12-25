-- VPS only. No connection, credential, approval, school or job is created or enabled.
-- A new owner authorization is required after reconfiguration. This migration does not replay the queue.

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
    or (c.financial_posting_enabled and (c.last_test_ok is not true or c.status <> 'connected' or cardinality(c.posting_year_ids)=0)) or a->>'origin' is distinct from 'https://app.kalmalki.com'
    or a->>'duration' is distinct from 'fixed' or a->>'connection' is distinct from c.id::text
    or public._wf_owner(c.org_id,(a->>'approvedBy')::uuid) is not true
    or public._wf_owner(c.org_id,_actor) is not true
    or _resource='webhooks' or c.status in ('disabled','archived') or c.revision is distinct from _revision or (a->>'revision')::integer is distinct from c.revision or live is not true or (a->'resources' ? _resource) is not true then raise exception 'read_approval_required'; end if;
  if nullif(a->>'organization','') is null then
    if _resource not in ('organizations','oauth') or nullif(_organization,'') is not null then raise exception 'organization_read_unapproved'; end if;
  elsif nullif(_organization,'') is distinct from a->>'organization' or (c.wafeq_organization_id is not null and c.wafeq_organization_id is distinct from a->>'organization') then raise exception 'organization_read_changed'; end if;
  return a;
end$$;

create or replace function public._wf_live_sync_check(_actor uuid,_connection uuid,_revision integer,_approval uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare c public.wf_connections; a jsonb;
begin
  select * into c from public.wf_connections where id=_connection for update;
  if c.sync_enabled is not true or c.status is distinct from 'connected' or c.last_test_ok is not true or c.archived_at is not null or c.wafeq_organization_id is null then
    raise exception 'automatic_sync_disabled';
  end if;
  a:=public._wf_read_check(_actor,_connection,_revision,c.wafeq_organization_id,'organization','manage');
  if (a->>'id')::uuid is distinct from _approval or (a->>'approvedBy')::uuid is distinct from _actor then raise exception 'sync_approval_changed'; end if;
  return true;
end$$;
revoke all on function public._wf_live_sync_check(uuid,uuid,integer,uuid) from public,anon,authenticated;
grant execute on function public._wf_live_sync_check(uuid,uuid,integer,uuid) to service_role;

create or replace function public._wf_sync_set_enabled(_actor uuid, _org uuid, _connection uuid, _enabled boolean)
returns void language plpgsql security definer set search_path=public as $$
declare c wf_connections; begin
 perform _wf_guard(_org,_actor,'manage');
 if not _wf_owner(_org,_actor) then raise exception 'مدير النظام فقط'; end if;
 select * into c from wf_connections where id=_connection and org_id=_org for update; if c.id is null then raise exception 'الاتصال غير موجود'; end if;
 if _enabled and (c.status<>'connected' or c.archived_at is not null) then raise exception 'الاتصال غير متصل'; end if;
 update wf_connections set sync_enabled=_enabled,updated_at=now() where id=c.id;
 if _enabled then
    perform public._wf_live_sync_check(_actor,c.id,c.revision,(c.read_approval->>'id')::uuid);
    if public._wf_sync_request(c.id,'enabled') is not true then raise exception 'sync_request_failed'; end if;
  end if;
  if not _enabled then delete from wf_sync_queue where connection_id=c.id and (lease_until is null or lease_until<now()); end if;
 perform _wf_audit(_org,c.id,_actor,case when _enabled then 'sync.enable' else 'sync.disable' end,jsonb_build_object('sync_enabled',c.sync_enabled),jsonb_build_object('sync_enabled',_enabled),null);
end$$;

create or replace function public._wf_sync_claim()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  q public.wf_sync_queue;
  c public.wf_connections;
  a jsonb;
  l uuid;
  resources text[];
begin
  for q in
    select q0.*
    from public.wf_sync_queue q0
    join public.wf_connections c0 on c0.id=q0.connection_id
    where q0.next_attempt_at<=now()
      and q0.attempts<8
      and (q0.lease_until is null or q0.lease_until<now())
      and c0.status='connected' and c0.sync_enabled and c0.environment='live' and c0.last_test_ok and c0.archived_at is null
    order by q0.requested_at
    for update of q0 skip locked
  loop
    select * into c from public.wf_connections where id=q.connection_id for update;
    begin
      perform public._wf_live_sync_check((c.read_approval->>'approvedBy')::uuid,c.id,c.revision,(c.read_approval->>'id')::uuid);
      a:=public._wf_read_check((c.read_approval->>'approvedBy')::uuid,c.id,c.revision,c.wafeq_organization_id,'organization','manage');
    exception when others then
      update public.wf_sync_queue
      set lease=null,
          lease_until=null,
          attempts=least(8,attempts+1),
          last_error='read_authority_unavailable',
          next_attempt_at=case when attempts+1>=8 then 'infinity'::timestamptz else now()+make_interval(secs=>least(3600,60*(attempts+1))) end
      where connection_id=q.connection_id;
      continue;
    end;
    select coalesce(array_agg(x),'{}') into resources
    from jsonb_array_elements_text(a->'resources') x
    where x in ('organization','branches','accounts','bankAccounts','paymentAccounts','costCenters','taxRates','customers','suppliers','items','financial_settings','invoices','payments','creditNotes','debitNotes','bills','expenses','purchaseOrders','journals');
    l:=gen_random_uuid();
    update public.wf_sync_queue
    set lease=l,lease_until=now()+interval '2 minutes',attempts=attempts+1,last_run_at=now(),actor=(a->>'approvedBy')::uuid
    where connection_id=q.connection_id;
    return jsonb_build_object('connection',c.id,'org',c.org_id,'actor',(a->>'approvedBy')::uuid,'revision',c.revision,'approval',a->>'id','resources',to_jsonb(resources),'lease',l,'attempts',q.attempts+1);
  end loop;
  return null;
end
$function$;

create or replace function public._wf_posting_guard()
returns trigger language plpgsql set search_path to 'public' as $$
declare eligible boolean;
begin
  if tg_op = 'INSERT' then
    if new.financial_posting_enabled or cardinality(new.posting_year_ids) > 0 then
      raise exception 'posting_owner_switch_required' using errcode = '42501';
    end if;
    return new;
  end if;
  eligible := new.environment = 'live' and new.last_test_ok is true
    and new.revision = old.revision and new.read_approval is not null
    and new.read_approval is not distinct from old.read_approval
    and new.wafeq_organization_id is not distinct from old.wafeq_organization_id
    and new.api_key_cipher is not distinct from old.api_key_cipher
    and (new.auth_method='api_key' or new.scopes @> array['invoices.write','payments.write']::text[]) and new.status = 'connected' and new.archived_at is null and new.wafeq_organization_id is not null;
  if new.revision is distinct from old.revision or new.read_approval is distinct from old.read_approval
    or new.status<>'connected' or new.wafeq_organization_id is distinct from old.wafeq_organization_id
    or new.last_test_ok is not true then new.sync_enabled:=false; end if;
  if new.financial_posting_enabled is distinct from old.financial_posting_enabled or new.posting_year_ids is distinct from old.posting_year_ids then
    if coalesce(current_setting('rikaz.wf_posting', true), '') <> '1' then
      raise exception 'posting_owner_switch_required' using errcode = '42501';
    end if;
    if new.financial_posting_enabled and (eligible is not true or cardinality(new.posting_year_ids) = 0) then
      raise exception 'posting_connection_not_eligible';
    end if;
    if not new.financial_posting_enabled then new.posting_year_ids := '{}'; end if;
  elsif new.financial_posting_enabled and eligible is not true then
    -- the connection left its approved state: sending closes itself
    new.financial_posting_enabled := false; new.posting_year_ids := '{}';
  end if;
  return new;
end $$;

create or replace function public.wf_posting_set(_org uuid, _connection uuid, _enable boolean, _years uuid[], _reason text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c wf_connections; u uuid := auth.uid(); yrs uuid[] := coalesce(_years, '{}');
begin
  if u is null or not public._wf_owner(_org, u) then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if coalesce(btrim(_reason), '') = '' then raise exception 'السبب مطلوب'; end if;
  select * into c from wf_connections where id = _connection and org_id = _org for update;
  if c.id is null then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if _enable is null or length(btrim(_reason)) not between 5 and 500 then raise exception 'invalid_posting_decision'; end if;
  if _enable then
    if c.environment is distinct from 'live' or c.last_test_ok is not true or c.read_approval is null
      or (c.read_approval->>'approvedBy')::uuid is distinct from u or (c.auth_method='oauth' and
          (c.scopes @> array['invoices.write','payments.write']::text[]) is not true)
      then raise exception 'live_permission_required'; end if;
    perform public._wf_read_check(u,c.id,c.revision,c.wafeq_organization_id,'organization','manage');
    perform public._wf_read_check(u,c.id,c.revision,c.wafeq_organization_id,'invoices','manage');
    perform public._wf_read_check(u,c.id,c.revision,c.wafeq_organization_id,'payments','manage');
    if not public.section_enabled(_org, 'wafeq') or not public.section_enabled(_org, 'finance') then raise exception 'قسم وافق أو المالية غير مفعّل'; end if;
    if c.environment <> 'live' or c.status <> 'connected' or c.archived_at is not null or c.wafeq_organization_id is null then
      raise exception 'الاتصال ليس اتصالًا إنتاجيًا متصلًا بمنشأة متحققة';
    end if;
    select coalesce(array_agg(distinct y), '{}') into yrs from unnest(yrs) y;
    if cardinality(yrs) = 0 or exists(select 1 from unnest(yrs) y where not exists(
         select 1 from academic_years a join schools s on s.id = a.school_id where a.id = y and s.org_id = _org and exists(
        select 1 from public.wf_school_links l where l.school_id=s.id and l.connection_id=c.id and l.approved and l.cancelled_at is null
        and exists(select 1 from public.wf_reference fr where fr.connection_id=c.id and fr.resource='branches' and fr.external_id=l.branch_id and fr.removed_at is null and coalesce(fr.payload->>'is_active','true')<>'false')
        and l.effective_from<=current_date and (l.effective_to is null or l.effective_to>=current_date)))) then
      raise exception 'حدد عامًا دراسيًا واحدًا على الأقل من أعوام المجموعة';
    end if;
  else
    yrs := '{}';
  end if;
  perform set_config('rikaz.wf_posting', '1', true);
  update wf_connections set financial_posting_enabled = _enable, posting_year_ids = yrs, updated_at = now() where id = c.id;
  perform set_config('rikaz.wf_posting', '', true);
  perform _wf_audit(_org, _connection, u, case when _enable then 'posting.enabled' else 'posting.disabled' end,
    jsonb_build_object('enabled', c.financial_posting_enabled, 'years', to_jsonb(c.posting_year_ids)),
    jsonb_build_object('enabled', _enable, 'years', to_jsonb(yrs)), btrim(_reason));
  return jsonb_build_object('enabled', _enable, 'years', to_jsonb(yrs));
end $$;

-- Only fresh authorized operations from approved years may be sent. A disbursement,
-- unmapped school, mixed-year receipt, stale lease or stale approval can never use this grant.
create or replace function public._wf_live_dispatch_check(
  _actor uuid,_org uuid,_connection uuid,_id uuid,_revision integer,_fence bigint)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare c public.wf_connections; o public.wf_operations; school uuid; src jsonb; enabled_at timestamptz;
begin
  select * into c from public.wf_connections where id=_connection and org_id=_org for update;
  if c.id is null or c.environment is distinct from 'live' or c.status is distinct from 'connected' or c.archived_at is not null
     or c.last_test_ok is not true or c.revision is distinct from _revision or c.financial_posting_enabled is not true
     or c.wafeq_organization_id is null or c.read_approval is null or (c.read_approval->>'approvedBy')::uuid is distinct from _actor
     or public._wf_owner(_org,_actor) is not true or public.section_enabled(_org,'finance') is not true or public.section_enabled(_org,'wafeq') is not true
     or (c.auth_method='oauth' and (c.scopes @> array['invoices.write','payments.write']::text[]) is not true)
     then return false; end if;
  perform public._wf_read_check(_actor,c.id,c.revision,c.wafeq_organization_id,'invoices','manage');
  perform public._wf_read_check(_actor,c.id,c.revision,c.wafeq_organization_id,'payments','manage');
  select * into o from public.wf_operations where id=_id and connection_id=c.id for update;
  if o.id is null or o.wafeq_id is not null or o.source_type not in ('sf_obligations','sf_collections') then return false; end if;
  if _fence is not null and (o.fence is distinct from _fence or o.state is distinct from 'processing'
     or o.lease_owner is distinct from _actor::text or o.lease_until is null or o.lease_until<=clock_timestamp()) then return false; end if;
  select max(created_at) into enabled_at from public.wf_audit where org_id=_org and connection_id=c.id and action='posting.enabled' and actor=_actor;
  if enabled_at is null or o.created_at < enabled_at or (o.outbox_event_id is not null and not exists(
    select 1 from public.sf_events ev where ev.id=o.outbox_event_id and ev.org_id=c.org_id and ev.created_at>=enabled_at)) then return false; end if;
  src := public._wf_source(_org,o.source_type,o.source_id::uuid);
  if src is null or o.source_hash is distinct from encode(extensions.digest(src::text,'sha256'),'hex')
     or o.mapping_snapshot is distinct from public._wf_snapshot(c.id,src) then return false; end if;
  school:=(src->>'school_id')::uuid;
  if o.school_id is distinct from school or not exists(select 1 from public.wf_school_links l join public.schools s on s.id=l.school_id
     where s.org_id=_org and s.id=school and l.connection_id=c.id and l.approved and l.cancelled_at is null and exists(select 1 from public.wf_reference fr where fr.connection_id=c.id and fr.resource='branches' and fr.external_id=l.branch_id and fr.removed_at is null and coalesce(fr.payload->>'is_active','true')<>'false')
        and l.effective_from<=current_date
     and (l.effective_to is null or l.effective_to>=current_date)) then return false; end if;
  if o.source_type='sf_obligations' then
    return coalesce((src->>'year_id')::uuid=any(c.posting_year_ids)
      and coalesce(o.request_payload->>'_document_kind',split_part(o.operation,'.',1)) in ('invoice','simplified'),false);
  end if;
  return coalesce(o.request_payload->>'_document_kind',split_part(o.operation,'.',1))='payment'
    and exists(select 1 from public.sf_collections x where x.id=o.source_id::uuid and x.school_id=school and x.org_id=_org
      and x.status<>'reversed' and (x.method<>'bank' or exists(select 1 from public.sf_pending_transfers t where t.collection_id=x.id and t.status='approved')))
    and exists(select 1 from public.sf_allocations a where a.collection_id=o.source_id::uuid)
    and not exists(select 1 from public.sf_allocations a left join public.sf_obligations b on b.id=a.obligation_id
      where a.collection_id=o.source_id::uuid and (b.school_id is distinct from school or (b.year_id=any(c.posting_year_ids)) is not true));
end$$;
revoke all on function public._wf_live_dispatch_check(uuid,uuid,uuid,uuid,integer,bigint) from public,anon,authenticated;
grant execute on function public._wf_live_dispatch_check(uuid,uuid,uuid,uuid,integer,bigint) to service_role;

create or replace function public._wf_fin_claim(_actor uuid, _org uuid, _connection uuid, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$declare c wf_connections; o wf_operations; src jsonb; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 if exists(select 1 from wf_operations x where x.id=_id and x.connection_id=_connection and x.last_error='dead_letter') then raise exception 'operation_terminal_failure'; end if;
 if public._wf_live_dispatch_check(_actor,_org,_connection,_id,c.revision,null) is not true or c.environment<>'live' or c.status<>'connected' then raise exception 'financial_posting_disabled'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.last_error='dead_letter' or o.attempts>=5 or o.id is null or o.state not in ('pending','failed') or o.wafeq_id is not null or (o.next_retry_at is not null and o.next_retry_at>now()) then raise exception 'operation_not_claimable'; end if;
 src:=_wf_source(_org,o.source_type,o.source_id::uuid);
 if o.source_hash is distinct from encode(extensions.digest(src::text,'sha256'),'hex') or o.mapping_snapshot is distinct from _wf_snapshot(_connection,src) then raise exception 'source_or_mapping_changed'; end if;
 if jsonb_array_length(coalesce(o.request_payload->'_simulation_blockers','["unverified"]'::jsonb))<>0 then raise exception 'policy_or_dependency_missing'; end if;
 if exists(select 1 from unnest(o.dependency_ids) d where not exists(select 1 from wf_operations x where x.id=d and x.connection_id=_connection and x.state='succeeded' and x.wafeq_id is not null)) then raise exception 'dependencies_incomplete'; end if;
 update wf_operations set state='processing',fence=fence+1,attempts=attempts+1,lease_owner=_actor::text,lease_until=now()+interval '30 seconds',updated_at=now() where id=o.id returning * into o;
 perform _wf_audit(_org,c.id,_actor,'worker.claim',null,jsonb_build_object('operation_id',o.id,'fence',o.fence,'revision',c.revision,'scoped_test',not c.financial_posting_enabled),null);
 return jsonb_build_object('id',o.id,'fence',o.fence,'revision',c.revision,'request',o.request_payload,'operation',o.operation,'idempotency_key',o.idempotency_key,'organization',c.wafeq_organization_id,'attempts',o.attempts);
end$function$;

create or replace function public._wf_fin_recovery_claim(_actor uuid, _org uuid, _connection uuid, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$declare c wf_connections; o wf_operations; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 if public._wf_live_dispatch_check(_actor,_org,_connection,_id,c.revision,null) is not true or c.status<>'connected' or c.environment<>'live' then raise exception 'financial_posting_disabled'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.state<>'unknown' then raise exception 'recovery_not_claimable'; end if;
 update wf_operations set state='processing',fence=fence+1,lease_owner=_actor::text,lease_until=now()+interval '30 seconds',updated_at=now() where id=o.id returning * into o;
 return jsonb_build_object('id',o.id,'fence',o.fence,'revision',c.revision,'request',o.request_payload,'operation',o.operation,'idempotency_key',o.idempotency_key,'organization',c.wafeq_organization_id,'attempts',o.attempts,'recovery',true);
end$function$;

create or replace function public._wf_fin_finish(_actor uuid, _org uuid, _connection uuid, _id uuid, _revision integer, _fence bigint, _outcome text, _document text, _retry_seconds integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$declare c wf_connections; o wf_operations; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.fence is distinct from _fence or o.state<>'processing' or o.lease_owner is distinct from _actor::text or o.lease_until<clock_timestamp() then raise exception 'worker_fence_changed'; end if;
 if c.revision is distinct from _revision or c.status<>'connected' or public._wf_live_dispatch_check(_actor,_org,_connection,_id,c.revision,_fence) is not true then _outcome:='unknown'; end if;
 if _outcome not in ('succeeded','retry','unknown','needs_review','dead_letter') or (_outcome='succeeded' and nullif(_document,'') is null) then raise exception 'invalid_worker_outcome'; end if;
 update wf_operations set state=case when _outcome in ('retry','dead_letter') then 'failed' else _outcome end,wafeq_id=case when _outcome='succeeded' then _document else wafeq_id end,next_retry_at=case when _outcome='retry' and attempts<5 then now()+make_interval(secs=>greatest(1,_retry_seconds)) end,last_error=case when _outcome<>'succeeded' then _outcome end,lease_owner=null,lease_until=null,updated_at=now() where id=o.id;
 perform _wf_audit(_org,c.id,_actor,'worker.'||_outcome,null,jsonb_build_object('operation_id',o.id,'fence',_fence,'document',case when _outcome='succeeded' then _document end,'scoped_test',not c.financial_posting_enabled),null);
end$function$;

-- Production discovery and read-side authorization. No test account or synthetic exception is inherited.
create or replace function public._wf_p2_authorize(_actor uuid,_org uuid,_connection uuid,_student uuid,_action text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$DECLARE c public.wf_connections; s public.students; own boolean; family boolean:=false; reg boolean:=false; fin boolean:=false; BEGIN SELECT * INTO c FROM wf_connections WHERE id=_connection AND org_id=_org; IF _actor IS NULL OR c.id IS NULL OR c.environment<>'live' OR c.last_test_ok IS NOT TRUE OR c.archived_at IS NOT NULL OR c.wafeq_organization_id IS NULL OR public.section_enabled(_org,'finance') IS NOT TRUE OR c.status<>'connected' OR NOT EXISTS(SELECT 1 FROM organizations WHERE id=_org AND is_active) OR NOT section_enabled(_org,'wafeq') THEN RAISE EXCEPTION 'phase2_scope_denied' USING errcode='42501'; END IF; own:=_wf_owner(_org,_actor); IF _student IS NOT NULL THEN SELECT st.* INTO s FROM students st JOIN schools h ON h.id=st.school_id WHERE st.id=_student AND h.org_id=_org AND h.is_active; IF s.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.wf_school_links l
   WHERE l.connection_id=c.id AND l.school_id=s.school_id AND l.approved AND l.cancelled_at IS NULL
    AND EXISTS(SELECT 1 FROM public.wf_reference fr WHERE fr.connection_id=c.id AND fr.resource='branches' AND fr.external_id=l.branch_id AND fr.removed_at IS NULL AND coalesce(fr.payload->>'is_active','true')<>'false')
    AND l.effective_from<=current_date AND (l.effective_to IS NULL OR l.effective_to>=current_date)) THEN RAISE EXCEPTION 'student_outside_scope' USING errcode='42501'; END IF; family:=s.user_id=_actor OR EXISTS(SELECT 1 FROM student_guardians sg JOIN guardians g ON g.id=sg.guardian_id WHERE sg.student_id=s.id AND sg.school_id=s.school_id AND g.school_id=s.school_id AND g.user_id=_actor AND sg.can_follow AND sg.verified); reg:=_perm_allows_user(s.school_id,_actor,'people_family','edit'); fin:=section_enabled(_org,'finance') AND _perm_allows_user(s.school_id,_actor,'student_finance','view'); END IF; IF _action='configure' AND own OR _action='reference' AND (own OR reg) OR _action='preview' AND (own OR fin AND (reg OR _perm_allows_user(s.school_id,_actor,'student_finance','collect'))) OR _action='discount' AND (own OR fin AND _perm_allows_user(s.school_id,_actor,'student_finance','discount')) OR _action='read' AND (own OR fin OR family) THEN RETURN jsonb_build_object('school_id',s.school_id,'owner',own,'family',coalesce(family,false) AND NOT own AND NOT fin,'can_preview',own OR fin AND (reg OR _perm_allows_user(s.school_id,_actor,'student_finance','collect')),'can_reference',own OR reg,'can_discount',own OR fin AND _perm_allows_user(s.school_id,_actor,'student_finance','discount')); END IF; RAISE EXCEPTION 'phase2_permission_denied' USING errcode='42501'; END$$;
create or replace function public._wf_p2_read_check(_actor uuid, _org uuid, _connection uuid, _student uuid, _action text, _revision integer, _organization text, _resource text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$DECLARE c public.wf_connections; a jsonb; live boolean; BEGIN PERFORM _wf_p2_authorize(_actor,_org,_connection,_student,_action); SELECT * INTO c FROM wf_connections WHERE id=_connection AND org_id=_org FOR UPDATE; a:=c.read_approval; live:=CASE WHEN a IS NULL THEN false WHEN a->>'duration'='until_revoked' THEN jsonb_typeof(a->'expiresAt')='null' ELSE nullif(a->>'expiresAt','') IS NOT NULL AND (a->>'expiresAt')::timestamptz>clock_timestamp() END; IF a->>'origin' IS DISTINCT FROM 'https://app.kalmalki.com' OR a->>'duration' IS DISTINCT FROM 'fixed'
 OR a->>'connection' IS DISTINCT FROM c.id::text OR public._wf_owner(c.org_id,(a->>'approvedBy')::uuid) IS NOT TRUE
 OR c.revision IS DISTINCT FROM _revision OR (a->>'revision')::integer IS DISTINCT FROM c.revision OR live IS NOT TRUE OR a->>'organization' IS DISTINCT FROM _organization OR c.wafeq_organization_id IS DISTINCT FROM _organization OR (a->'resources' ? _resource) IS NOT TRUE THEN RAISE EXCEPTION 'read_approval_required'; END IF; IF _action='read' AND _resource NOT IN ('invoices','creditNotes','payments','journals') OR _action IN ('preview','reference') AND _resource NOT IN ('invoices','creditNotes','items','customers','taxRates') THEN RAISE EXCEPTION 'phase2_resource_denied' USING errcode='42501'; END IF; RETURN a; END$function$;

create or replace function public._wf_doc_context(_actor uuid,_org uuid,_connection uuid)
returns public.wf_connections language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare c public.wf_connections;
begin
 select * into c from public.wf_connections where id=_connection and org_id=_org;
 if _actor is null or c.id is null or c.environment is distinct from 'live' or c.status is distinct from 'connected'
   or c.archived_at is not null or c.last_test_ok is not true or c.wafeq_organization_id is null
   or not exists(select 1 from public.organizations where id=_org and is_active)
   or public.section_enabled(_org,'wafeq') is not true or public.section_enabled(_org,'finance') is not true
 then raise exception 'document_scope_required' using errcode='42501'; end if;
 return c;
end$$;
create or replace function public._wf_document_scopes(_actor uuid,_org uuid,_connection uuid,_student uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; caps jsonb; result jsonb; BEGIN
 c:=_wf_doc_context(_actor,_org,_connection);
 IF _student IS NOT NULL THEN caps:=_wf_p2_authorize(_actor,_org,_connection,_student,'read'); ELSE PERFORM _wf_connection_authorize(_actor,_org,_connection,'view'); END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') INTO result FROM wf_document_scopes d JOIN wf_reference r ON r.connection_id=d.connection_id AND r.resource=d.resource AND r.external_id=d.external_id AND r.removed_at IS NULL
 JOIN wf_school_links sl ON sl.connection_id=d.connection_id AND sl.school_id=d.school_id AND sl.branch_id=d.branch_id AND sl.approved AND sl.cancelled_at IS NULL AND sl.effective_from<=current_date AND (sl.effective_to IS NULL OR sl.effective_to>=current_date) JOIN schools h ON h.id=d.school_id AND h.org_id=_org AND h.is_active
 WHERE d.connection_id=_connection AND d.org_id=_org AND d.revision=c.revision AND d.organization=c.wafeq_organization_id AND d.contact_id=coalesce(r.payload->'contact'->>'id',r.payload->>'contact')
 AND (_wf_owner(_org,_actor) OR perm_scope(_org,_actor,'wafeq','branch_approve')='org' OR d.proposed_by=_actor AND d.state='proposed' AND _perm_allows_user(d.school_id,_actor,'wafeq','branch_propose') OR d.state='approved' AND (_perm_allows_user(d.school_id,_actor,'student_finance','view') OR _student IS NOT NULL AND coalesce((caps->>'family')::boolean,false)))
 AND (_student IS NULL OR EXISTS(SELECT 1 FROM wf_customer_links cl WHERE cl.connection_id=_connection AND cl.org_id=_org AND cl.party_kind='student' AND cl.party_id=_student AND cl.wafeq_contact_id=d.contact_id AND cl.wafeq_organization_id=c.wafeq_organization_id AND cl.verified_at IS NOT NULL AND cl.ended_at IS NULL));
 RETURN result;
END $$;

-- The scheduler only sees new, unprocessed school facts following the last explicit decision.
-- Invoices required to be issued manually, old events and receipts awaiting bank approval stay held.
create function public._wf_live_facts(_actor uuid, _org uuid, _connection uuid, _limit integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare c public.wf_connections; since_ts timestamptz; items jsonb;
begin
 select * into c from public.wf_connections where id=_connection and org_id=_org;
 if c.id is null or c.environment <> 'live' or c.financial_posting_enabled is not true or c.archived_at is not null or c.last_test_ok is not true
   or (c.read_approval->>'approvedBy')::uuid is distinct from _actor or c.status<>'connected' or public._wf_owner(_org,_actor) is not true
   or public.section_enabled(_org,'finance') is not true or public.section_enabled(_org,'wafeq') is not true then raise exception 'financial_posting_disabled'; end if;
 perform public._wf_read_check(_actor,c.id,c.revision,c.wafeq_organization_id,'invoices','manage');
 perform public._wf_read_check(_actor,c.id,c.revision,c.wafeq_organization_id,'payments','manage');
 select max(created_at) into since_ts from public.wf_audit where org_id=_org and connection_id=c.id and action='posting.enabled' and actor=_actor;
 if since_ts is null then raise exception 'financial_posting_disabled'; end if;
 with facts as (
   select e.id,e.created_at,e.school_id,
     case when e.action='obligation_create' then 'sf_obligations' else 'sf_collections' end as kind,
     case when e.action='transfer_approved' then t.collection_id else e.subject_id end as source
   from public.sf_events e join public.sf_outbox q on q.event_id=e.id
   left join public.sf_pending_transfers t on e.action='transfer_approved' and t.id=e.subject_id and t.status='approved'
   where e.org_id=_org and e.created_at>=since_ts and e.action in ('obligation_create','collection_record','transfer_approved')
    and exists(select 1 from public.wf_school_links l join public.schools s on s.id=l.school_id and s.org_id=c.org_id and s.is_active
      where l.connection_id=c.id and l.school_id=e.school_id and l.approved and l.cancelled_at is null
        and l.effective_from<=current_date and (l.effective_to is null or l.effective_to>=current_date))
 ), available as (
   select distinct on (f.kind,f.source) f.* from facts f where f.source is not null
    and not exists(select 1 from public.wf_operations o where o.connection_id=c.id and o.source_type=f.kind and o.source_id=f.source::text
         and o.operation in ('payment.create','invoice.create','simplified.create'))
    and ((f.kind='sf_obligations' and exists(select 1 from public.sf_obligations ob where ob.id=f.source and ob.school_id=f.school_id
       and ob.year_id=any(c.posting_year_ids) and ob.status='pending' and ob.wafeq_id is null and not coalesce(ob.invoice_manual_required,false)))
     or (f.kind='sf_collections' and exists(select 1 from public.sf_collections sc where sc.id=f.source and sc.org_id=_org and sc.school_id=f.school_id
       and sc.wafeq_id is null and sc.status<>'reversed' and (sc.method<>'bank' or exists(select 1 from public.sf_pending_transfers t where t.collection_id=sc.id and t.status='approved'))
       and exists(select 1 from public.sf_allocations a where a.collection_id=sc.id)
       and not exists(select 1 from public.sf_allocations a left join public.sf_obligations b on b.id=a.obligation_id where a.collection_id=sc.id
          and (b.school_id is distinct from sc.school_id or b.wafeq_id is null or (b.year_id=any(c.posting_year_ids)) is not true)))))
   order by f.kind,f.source,f.created_at,f.id
 )
 select coalesce(jsonb_agg(to_jsonb(v) order by v.created_at,v.id),'[]') into items
   from (select * from available order by created_at,id limit greatest(1,least(20,_limit))) v;
 return jsonb_build_object('since',since_ts,'facts',items);
end$$;
revoke all on function public._wf_live_facts(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public._wf_live_facts(uuid,uuid,uuid,integer) to service_role;
create or replace function public._wf_phase1_branch_save(_actor uuid,_org uuid,_connection uuid,_id uuid,_school uuid,_branch text,_approved boolean,_organization text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; old wf_school_links; v uuid;
BEGIN
 perform _wf_guard(_org,_actor,'manage');
 select * into c from wf_connections where id=_connection and org_id=_org for update;
 if c.environment is distinct from 'live' or c.financial_posting_enabled or public._wf_owner(_org,_actor) is not true then raise exception 'branch_scope_locked';end if;
 if c.id is null or c.status<>'connected' or c.last_test_ok is distinct from true or c.wafeq_organization_id is null or c.wafeq_organization_id is distinct from _organization then raise exception 'connection_organization_changed'; end if;
 if not exists(select 1 from schools where id=_school and org_id=_org and is_active) then raise exception 'school_out_of_scope'; end if;
 if not exists(select 1 from wf_reference where connection_id=c.id and resource='branches' and external_id=_branch and removed_at is null and coalesce(payload->>'is_active','true')<>'false') then raise exception 'branch_unavailable'; end if;
 if _id is not null then select * into old from wf_school_links where id=_id for update;
 if old.id is null or old.connection_id<>c.id or old.school_id<>_school or old.cancelled_at is not null then raise exception 'historical_link_mismatch'; end if; end if;
 if exists(select 1 from wf_school_links l join wf_connections lc on lc.id=l.connection_id where lc.org_id=_org and l.school_id=_school and l.cancelled_at is null and l.id is distinct from _id and daterange(l.effective_from,l.effective_to,'[]')&&daterange(coalesce(old.effective_from,current_date),old.effective_to,'[]')) then raise exception 'active_link_conflict'; end if;
 if _id is null then insert into wf_school_links(connection_id,school_id,branch_id,approved,created_by) values(c.id,_school,_branch,coalesce(_approved,false),_actor) returning id into v;
 else update wf_school_links set branch_id=_branch,approved=coalesce(_approved,false),updated_at=now() where id=_id returning id into v; end if;
 perform _wf_audit(_org,c.id,_actor,'school_link.save',to_jsonb(old),jsonb_build_object('school_id',_school,'branch_id',_branch,'approved',_approved),null);
 return v;
END $$;
