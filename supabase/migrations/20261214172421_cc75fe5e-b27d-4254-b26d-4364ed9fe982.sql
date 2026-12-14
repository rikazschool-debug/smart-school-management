CREATE OR REPLACE FUNCTION public.sf_post_test_run(_connection uuid, _limit int DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_org uuid; c record; g jsonb; v_contact text; src jsonb; v_op uuid; res jsonb := '[]'; n_ok int:=0; n_bad int:=0;
BEGIN
 SELECT org_id INTO v_org FROM wf_connections WHERE id=_connection;
 IF v_org IS NULL OR NOT is_org_owner(v_org) THEN RAISE EXCEPTION 'للمدير النظام فقط' USING errcode='42501'; END IF;
 FOR c IN SELECT id, student_id, amount FROM sf_collections WHERE org_id=v_org AND wafeq_id IS NULL AND status<>'reversed' ORDER BY paid_at LIMIT least(greatest(_limit,1),200) LOOP
  g := sf_post_gate(c.id);
  SELECT wafeq_contact_id INTO v_contact FROM wf_customer_links WHERE connection_id=_connection AND party_kind='student' AND party_id=c.student_id AND status='active' LIMIT 1;
  IF v_contact IS NULL THEN g := jsonb_build_object('ok',false,'issues',coalesce(g->'issues','[]')||'["student_customer_unlinked"]'); END IF;
  IF (g->>'ok')::boolean THEN
   BEGIN
    src := _wf_source(v_org,'sf_collections',c.id);
    v_op := _wf_stage_preview(auth.uid(),v_org,_connection,'sf_collections',c.id,encode(extensions.digest(src::text,'sha256'),'hex'),'payment.create',
      jsonb_build_object('contact',v_contact,'amount',c.amount,'_simulation_blockers',jsonb_build_array('isolated_test_mode')),'{}'::jsonb);
    n_ok:=n_ok+1; res := res||jsonb_build_object('collection',c.id,'staged',v_op);
   EXCEPTION WHEN others THEN n_bad:=n_bad+1; res := res||jsonb_build_object('collection',c.id,'issues',jsonb_build_array(SQLERRM)); END;
  ELSE n_bad:=n_bad+1; res := res||jsonb_build_object('collection',c.id,'issues',g->'issues'); END IF;
 END LOOP;
 INSERT INTO sf_channel_log(org_id,action,data,actor_id) VALUES(v_org,'post_test_run',jsonb_build_object('connection',_connection,'staged',n_ok,'blocked',n_bad,'external_send',false),auth.uid());
 RETURN jsonb_build_object('staged',n_ok,'blocked',n_bad,'external_send',false,'items',res);
END $f$;
REVOKE ALL ON FUNCTION public.sf_post_test_run(uuid,int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_post_test_run(uuid,int) TO authenticated, service_role;