-- Run first on an authorized restored copy with visibility over all tenants.
-- Counts only. Non-zero counts require review, never auto-repair or merge by name.
begin transaction read only;
set local statement_timeout='20s';
set local lock_timeout='1s';
do $$
begin
  if not exists(select 1 from pg_catalog.pg_roles where rolname=current_user and (rolsuper or rolbypassrls))
    then raise exception 'incomplete_visibility'; end if;
end $$;
select 'ambiguous_test_gateways' as check_name,count(*) as conflicts from (
  select org_id from public.pg_gateways where config->>'provider'='cpay' and config->>'environment'='test'
  group by org_id having count(*)>1
) t
union all select 'school_memberships',count(*) from public.memberships m where m.school_id is not null
  and not exists(select 1 from public.schools s where s.id=m.school_id and s.org_id=m.org_id)
union all select 'webhook_scope',count(*) from public.api_webhooks w where not exists
  (select 1 from public.api_keys k where k.id=w.key_id and k.org_id=w.org_id and not exists(
    select 1 from unnest(w.school_ids) x(id) where not exists (select 1 from public.schools s
      where s.id=x.id and s.org_id=k.org_id and (k.school_ids is null or s.id=any(k.school_ids)))))
union all select 'reports',count(*) from public.au_reports r where
  (r.school_id is not null and not exists(select 1 from public.schools s where s.id=r.school_id and s.org_id=r.org_id))
  or (r.rule_id is not null and not exists(select 1 from public.au_rules a where a.id=r.rule_id and a.org_id=r.org_id))
union all select 'report_objects',count(*) from public.au_files f where not exists
  (select 1 from public.au_reports r where r.id=f.report_id and
    ((f.path is null and f.status<>'ready') or f.path=(r.org_id::text||'/'||r.id::text||'/'||f.id::text||'.'||f.format)))
union all select 'gateway_schools',count(*) from public.pg_school_gateways p where not exists
  (select 1 from public.pg_gateways g join public.schools s on s.org_id=g.org_id where
    g.id=p.gateway_id and s.id=p.school_id and g.org_id=p.org_id and g.config->>'environment'=p.environment)
union all select 'payment_dimensions',count(*) from public.pg_requests r where not exists
  (select 1 from public.schools s join public.schools current_school on current_school.org_id=s.org_id
   join public.students st on st.school_id=current_school.id
   join public.sf_obligations f on f.school_id=s.id and f.student_id=st.id
   join public.pg_gateways g on g.org_id=s.org_id where s.id=r.school_id and s.org_id=r.org_id
   and st.id=r.student_id and f.id=r.obligation_id and g.id=r.gateway_id)
union all select 'collection_allocations',count(*) from public.sf_allocations a where not exists
  (select 1 from public.sf_collections c join public.sf_obligations f on c.school_id=f.school_id and c.student_id=f.student_id
    join public.schools s on s.id=c.school_id and s.org_id=c.org_id where c.id=a.collection_id and f.id=a.obligation_id)
union all select 'receipt_dimensions',count(*) from public.sf_receipts r where not exists
  (select 1 from public.sf_collections c where c.org_id=r.org_id and c.school_id=r.school_id
    and c.student_id=r.student_id and c.id=r.collection_id)
union all select 'sandbox_orders',count(*) from public.cpay_test_orders o where not exists
  (select 1 from public.pg_requests r join public.cpay_test_merchants m on m.org_id=r.org_id
   and m.school_id=r.school_id and m.gateway_id=r.gateway_id where r.id=o.request_id
   and r.gateway_id=o.gateway_id and o.gateway_revision=r.gateway_revision and m.merchant_id=o.merchant_id)
union all select 'sandbox_notifications',count(*) from public.cpay_test_notifications n where not exists
  (select 1 from public.cpay_test_orders o where o.request_id=n.request_id and o.gateway_id=n.gateway_id)
union all select 'bank_links',count(*) from public.bank_connection_accounts l where not exists
  (select 1 from public.bank_connections c join public.bank_accounts a on a.org_id=c.org_id and a.bank_id=c.bank_id
   where c.id=l.connection_id and a.id=l.account_id)
union all select 'bank_entries',count(*) from public.bank_transactions t where not exists
  (select 1 from public.bank_accounts a where a.id=t.account_id and a.org_id=t.org_id and a.school_id=t.school_id)
union all select 'wafeq_pair',count(*) from public.wf_pair_approvals p where not exists
  (select 1 from public.wf_connections a join public.wf_connections b on a.org_id=b.org_id
    where a.id=p.connection_id and b.id=p.other_connection and a.id<>b.id)
union all select 'wafeq_documents',count(*) from public.wf_document_scopes d where not exists
  (select 1 from public.wf_connections c where c.id=d.connection_id and c.org_id=d.org_id
   and (d.school_id is null or exists(select 1 from public.schools s where s.id=d.school_id and s.org_id=c.org_id)))
union all select 'wafeq_queue',count(*) from public.wf_sync_queue q where not exists
  (select 1 from public.wf_connections c where c.id=q.connection_id and c.org_id=q.org_id)
union all select 'attendance_pins',count(*) from public.adms_pins p where not exists
  (select 1 from public.adms_devices d join public.adms_orgs b on d.bridge_org_id=b.bridge_org_id
   join public.hr_employees e on e.org_id=b.org_id where p.device_id=d.id and p.employee_id=e.id and p.org_id=b.org_id)
union all select 'phone_followups',count(*) from public.mq_followups f where not exists
  (select 1 from public.mq_calls c where f.call_id=c.id and c.org_id=f.org_id)
union all select 'inbox_notes',count(*) from public.wa_notes n where not exists
  (select 1 from public.wa_conversations c where c.id=n.conversation_id and c.org_id=n.org_id);
-- Whole-schema checks use the actual catalog. Inspect these counts separately
-- from the relationship checks. Do not print rows or routine bodies.
select count(*) filter(where not c.relrowsecurity) as public_relations_without_rls,
 count(*) filter(where has_table_privilege('anon',c.oid,'TRUNCATE,TRIGGER,REFERENCES')
                    or has_table_privilege('authenticated',c.oid,'TRUNCATE,TRIGGER,REFERENCES')) as excess_table_privileges
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind in ('r','p');
select count(*) as private_definers_callable_by_web_roles
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and left(p.proname,1)='_' and p.prosecdef
  and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'));
-- Baseline, not a conflict: count drafts the additive change would fill.
select count(*) as bank_drafts_without_token from public.bank_connections where notify_token is null;
rollback;
