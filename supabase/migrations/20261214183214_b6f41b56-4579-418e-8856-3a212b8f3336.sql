CREATE OR REPLACE FUNCTION public._sf_post_payload(_collection uuid, _connection uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c record; st record; gd record; o record; t record; v_contact text; lines jsonb:='[]'; issues jsonb:='[]'; a record; m jsonb; k text; fee numeric:=0; fee_vat numeric:=0;
BEGIN
 SELECT * INTO c FROM sf_collections WHERE id=_collection; IF c.id IS NULL THEN RETURN jsonb_build_object('ok',false,'issues','["collection_missing"]'); END IF;
 SELECT * INTO st FROM students WHERE id=c.student_id;
 SELECT g.full_name, g.national_id INTO gd FROM student_guardians sg JOIN guardians g ON g.id=sg.guardian_id WHERE sg.student_id=c.student_id ORDER BY sg.created_at LIMIT 1;
 SELECT wafeq_contact_id INTO v_contact FROM wf_customer_links WHERE connection_id=_connection AND party_kind='student' AND party_id=c.student_id AND status='active' LIMIT 1;
 IF v_contact IS NULL THEN issues:=issues||'["student_customer_unlinked"]'; END IF;
 IF gd.full_name IS NULL THEN issues:=issues||'["guardian_missing"]'; ELSIF gd.national_id IS NULL THEN issues:=issues||'["guardian_id_missing"]'; END IF;
 FOR a IN SELECT al.amount, b.kind, b.term FROM sf_allocations al JOIN sf_obligations b ON b.id=al.obligation_id WHERE al.collection_id=c.id LOOP
  k := CASE WHEN a.kind IN ('tuition','transport') THEN 'revenue.'||a.kind ELSE 'revenue.extra' END;
  SELECT value INTO m FROM wf_mappings WHERE connection_id=_connection AND category='revenue' AND key=k AND approved AND disabled_at IS NULL AND cancelled_at IS NULL AND (school_id IS NULL OR school_id=c.school_id) ORDER BY school_id NULLS LAST LIMIT 1;
  IF m IS NULL THEN issues:=issues||jsonb_build_array('mapping_missing:'||k); END IF;
  lines := lines||jsonb_build_object('kind',a.kind,'term',a.term,'amount',a.amount,'account',m->>'account_id','item',m->>'item_id',
    'tax_rate', CASE WHEN a.kind='tuition' AND st.education_tax_citizenship='citizen' AND st.education_tax_verified_at IS NOT NULL THEN m->>'citizen_tax_rate_id' ELSE m->>'tax_rate_id' END,
    'exemption_reason', CASE WHEN a.kind='tuition' AND st.education_tax_citizenship='citizen' AND st.education_tax_verified_at IS NOT NULL THEN m->>'citizen_exemption_reason' END);
 END LOOP;
 IF jsonb_array_length(lines)=0 THEN issues:=issues||'["no_allocations"]'; END IF;
 SELECT * INTO o FROM sf_outlets WHERE id=c.outlet_id;
 IF o.id IS NULL THEN issues:=issues||'["outlet_missing"]'; ELSIF o.wafeq_account_id IS NULL THEN issues:=issues||'["payment_account_missing"]'; END IF;
 IF o.kind='pos' THEN
  SELECT * INTO t FROM sf_pos_tariffs WHERE outlet_id=o.id AND (method_id IS NULL OR method_id=c.method_id) AND starts<=c.paid_at::date AND (ends IS NULL OR ends>=c.paid_at::date) ORDER BY starts DESC LIMIT 1;
  IF t.id IS NULL THEN issues:=issues||'["pos_tariff_missing"]'; ELSE
   fee := round(greatest(coalesce(t.min_fee,0), least(coalesce(t.max_fee,1e12), c.amount*t.fee_pct/100 + t.fee_fixed)),2);
   fee_vat := round(fee*t.vat_pct/100,2); END IF;
  IF o.fee_wafeq_account IS NULL OR o.fee_vat_wafeq_account IS NULL THEN issues:=issues||'["commission_accounts_missing"]'; END IF;
 END IF;
 RETURN jsonb_build_object('ok',jsonb_array_length(issues)=0,'issues',issues,
  'invoice',jsonb_build_object('contact',v_contact,'customer_kind','student','student',st.full_name,'student_national_id',st.national_id,
     'notes','ولي الأمر: '||coalesce(gd.full_name,'—')||' — هوية: '||coalesce(gd.national_id,'—'),'date',c.paid_at::date,'reference',c.id,'lines',lines),
  'payment',jsonb_build_object('contact',v_contact,'amount',c.amount,'account',o.wafeq_account_id,'date',c.paid_at::date,'reference',c.id),
  'commission',CASE WHEN o.kind='pos' THEN jsonb_build_object('fee',fee,'fee_vat',fee_vat,'net',c.amount-fee-fee_vat,'debit_fee',o.fee_wafeq_account,'debit_vat',o.fee_vat_wafeq_account,'credit',o.wafeq_account_id) END);
END $$;
REVOKE ALL ON FUNCTION public._sf_post_payload(uuid,uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sf_post_payload(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.sf_post_test_run(_connection uuid, _limit integer DEFAULT 50)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_org uuid; c record; g jsonb; p jsonb; src jsonb; v_op uuid; res jsonb := '[]'; n_ok int:=0; n_bad int:=0;
BEGIN
 SELECT org_id INTO v_org FROM wf_connections WHERE id=_connection;
 IF v_org IS NULL OR NOT is_org_owner(v_org) THEN RAISE EXCEPTION 'للمدير النظام فقط' USING errcode='42501'; END IF;
 FOR c IN SELECT sc.id, sc.amount FROM sf_collections sc JOIN students s ON s.id=sc.student_id AND s.is_synthetic
   WHERE sc.org_id=v_org AND sc.wafeq_id IS NULL AND sc.status<>'reversed' ORDER BY sc.paid_at LIMIT least(greatest(_limit,1),200) LOOP
  g := sf_post_gate(c.id); p := _sf_post_payload(c.id,_connection);
  g := jsonb_build_object('ok',(g->>'ok')::boolean AND (p->>'ok')::boolean,'issues',coalesce(g->'issues','[]')||(p->'issues'));
  IF (g->>'ok')::boolean THEN
   BEGIN
    src := _wf_source(v_org,'sf_collections',c.id);
    v_op := _wf_stage_preview(auth.uid(),v_org,_connection,'sf_collections',c.id,encode(extensions.digest(src::text,'sha256'),'hex'),'payment.create',
      p||jsonb_build_object('_simulation_blockers',jsonb_build_array('isolated_test_mode')),'{}'::jsonb);
    n_ok:=n_ok+1; res := res||jsonb_build_object('collection',c.id,'staged',v_op,'payload',p);
   EXCEPTION WHEN others THEN n_bad:=n_bad+1; res := res||jsonb_build_object('collection',c.id,'issues',jsonb_build_array(SQLERRM)); END;
  ELSE n_bad:=n_bad+1; res := res||jsonb_build_object('collection',c.id,'issues',g->'issues','payload',p); END IF;
 END LOOP;
 INSERT INTO sf_channel_log(org_id,action,data,actor) VALUES(v_org,'post_test_run',jsonb_build_object('connection',_connection,'synthetic_only',true,'staged',n_ok,'blocked',n_bad,'external_send',false),auth.uid());
 RETURN jsonb_build_object('staged',n_ok,'blocked',n_bad,'external_send',false,'synthetic_only',true,'items',res);
END $function$;