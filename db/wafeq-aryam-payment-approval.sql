-- Exact owner approval Dec16 18:31: one existing100 collection, never another payment.
DO $approval$
DECLARE d text;
 old text:='EXISTS(SELECT 1 FROM public.sf_collections src JOIN public.students st ON st.id=src.student_id AND st.is_synthetic WHERE src.id::text=w.source_id AND src.school_id=s.id';
 new text:=$predicate$EXISTS(SELECT 1 FROM public.sf_collections src JOIN public.students st ON st.id=src.student_id AND (st.is_synthetic OR (
 w.id='a112a5d1-d609-430b-a474-d0fae2992863'::uuid
 AND src.id='a5509d42-f735-4f0b-b4fa-f55da2518fbf'::uuid
 AND st.id='9ff7971a-c01c-4fa8-b50f-62336f4b9b8e'::uuid AND st.csmart_no='10021'
 AND c.wafeq_organization_id='org_jCBmR86vFM3esU' AND c.org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074'::uuid
 AND src.amount=100 AND src.method='mada' AND src.paid_at='2026-12-16'::date
 AND w.request_hash='95728df3429b33319a7d10f829a34ac2141e4d7c61e581e77c79392eb30b55c9'
 AND w.source_hash='959df6390f314b92b8dd3edaf23619fecfa7966e7b903d6ffe69c2a1630d67b5'
 AND (w.attempts=0 OR (w.attempts=1 AND w.state IN('processing','unknown','succeeded')))
 AND EXISTS(SELECT 1 FROM wf_customer_links l WHERE l.connection_id=c.id AND l.party_kind='student' AND l.party_id=st.id AND l.ended_at IS NULL AND l.verified_at IS NOT NULL AND l.student_number=st.csmart_no AND l.wafeq_organization_id=c.wafeq_organization_id AND l.wafeq_contact_id='co_h3SnzgGdRo695Uq4PtShck')
 )) WHERE src.id::text=w.source_id AND src.school_id=s.id$predicate$;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd') THEN RAISE EXCEPTION 'authorized_test_environment_required'; END IF;
 SELECT pg_get_functiondef('public._wf_test_operation_allowed(uuid,uuid,uuid,uuid)'::regprocedure) INTO d;
 IF position('a112a5d1-d609-430b-a474-d0fae2992863' IN d)>0 THEN RETURN; END IF;
 IF position(old IN d)=0 THEN RAISE EXCEPTION 'payment_test_guard_definition_changed'; END IF;
 EXECUTE replace(d,old,new);
END $approval$;
NOTIFY pgrst,'reload schema';
