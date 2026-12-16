-- Read-only operation evidence: scoped organization/branch/outlet and audited attempt/success timestamps.
CREATE INDEX IF NOT EXISTS wf_audit_connection_created ON public.wf_audit(connection_id,created_at DESC);
CREATE OR REPLACE FUNCTION public.wf_operations_list(_org uuid,_connection uuid,_school uuid default null,_from date default null,_to date default null,_operation text default null,_offset integer default 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $function$
DECLARE v jsonb; n integer;
BEGIN
 perform _wf_connection_authorize(auth.uid(),_org,_connection,'view');
 if _school is not null and not _wf_school_allowed(_org,auth.uid(),_school,'view') then raise exception 'المدرسة خارج الصلاحية' using errcode='42501'; end if;
 select count(*) into n from wf_operations o where o.connection_id=_connection and ((select _wf_owner(_org,auth.uid())) or o.school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'view'))) and (_school is null or o.school_id=_school) and (_from is null or o.created_at::date>=_from) and (_to is null or o.created_at::date<=_to) and (_operation is null or o.operation=_operation);
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v from (
  select o.id,o.school_id,s.name school_name,c.wafeq_organization_id organization_id,c.wafeq_organization_name organization_name,
   o.source_type,o.source_id,o.operation,o.external_id,o.external_id operation_reference,o.wafeq_id,o.state,o.simulation_state,o.attempts,o.next_retry_at,o.created_at,o.updated_at,o.mapping_snapshot,o.fence,
   coalesce(o.request_payload->>'amount',o.request_payload->'line_items'->0->>'unit_amount') document_amount,o.request_payload->>'currency' document_currency,
   o.source_snapshot->>'outlet_id' outlet_id,
   case when o.last_error in ('operation_terminal_failure','dependencies_incomplete','invoice_dependency_unresolved','dependency_official_id_missing','payment_issued_invoice_required','payment_exceeds_invoice_balance','existing_payment_requires_readonly_reconciliation','complete_payment_search_required','accountant_approval_required','bank_matching_approval_required','source_or_mapping_changed','payment_source_mismatch','payment_account_mismatch','payment_contact_mismatch','payment_allocation_mismatch','payment_currency_mismatch','payment_date_required','scoped_test_operation_required','policy_or_dependency_missing','operation_not_claimable','collection_reversed','already_accounted','provider_rejected','readback_not_proven','recovery_not_proven','ambiguous_write','response_lost','document_conflict','invalid_contract','rate_limited','financial_posting_disabled','provider_custom_fields_not_persisted','dead_letter','unknown','needs_review','retry') then o.last_error else 'wafeq_operation_failed' end last_error,
   (select max(a.created_at) from wf_audit a where a.connection_id=o.connection_id and a.after_data->>'operation_id'=o.id::text and a.action in ('worker.claim','invoice.finalize.claim','invoice.fields.claim','aryam.final.dispatch','payment.once.dispatch')) last_attempt_at,
   (select max(a.created_at) from wf_audit a where a.connection_id=o.connection_id and a.after_data->>'operation_id'=o.id::text and a.action in ('worker.succeeded','invoice.finalize.verified','invoice.fields.verified','aryam.final.verified','payment.receipt.saved')) last_success_at,
   (select f.difference->>'provider_status' from wf_findings f where f.connection_id=o.connection_id and f.source_id=o.id::text and f.wafeq_id=o.wafeq_id and f.kind='identity_reconciled_with_differences' order by f.created_at desc limit 1) provider_status
  from wf_operations o join wf_connections c on c.id=o.connection_id left join schools s on s.id=o.school_id
  where o.connection_id=_connection and ((select _wf_owner(_org,auth.uid())) or o.school_id in(select school_id from _wf_read_schools(_org,auth.uid(),'view'))) and (_school is null or o.school_id=_school) and (_from is null or o.created_at::date>=_from) and (_to is null or o.created_at::date<=_to) and (_operation is null or o.operation=_operation)
  order by o.created_at desc,o.id offset greatest(0,_offset) limit 50
 ) x;
 return jsonb_build_object('items',v,'total',n,'real_posting_enabled',false);
END $function$;
REVOKE ALL ON FUNCTION public.wf_operations_list(uuid,uuid,uuid,date,date,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.wf_operations_list(uuid,uuid,uuid,date,date,text,integer) TO authenticated,service_role;
NOTIFY pgrst,'reload schema';
