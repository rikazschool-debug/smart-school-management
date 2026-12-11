-- Honor an already-granted reverse action inside an enabled synthetic finance scope only.
-- _sf_ok is deliberately unchanged; ordinary/closed schools retain their legacy authorization.
CREATE OR REPLACE FUNCTION public.sf_reverse(_student uuid,_collection uuid,_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s uuid; test_ready boolean;
BEGIN
 SELECT school_id INTO s FROM sf_collections WHERE id=_collection AND student_id=_student FOR UPDATE;
 IF s IS NULL THEN RAISE EXCEPTION 'Collection unavailable' USING ERRCODE='42501'; END IF;
 IF NOT _bank_fin_scope_school(s) THEN
  PERFORM _sf_reverse_pre_bank89(_student,_collection,_reason); RETURN;
 END IF;
 IF EXISTS(SELECT 1 FROM bank_collection_links WHERE collection_id=_collection) THEN
  RAISE EXCEPTION 'Bank-linked collection requires bank reversal evidence';
 END IF;
 SELECT coalesce((SELECT ready AND project_ref='czoaudsfbinpkwqsmhrd' FROM private.bank_test_environment WHERE id),false) INTO test_ready;
 IF NOT test_ready THEN
  PERFORM _sf_reverse_pre_bank89(_student,_collection,_reason); RETURN;
 END IF;
 PERFORM _bank_fin_gate();
 IF NOT coalesce(auth.uid() IS NOT NULL AND EXISTS(
  SELECT 1 FROM schools sc JOIN organizations org ON org.id=sc.org_id
  WHERE sc.id=s AND sc.is_active AND org.is_active AND section_enabled(sc.org_id,'finance')
   AND (is_org_owner(sc.org_id) OR perm_allows(sc.id,'student_finance','reverse'))
 ),false) THEN RAISE EXCEPTION 'Manual reversal permission required' USING ERRCODE='42501'; END IF;
 PERFORM _sf_reverse_core(_student,_collection,_reason);
END $$;
REVOKE ALL ON FUNCTION public.sf_reverse(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sf_reverse(uuid,uuid,text) TO authenticated,service_role;
