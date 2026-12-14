CREATE OR REPLACE FUNCTION public._sf_post_payload(_collection uuid, _connection uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c record; st record; gd record; o record; t record; v_contact text; lines jsonb:='[]'; issues jsonb:='[]'; a record; m jsonb; k text; fee numeric:=0; fee_vat numeric:=0; disc numeric; is_open boolean; cat text;
BEGIN
 SELECT * INTO c FROM sf_collections WHERE id=_collection; IF c.id IS NULL THEN RETURN jsonb_build_object('ok',false,'issues','["collection_missing"]'); END IF;
 SELECT * INTO st FROM students WHERE id=c.student_id;
 SELECT g.full_name, g.national_id INTO gd FROM student_guardians sg JOIN guardians g ON g.id=sg.guardian_id WHERE sg.student_id=c.student_id ORDER BY sg.created_at LIMIT 1;
 SELECT wafeq_contact_id INTO v_contact FROM wf_customer_links WHERE connection_id=_connection AND party_kind='student' AND party_id=c.student_id AND status='linked' LIMIT 1;
 IF v_contact IS NULL THEN issues:=issues||'["student_customer_unlinked"]'; END IF;
 IF gd.full_name IS NULL THEN issues:=issues||'["guardian_missing"]'; ELSIF gd.national_id IS NULL THEN issues:=issues||'["guardian_id_missing"]'; END IF;
 FOR a IN SELECT al.amount, b.kind, b.term, b.original, b.amount ob_amount, b.id ob_id FROM sf_allocations al JOIN sf_obligations b ON b.id=al.obligation_id WHERE al.collection_id=c.id LOOP
  is_open := a.kind='credit' OR EXISTS(SELECT 1 FROM sf_carries x WHERE x.obligation_id=a.ob_id);
  IF is_open THEN cat:='receivable'; k:='receivable.opening';
  ELSE cat:='revenue'; k := CASE WHEN a.kind IN ('tuition','transport') THEN 'revenue.'||a.kind
     ELSE 'revenue.extra:'||coalesce((SELECT f.type_id::text FROM sf_extra_fees f WHERE f.id::text=split_part(a.kind,':',2)),'unknown') END; END IF;
  m:=NULL;
  SELECT value INTO m FROM wf_mappings WHERE connection_id=_connection AND category=cat AND key=k AND approved AND disabled_at IS NULL AND cancelled_at IS NULL AND (school_id IS NULL OR school_id=c.school_id) ORDER BY school_id NULLS LAST LIMIT 1;
  IF m IS NULL AND a.kind LIKE 'extra:%' THEN
   SELECT value INTO m FROM wf_mappings WHERE connection_id=_connection AND category='revenue' AND key='revenue.extra' AND approved AND disabled_at IS NULL AND cancelled_at IS NULL AND (school_id IS NULL OR school_id=c.school_id) ORDER BY school_id NULLS LAST LIMIT 1;
  END IF;
  IF m IS NULL THEN issues:=issues||jsonb_build_array('mapping_missing:'||k); END IF;
  disc := CASE WHEN NOT is_open AND coalesce(a.original,a.ob_amount)>a.ob_amount AND a.ob_amount>0 THEN round((a.original-a.ob_amount)*a.amount/a.ob_amount,2) ELSE 0 END;
  lines := lines||jsonb_build_object('kind',a.kind,'term',a.term,'amount',a.amount,'gross',a.amount+disc,'discount',disc,'opening_balance',is_open,
    'account',m->>'account_id','item',m->>'item_id',
    'tax_rate', CASE WHEN is_open THEN NULL WHEN a.kind='tuition' AND st.education_tax_citizenship='citizen' AND st.education_tax_verified_at IS NOT NULL THEN m->>'citizen_tax_rate_id' ELSE m->>'tax_rate_id' END,
    'exemption_reason', CASE WHEN NOT is_open AND a.kind='tuition' AND st.education_tax_citizenship='citizen' AND st.education_tax_verified_at IS NOT NULL THEN m->>'citizen_exemption_reason' END);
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
     'notes','ولي الأمر: '||coalesce(gd.full_name,'—')||' — هوية: '||coalesce(gd.national_id,'—'),'date',c.paid_at::date,'reference',c.id,
     'lines',(SELECT coalesce(jsonb_agg(x),'[]') FROM jsonb_array_elements(lines) x WHERE NOT (x->>'opening_balance')::boolean)),
  'opening_settlement',(SELECT coalesce(jsonb_agg(x),'[]') FROM jsonb_array_elements(lines) x WHERE (x->>'opening_balance')::boolean),
  'payment',jsonb_build_object('contact',v_contact,'amount',c.amount,'account',o.wafeq_account_id,'date',c.paid_at::date,'reference',c.id),
  'commission',CASE WHEN o.kind='pos' THEN jsonb_build_object('fee',fee,'fee_vat',fee_vat,'net',c.amount-fee-fee_vat,'debit_fee',o.fee_wafeq_account,'debit_vat',o.fee_vat_wafeq_account,'credit',o.wafeq_account_id) END);
END $function$;

CREATE OR REPLACE FUNCTION public._sf_return_payload(_return uuid, _connection uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; issues jsonb:='[]'; notes jsonb:='[]'; l record; v_contact text;
BEGIN
 SELECT * INTO r FROM sf_collection_returns WHERE id=_return; IF r.id IS NULL THEN RETURN jsonb_build_object('ok',false,'issues','["return_missing"]'); END IF;
 FOR l IN SELECT rl.*, b.kind FROM sf_collection_return_lines rl LEFT JOIN sf_obligations b ON b.id=rl.obligation_id WHERE rl.return_id=r.id LOOP
  SELECT wafeq_contact_id INTO v_contact FROM wf_customer_links WHERE connection_id=_connection AND party_kind='student' AND party_id=l.student_id AND status='linked' LIMIT 1;
  IF v_contact IS NULL THEN issues:=issues||'["student_customer_unlinked"]'; END IF;
  notes:=notes||jsonb_build_object('contact',v_contact,'student_id',l.student_id,'original_collection',l.collection_id,'kind',l.kind,'amount',l.amount,'document','credit_note','tax','as_original_invoice');
 END LOOP;
 IF jsonb_array_length(notes)=0 THEN issues:=issues||'["no_lines"]'; END IF;
 RETURN jsonb_build_object('ok',jsonb_array_length(issues)=0,'issues',issues,'reason',r.reason,'amount',r.amount,'credit_notes',notes);
END $function$;

CREATE OR REPLACE FUNCTION public._sf_mapping_needs(_connection uuid, _school uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT coalesce(jsonb_agg(jsonb_build_object('key',k,'category',cat,'label',lbl) ORDER BY k),'[]') FROM (
   SELECT DISTINCT 'revenue.extra:'||t.id::text k,'revenue' cat, t.name lbl FROM sf_extra_types t JOIN sf_extra_fees f ON f.type_id=t.id WHERE f.school_id=_school
   UNION ALL SELECT 'revenue.extra','revenue','رسوم إضافية (عام)'
   UNION ALL SELECT 'receivable.opening','receivable','أرصدة افتتاحية') n
 WHERE NOT EXISTS (SELECT 1 FROM wf_mappings w WHERE w.connection_id=_connection AND w.key=n.k AND w.approved AND w.disabled_at IS NULL AND w.cancelled_at IS NULL);
$function$;

REVOKE ALL ON FUNCTION public._sf_return_payload(uuid,uuid), public._sf_mapping_needs(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sf_return_payload(uuid,uuid), public._sf_mapping_needs(uuid,uuid) TO service_role;