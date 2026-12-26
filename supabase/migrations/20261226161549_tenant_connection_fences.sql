-- Additive tenant boundaries. Run under the existing single-transaction migration runner.
-- Do not infer scope from JWT metadata, Host, a callback parameter, or a provider id.
-- Existing notification tokens are permanent. Drafts get an address, not transport permission.
alter table public.bank_connections alter column notify_token set default gen_random_uuid();
do $$
declare mismatch boolean;
begin
    with original as materialized (
      select id,enabled,config_revision,status from public.bank_connections where notify_token is null for update
    ), assigned as (
      update public.bank_connections c set notify_token=gen_random_uuid()
      from original o where c.id=o.id and c.notify_token is null
      returning c.id,c.enabled,c.config_revision,c.status
    )
    select exists (select 1 from original o left join assigned a using(id)
      where a.id is null or (a.enabled,a.config_revision,a.status) is distinct from (o.enabled,o.config_revision,o.status)
  ) into mismatch;
  if mismatch then raise exception 'tenant_bank_status_changed'; end if;
end $$;
alter table public.bank_connections alter column notify_token set not null;

-- Identity fields are never portable across organizations. A secret rotation does not
-- create a new receiver. Existing unique constraint on notify_token remains in force.
create function public._rk_tenant_identity() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  if new.org_id is distinct from old.org_id then
    raise exception 'tenant_identity_immutable' using errcode='23514';
  end if;
  if tg_table_name='bank_connections' then
    if new.notify_token is distinct from old.notify_token then
      raise exception 'tenant_receiver_immutable' using errcode='23514';
    end if;
  elsif tg_table_name='bank_accounts' then
    if (new.bank_id,new.school_id) is distinct from (old.bank_id,old.school_id) then
      raise exception 'tenant_account_immutable' using errcode='23514';
    end if;
  elsif tg_table_name='pg_gateways' then
    if new.config->>'environment' is distinct from old.config->>'environment'
       or new.config->>'provider' is distinct from old.config->>'provider' then
      raise exception 'tenant_gateway_immutable' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
revoke all on function public._rk_tenant_identity() from public,anon,authenticated;
create trigger rk_tenant_identity before update of org_id on public.schools for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id on public.api_keys for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id on public.wf_connections for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id,config on public.pg_gateways for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id,bank_id,school_id on public.bank_accounts for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id,notify_token on public.bank_connections for each row execute function public._rk_tenant_identity();

-- One unambiguous sandbox configuration per organization, including concurrent creates.
-- Fail on conflicting historical rows. Never select a winner or delete a credential.
create unique index rk_one_cpay_sandbox_per_org on public.pg_gateways(org_id)
 where config->>'provider'='cpay' and config->>'environment'='test';

-- SECURITY DEFINER is needed for validating parents hidden by RLS. This trigger never
-- returns a parent row. It also runs on service-role and background-worker writes.
create function public._rk_tenant_relation() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare tenant uuid; school uuid; ok boolean := false;
begin
  case tg_table_name
  when 'students','guardians','teachers' then
    -- Internal transfers keep their identity and old debts. Never move a record between tenants.
    select s.org_id into tenant from public.schools s where s.id=old.school_id;
    school:=new.school_id; ok:=school is not null;
  when 'sf_obligations','sf_collections' then
    school:=new.school_id;
    select s.org_id into tenant from public.students st join public.schools s on s.id=st.school_id
      where st.id=new.student_id;
    ok:=school is not null and tenant is not null;
    if tg_table_name='sf_collections' then ok:=ok and new.org_id=tenant; end if;
  when 'sf_allocations' then
    -- Validate both financial parents and the school's owner in one indexed lookup.
    if exists(select 1 from public.sf_collections c
      join public.sf_obligations f on c.student_id=f.student_id and c.school_id=f.school_id
      join public.schools s on s.id=c.school_id and s.org_id=c.org_id
      where c.id=new.collection_id and f.id=new.obligation_id) then
      return new;
    end if;
    raise exception 'tenant_relation_mismatch' using errcode='23514';
  when 'sf_receipts' then
    tenant:=new.org_id; school:=new.school_id;
    ok:=exists(select 1 from public.sf_collections c where c.id=new.collection_id
      and c.org_id=tenant and c.school_id=school and c.student_id=new.student_id);
  when 'wf_pair_approvals' then
    select a.org_id into tenant from public.wf_connections a join public.wf_connections b
      on a.org_id=b.org_id where a.id=new.connection_id and b.id=new.other_connection and a.id<>b.id;
    ok:=tenant is not null;
  when 'wf_sync_runs','wf_prior_reviews','wf_phase2_simulations','wf_phase2_supplier_links',
    'wf_phase2_contact_runs','wf_phase2_contact_outbox','wf_phase2_item_runs','wf_phase2_supplier_runs' then
    tenant:=new.org_id;
    ok:=exists(select 1 from public.wf_connections c where c.id=new.connection_id and c.org_id=tenant);
    if tg_table_name in ('wf_phase2_contact_runs','wf_phase2_contact_outbox') then
      ok:=ok and exists(select 1 from public.students x join public.schools s on x.school_id=s.id
                        where x.id=new.student_id and s.org_id=tenant);
    end if;
  when 'bank_sync_alerts' then
    tenant:=new.org_id;
    ok:=exists(select 1 from public.bank_connections c where c.id=new.connection_id and c.org_id=tenant);
  when 'cpay_test_orders','cpay_test_notifications' then
    select r.org_id,r.school_id into tenant,school from public.pg_requests r join public.pg_gateways g
      on r.gateway_id=g.id and r.org_id=g.org_id
      where r.id=new.request_id and r.gateway_id=new.gateway_id
        and g.config->>'provider'='cpay' and g.config->>'environment'='test';
    ok:=tenant is not null;
    if tg_table_name='cpay_test_orders' then
      ok:=ok and exists(select 1 from public.cpay_test_merchants m join public.pg_requests r
        on r.gateway_id=m.gateway_id and r.school_id=m.school_id and r.org_id=m.org_id
        where m.gateway_id=new.gateway_id and m.merchant_id=new.merchant_id
          and r.id=new.request_id and r.gateway_revision=new.gateway_revision);
    else
      ok:=ok and exists(select 1 from public.cpay_test_orders o
        where o.gateway_id=new.gateway_id and o.request_id=new.request_id);
    end if;
  when 'adms_sites','adms_devices','adms_events' then
    select b.org_id into tenant from public.adms_orgs b where b.bridge_org_id=new.bridge_org_id;
    ok:=tenant is not null;
    if tg_table_name='adms_sites' then
      school:=new.school_id;
      ok:=ok and (new.admin_site_id is null or exists(select 1 from public.adms_admin_sites a
        where a.org_id=tenant and a.id=new.admin_site_id));
    else
      -- The bridge accepts a raw event before its site or device is synchronized.
      -- A known reference must belong to the same bridge. Never process an unknown here.
      ok:=ok and not exists(select 1 from public.adms_sites s where s.id=new.site_id and s.bridge_org_id<>new.bridge_org_id);
      if tg_table_name='adms_events' then
        ok:=ok and new.org_id=tenant and not exists(select 1 from public.adms_devices d
          where d.id=new.device_id and d.bridge_org_id<>new.bridge_org_id)
          and (new.employee_id is null or exists(select 1 from public.hr_employees e
          where e.org_id=tenant and e.id=new.employee_id));
      end if;
    end if;
  when 'adms_pins' then
    tenant:=new.org_id;
    ok:=exists(select 1 from public.adms_devices d join public.adms_orgs b on b.bridge_org_id=d.bridge_org_id
      join public.hr_employees e on e.org_id=b.org_id where d.id=new.device_id and e.id=new.employee_id and b.org_id=tenant);
  when 'wa_notes','wa_conv_tags','wa_actions','wa_transfers' then
    tenant:=new.org_id;
    ok:=exists(select 1 from public.wa_conversations c where c.id=new.conversation_id and c.org_id=tenant);
    if tg_table_name='wa_transfers' then school:=new.target_school; end if;
  when 'mq_followups' then
    tenant:=new.org_id; school:=new.school_id;
    ok:=exists(select 1 from public.mq_calls c where c.id=new.call_id and c.org_id=tenant);
  when 'memberships','bank_accounts','mq_calls','mq_contacts','wa_team_links','wa_bot_branches' then
    tenant:=new.org_id; school:=new.school_id; ok:=true;
  when 'au_reports' then
    tenant:=new.org_id; school:=new.school_id;
    ok:=new.rule_id is null or exists(select 1 from public.au_rules r
      where r.id=new.rule_id and r.org_id=tenant);
  when 'au_files' then
    select r.org_id into tenant from public.au_reports r where r.id=new.report_id;
    ok:=tenant is not null and (
      (new.path is null and new.status<>'ready') or
      new.path=(tenant::text||'/'||new.report_id::text||'/'||new.id::text||'.'||new.format)
    );
  when 'api_keys','au_rules' then
    tenant:=new.org_id;
    ok:=not exists(select 1 from unnest(new.school_ids) x(id) where not exists
      (select 1 from public.schools s where s.id=x.id and s.org_id=tenant));
  when 'api_deliveries' then
    tenant:=new.org_id; school:=new.school_id;
    ok:=exists(select 1 from public.api_webhooks w join public.api_keys k on k.id=w.key_id
      where w.id=new.webhook_id and w.org_id=tenant and k.org_id=tenant);
  when 'api_webhooks','api_inbox','api_key_changes' then
    tenant:=new.org_id;
    ok:=exists(select 1 from public.api_keys k where k.id=new.key_id and k.org_id=tenant);
    if tg_table_name='api_webhooks' then
      ok:=ok and not exists(select 1 from unnest(new.school_ids) x(id) where not exists
        (select 1 from public.schools s join public.api_keys k on k.org_id=s.org_id
          where k.id=new.key_id and s.org_id=tenant and s.id=x.id
            and (k.school_ids is null or s.id=any(k.school_ids))));
    end if;
    if tg_table_name='api_inbox' then
      school:=new.school_id;
      if new.student_id is not null then
        ok:=ok and exists(select 1 from public.students st join public.schools sc on sc.id=st.school_id
          where st.id=new.student_id and sc.org_id=tenant and (school is null or school=st.school_id));
      end if;
    end if;
  when 'bank_connection_accounts','bank_sync_jobs' then
    select c.org_id into tenant from public.bank_connections c join public.bank_accounts a
      on a.org_id=c.org_id and a.bank_id=c.bank_id
      where c.id=new.connection_id and a.id=new.account_id;
    ok:=tenant is not null;
    if tg_table_name='bank_sync_jobs' then
      ok:=ok and tenant=new.org_id and exists(select 1 from public.bank_connections c
        where c.id=new.connection_id and c.environment=new.environment);
    end if;
  when 'bank_transactions','bank_import_batches','bank_reconciliations','bank_transfer_claims' then
    tenant:=new.org_id; school:=new.school_id;
    ok:=exists(select 1 from public.bank_accounts a where a.id=new.account_id and a.org_id=tenant and a.school_id=school);
  when 'wf_sync_queue','wf_audit' then
    tenant:=new.org_id;
    ok:=(tg_table_name='wf_audit' and new.connection_id is null) or exists
      (select 1 from public.wf_connections c where c.id=new.connection_id and c.org_id=tenant);
  when 'wf_findings','wf_phase2_service_links','wf_school_links','wf_mappings','wf_operations','wf_document_scopes','wf_customer_links','wf_webhook_events' then
    select c.org_id into tenant from public.wf_connections c where c.id=new.connection_id;
    ok:=tenant is not null;
    if tg_table_name in ('wf_document_scopes','wf_customer_links') then ok:=ok and new.org_id=tenant; end if;
    if tg_table_name not in ('wf_customer_links','wf_webhook_events') then school:=new.school_id; end if;
    if tg_table_name='wf_customer_links' then
      if new.party_kind='student' then select st.school_id into school from public.students st where st.id=new.party_id;
      elsif new.party_kind='guardian' then select gu.school_id into school from public.guardians gu where gu.id=new.party_id;
      end if;
      ok:=ok and school is not null;
    end if;
    if tg_table_name='wf_webhook_events' then
      ok:=ok and exists(select 1 from public.wf_connections c where c.id=new.connection_id
         and c.wafeq_organization_id=new.organization_id);
    end if;
  when 'cpay_test_merchants','pg_school_gateways','pg_requests' then
    tenant:=new.org_id; school:=new.school_id;
    ok:=exists(select 1 from public.pg_gateways g where g.id=new.gateway_id and g.org_id=tenant);
    if tg_table_name='cpay_test_merchants' then
      ok:=ok and exists(select 1 from public.pg_gateways g where g.id=new.gateway_id
        and g.config->>'provider'='cpay' and g.config->>'environment'='test'
        and (g.config->>'sandboxProductId' is null or g.config->>'sandboxProductId'=new.product_id::text));
    elsif tg_table_name='pg_school_gateways' then
      ok:=ok and exists(select 1 from public.pg_gateways g where g.id=new.gateway_id and g.config->>'environment'=new.environment);
    else
      ok:=ok and exists(select 1 from public.students s join public.sf_obligations f on f.student_id=s.id
         where s.id=new.student_id and f.id=new.obligation_id and f.school_id=school
         and exists(select 1 from public.schools current_school where current_school.id=s.school_id and current_school.org_id=tenant));
    end if;
  else raise exception 'tenant_unrecognized_relation' using errcode='23514';
  end case;
  if ok is not true or tenant is null or (school is not null and not exists
      (select 1 from public.schools s where s.id=school and s.org_id=tenant)) then
    raise exception 'tenant_relation_mismatch' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public._rk_tenant_relation() from public,anon,authenticated;
create trigger rk_tenant_relation before insert or update of org_id,school_id on public.memberships for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id on public.bank_accounts for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_ids on public.api_keys for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,key_id,school_ids on public.api_webhooks for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,account_id on public.bank_connection_accounts for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,account_id,environment,org_id on public.bank_sync_jobs for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of account_id,org_id,school_id on public.bank_transactions for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,school_id on public.wf_school_links for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,school_id on public.wf_mappings for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,school_id on public.wf_operations for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,school_id,org_id on public.wf_document_scopes for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,org_id,party_kind,party_id on public.wf_customer_links for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,organization_id on public.wf_webhook_events for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of gateway_id,org_id,school_id,product_id on public.cpay_test_merchants for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of gateway_id,school_id,org_id,environment on public.pg_school_gateways for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of gateway_id,org_id,school_id,student_id,obligation_id on public.pg_requests for each row execute function public._rk_tenant_relation();

-- These are server-only registries. Block inherited non-row operations too.
revoke truncate, references, trigger on public.api_keys,public.api_webhooks,
 public.bank_connections,public.bank_connection_secrets,public.bank_accounts,
 public.pg_gateways,public.pg_requests,public.cpay_test_merchants,
 public.wf_connections,public.wf_oauth_states,public.wf_webhook_events
 from public,anon,authenticated;
create trigger rk_tenant_relation before insert or update of org_id,school_id on public.mq_calls for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,key_id,student_id,school_id on public.api_inbox for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,webhook_id,school_id on public.api_deliveries for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,key_id on public.api_key_changes for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,org_id on public.wf_sync_queue for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,org_id on public.wf_audit for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_identity before update of org_id on public.mq_creds for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id on public.ad_sources for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id on public.org_subscriptions for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id on public.api_webhooks for each row execute function public._rk_tenant_identity();

-- A future permissive policy must not accidentally expose an integration credential store.
-- Keep service role and checked RPC access unchanged.
alter table public.wf_connections enable row level security;
create policy rk_server_only on public.wf_connections as restrictive for all to anon,authenticated using (false) with check (false);
alter table public.wf_oauth_states enable row level security;
create policy rk_server_only on public.wf_oauth_states as restrictive for all to anon,authenticated using (false) with check (false);
alter table public.wf_webhook_events enable row level security;
create policy rk_server_only on public.wf_webhook_events as restrictive for all to anon,authenticated using (false) with check (false);
alter table public.bank_connection_secrets enable row level security;
create policy rk_server_only on public.bank_connection_secrets as restrictive for all to anon,authenticated using (false) with check (false);
alter table public.pg_gateways enable row level security;
create policy rk_server_only on public.pg_gateways as restrictive for all to anon,authenticated using (false) with check (false);
alter table public.pg_requests enable row level security;
create policy rk_server_only on public.pg_requests as restrictive for all to anon,authenticated using (false) with check (false);
alter table public.cpay_test_merchants enable row level security;
create policy rk_server_only on public.cpay_test_merchants as restrictive for all to anon,authenticated using (false) with check (false);
alter table public.mq_creds enable row level security;
create policy rk_server_only on public.mq_creds as restrictive for all to anon,authenticated using (false) with check (false);

revoke truncate, references, trigger on public.mq_creds,public.ad_sources,
 public.org_subscriptions,public.api_deliveries,public.api_inbox,public.wf_sync_queue
 from public,anon,authenticated;

-- Validate the exact path emitted by the automation renderer.
create trigger rk_tenant_identity before update of org_id on public.au_rules for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id on public.au_reports for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_relation before insert or update of org_id,school_ids on public.au_rules for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id,rule_id on public.au_reports for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of id,report_id,path,status,format on public.au_files for each row execute function public._rk_tenant_relation();
create policy rk_bound_report_file on public.au_files as restrictive for select to authenticated using (
  exists (select 1 from public.au_reports r where r.id=au_files.report_id
    and (au_files.path is null or au_files.path=(r.org_id::text||'/'||r.id::text||'/'||au_files.id::text||'.'||au_files.format)))
);
revoke truncate,references,trigger on public.au_reports,public.au_files,public.au_rules,public.au_report_access from public,anon,authenticated;

create trigger rk_tenant_relation before insert or update of connection_id,other_connection on public.wf_pair_approvals for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id on public.wf_sync_runs for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id on public.wf_prior_reviews for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id on public.wf_phase2_simulations for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id on public.wf_phase2_supplier_links for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id on public.wf_phase2_item_runs for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id on public.wf_phase2_supplier_runs for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id on public.bank_sync_alerts for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id,student_id on public.wf_phase2_contact_runs for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,connection_id,student_id on public.wf_phase2_contact_outbox for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,school_id on public.wf_findings for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of connection_id,school_id on public.wf_phase2_service_links for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id,account_id on public.bank_import_batches for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id,account_id on public.bank_reconciliations for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id,account_id on public.bank_transfer_claims for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of request_id,gateway_id,merchant_id,gateway_revision on public.cpay_test_orders for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of request_id,gateway_id on public.cpay_test_notifications for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of bridge_org_id,school_id,admin_site_id on public.adms_sites for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of bridge_org_id,site_id on public.adms_devices for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,device_id,employee_id on public.adms_pins for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of bridge_org_id,org_id,site_id,device_id,employee_id on public.adms_events for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,conversation_id on public.wa_notes for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,conversation_id on public.wa_actions for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,conversation_id on public.wa_conv_tags for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,conversation_id,target_school on public.wa_transfers for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id,call_id on public.mq_followups for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id on public.mq_contacts for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id on public.wa_team_links for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id on public.wa_bot_branches for each row execute function public._rk_tenant_relation();

create trigger rk_tenant_identity before update of org_id on public.hr_employees for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id on public.adms_orgs for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_identity before update of org_id on public.adms_admin_sites for each row execute function public._rk_tenant_identity();
create trigger rk_tenant_relation before update of school_id on public.students for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before update of school_id on public.guardians for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before update of school_id on public.teachers for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of school_id,student_id on public.sf_obligations for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id,student_id on public.sf_collections for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of collection_id,obligation_id on public.sf_allocations for each row execute function public._rk_tenant_relation();
create trigger rk_tenant_relation before insert or update of org_id,school_id,student_id,collection_id on public.sf_receipts for each row execute function public._rk_tenant_relation();

-- Additional scalar and array school scopes from the versioned public schema.
-- Deliberately static DDL. No dynamic table discovery and no second FK per school
-- (a second relationship would break unqualified PostgREST embeds).
-- Ignore absent dimensions such as platform-wide audit rows. This is an integrity
-- check in addition to the caller's existing RLS/RPC and account checks.
create function public._rk_school_scope() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if new.org_id is null then return new; end if;
  if tg_argv[0]='one' then
    if new.school_id is not null and not exists(
      select 1 from public.schools s where s.id=new.school_id and s.org_id=new.org_id)
    then raise exception 'tenant_school_mismatch' using errcode='23514'; end if;
  elsif tg_argv[0]='many' then
    if exists(select 1 from unnest(new.school_ids) x(id) where not exists(
      select 1 from public.schools s where s.id=x.id and s.org_id=new.org_id))
    then raise exception 'tenant_school_mismatch' using errcode='23514'; end if;
  else raise exception 'tenant_unknown_dimension' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public._rk_school_scope() from public,anon,authenticated;
create trigger rk_school_one before insert or update of org_id,school_id on public.access_audit for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.account_requests for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.ad_applications for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.adm_meetings for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.api_requests for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.attendance_policies for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.au_msgs for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.au_outbox for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.bank_events for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.bank_iban_conflicts for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.bank_match_runs for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.bank_payer_accounts for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.bank_receipt_groups for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.bank_simulator_runs for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.bank_transfer_claim_allocations for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.bank_transfer_claim_attachments for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.circulars for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.co_materials for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.comm_audit for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.conversations for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.cr_campaigns for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.ct_batches for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.ev_log for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.evt_applications for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.evt_items for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.evt_tpls for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.family_requests for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.fin_branch_pay for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.fm_buildings for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.fm_rooms for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.gv_visits for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_assets for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_assignments for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_att_close_log for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_att_days for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_att_devices for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_att_holidays for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_att_punches for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_att_sites for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_contracts for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_hs_properties for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_leave_policies for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_pf_reviews for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_rc_vacancies for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.hr_shifts for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.invitations for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.message_reports for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.mq_numbers for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.mq_ticket_pending for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.mt_buses for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.mt_requests for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.org_docs for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.pc_custodies for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.pc_disb for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.pc_expenses for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.pc_requests for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.pp_notes for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.pp_ops for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.pp_tag_links for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.pr_properties for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sanad_academic_actions for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sanad_actions for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sanad_audit for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sanad_placements for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sf_box_sessions for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sf_collection_returns for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sf_deposit_matches for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sf_events for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sf_outlets for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sf_pending_transfers for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sf_pos_settlements for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.support_holidays for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.support_hours for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.support_tickets for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv_assignments for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv_delegations for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv_events for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv_forms for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv_records for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv_scheduled_visits for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv4_dev_plans for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv4_needs for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv4_programs for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv5_actions for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv5_measures for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv5_portfolio for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.sv5_resources for each row execute function public._rk_school_scope('one');
create trigger rk_school_one before insert or update of org_id,school_id on public.user_active_context for each row execute function public._rk_school_scope('one');
create trigger rk_school_many before insert or update of org_id,school_ids on public.au_delegations for each row execute function public._rk_school_scope('many');
create trigger rk_school_many before insert or update of org_id,school_ids on public.cs_auto_rules for each row execute function public._rk_school_scope('many');
create trigger rk_school_many before insert or update of org_id,school_ids on public.org_contractors for each row execute function public._rk_school_scope('many');
create trigger rk_school_many before insert or update of org_id,school_ids on public.pc_custodies for each row execute function public._rk_school_scope('many');
create trigger rk_school_many before insert or update of org_id,school_ids on public.perm_assignments for each row execute function public._rk_school_scope('many');
create trigger rk_school_many before insert or update of org_id,school_ids on public.sf_discounts for each row execute function public._rk_school_scope('many');
create trigger rk_school_many before insert or update of org_id,school_ids on public.sf_pay_methods for each row execute function public._rk_school_scope('many');
