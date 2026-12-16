-- Exact Dec16 18:17 approval: one source-backed DRAFT, never a collection/issuance grant.
DO $approval$
DECLARE definition text;
 old text := 'st.id=src.student_id AND st.is_synthetic WHERE src.id::text=w.source_id AND src.school_id=s.id';
 replacement text := $predicate$st.id=src.student_id AND (st.is_synthetic OR (
  w.id='34ef76d6-d158-47f7-aa55-fd18df3acf94'::uuid
  AND c.wafeq_organization_id='org_jCBmR86vFM3esU'
  AND c.org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074'::uuid
  AND s.id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'::uuid
  AND src.id='2d72c2a6-95ec-4205-b553-705a18f03122'::uuid
  AND st.id='9ff7971a-c01c-4fa8-b50f-62336f4b9b8e'::uuid
  AND st.is_synthetic IS FALSE AND st.csmart_no='10021'
  AND nullif(st.national_id,'') IS NOT NULL AND src.amount=250
  AND w.request_payload->>'status'='DRAFT'
  AND w.request_hash='edb8cac07e465cc93937efa9230bc9eb00d73d91605bb57864ac93741b5ea5c6'
  AND w.source_hash='b01b9b8c63c634fb15a54e8fe4a518119d2443ad5cef26a2b67e8b1e442dec99'
  AND (w.attempts=0 OR (w.attempts=1 AND w.state IN ('processing','unknown','succeeded')))
  AND NOT EXISTS(SELECT 1 FROM sf_allocations a WHERE a.obligation_id=src.id)
  AND EXISTS(SELECT 1 FROM wf_customer_links l WHERE l.connection_id=c.id
   AND l.party_kind='student' AND l.party_id=st.id AND l.ended_at IS NULL
   AND l.verified_at IS NOT NULL AND l.student_number=st.csmart_no
   AND l.wafeq_organization_id=c.wafeq_organization_id
   AND l.wafeq_contact_id='co_h3SnzgGdRo695Uq4PtShck')
 )) WHERE src.id::text=w.source_id AND src.school_id=s.id$predicate$;
 target text;
BEGIN
 IF current_database()<>'postgres' OR NOT EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd') THEN RAISE EXCEPTION 'authorized_test_environment_required'; END IF;
 SELECT pg_get_functiondef('public._wf_test_operation_allowed(uuid,uuid,uuid,uuid)'::regprocedure) INTO definition;
 IF position('34ef76d6-d158-47f7-aa55-fd18df3acf94' IN definition)>0 THEN RETURN; END IF;
 target := 'EXISTS(SELECT 1 FROM public.sf_obligations src JOIN public.students st ON '||old;
 IF position(target IN definition)=0 THEN RAISE EXCEPTION 'invoice_test_guard_definition_changed'; END IF;
 -- Replace only the invoice branch. Original synthetic payment scope remains byte-for-byte.
 EXECUTE replace(definition,target,'EXISTS(SELECT 1 FROM public.sf_obligations src JOIN public.students st ON '||replacement);
END
$approval$;
NOTIFY pgrst,'reload schema';
