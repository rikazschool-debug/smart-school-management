DO $patch$
DECLARE d text; old text; addtext text;
BEGIN
 d:=pg_get_functiondef('public._wf_fin_claim(uuid,uuid,uuid,uuid)'::regprocedure);
 old:='if o.attempts>=5 or o.id is null'; if strpos(d,old)=0 then raise exception 'claim changed'; end if;
 execute replace(d,old,'if o.last_error=''dead_letter'' or o.attempts>=5 or o.id is null');
 d:=pg_get_functiondef('public._wf_source(uuid,text,uuid)'::regprocedure);
 old:='return v;'; if strpos(d,old)=0 then raise exception 'source changed'; end if;
 addtext:=$part$
 if _type='sf_obligations' then
  v:=v||coalesce((select jsonb_build_object('date',coalesce(o.due_date,current_date),'service_key',case when o.kind like 'extra:%' then 'revenue.extra.'||(select f.type_id from sf_extra_fees f where f.id=split_part(o.kind,':',2)::uuid) else 'revenue.'||o.kind end,'opening_balance',exists(select 1 from sf_carries x where x.obligation_id=o.id),'guardian_name',g.full_name,'guardian_national_id',g.national_id,'synthetic',st.is_synthetic) from sf_obligations o join students st on st.id=o.student_id left join lateral(select gd.full_name,gd.national_id from student_guardians sg join guardians gd on gd.id=sg.guardian_id where sg.student_id=st.id and sg.verified order by sg.created_at limit 1) g on true where o.id=_id),'{}'::jsonb);
 elsif _type='sf_collections' then
  v:=v||coalesce((select jsonb_build_object('outlet_id',c.outlet_id,'method_id',c.method_id,'pos_tariff',c.pos_tariff,'synthetic',st.is_synthetic,'guardian_name',g.full_name,'guardian_national_id',g.national_id) from sf_collections c join students st on st.id=c.student_id left join lateral(select gd.full_name,gd.national_id from student_guardians sg join guardians gd on gd.id=sg.guardian_id where sg.student_id=st.id and sg.verified order by sg.created_at limit 1) g on true where c.id=_id),'{}'::jsonb);
 end if;
 return v;$part$;
 execute replace(d,old,addtext);
 d:=pg_get_functiondef('public._wf_snapshot(uuid,jsonb)'::regprocedure);
 old:='return jsonb_build_object(''mappings'',maps,''school_link'',link);'; if strpos(d,old)=0 then raise exception 'snapshot changed'; end if;
 execute replace(d,old,$part$return jsonb_build_object('mappings',maps,'school_link',link,
 'linked_student_customer',(select jsonb_build_object('contact_id',l.wafeq_contact_id,'student_id',l.party_id,'status',l.status) from wf_customer_links l where l.connection_id=_connection and l.party_kind='student' and l.party_id=nullif(src->>'student_id','')::uuid and l.status='linked' limit 1),
 'collection_outlet',(select jsonb_build_object('id',o.id,'active',o.active,'school_id',o.school_id,'account_id',o.wafeq_account_id,'account_valid',exists(select 1 from wf_reference r where r.connection_id=_connection and r.external_id=o.wafeq_account_id and r.removed_at is null and coalesce(r.payload->>'is_active','true')='true' and (r.resource='payment_accounts' or (r.resource='accounts' and r.payload->>'is_payment_enabled'='true' and r.payload->>'classification'='ASSET')))) from sf_outlets o where o.id=nullif(src->>'outlet_id','')::uuid));$part$);
 d:=pg_get_functiondef('public._sf_post_payload(uuid,uuid)'::regprocedure);
 old:='b.amount ob_amount'; if strpos(d,old)=0 then raise exception 'amount changed'; end if;
 d:=replace(d,old,'(public._sf_balance(b.id)->>''net'')::numeric ob_amount');
 old:='IF gd.national_id IS NULL'; d:=replace(d,old,'IF nullif(gd.national_id,'''') IS NULL');
 d:=replace(d,'st.education_tax_citizenship=''citizen''','st.education_tax_citizenship=''saudi''');
 old:='  ''invoice'',jsonb_build_object'; if strpos(d,old)=0 then raise exception 'invoice changed'; end if;
 d:=replace(d,old,'  ''invoice'',jsonb_build_object');
 old:='''student_national_id'',st.national_id,'; if strpos(d,old)=0 then raise exception 'guardian insert changed'; end if;
 d:=replace(d,old,old||'''guardian_name'',gd.full_name,''guardian_national_id'',gd.national_id,''custom_fields'',jsonb_build_object(''اسم ولي الأمر'',gd.full_name,''رقم هوية ولي الأمر'',gd.national_id),');
 old:=' IF jsonb_array_length(lines)=0 THEN'; if strpos(d,old)=0 then raise exception 'payload gate changed'; end if;
 d:=replace(d,old,$part$ IF c.method='bank' AND NOT coalesce((_wf_source(c.org_id,'sf_collections',c.id)->>'transfer_approved')::boolean,false) THEN issues:=issues||'["accountant_approval_required"]'; END IF;
 IF jsonb_array_length(lines)=0 THEN$part$);
 execute d;
 d:=pg_get_functiondef('public._sf_reversal_payload(uuid,uuid)'::regprocedure);
 old:='DECLARE c record; p jsonb;'; if strpos(d,old)=0 then raise exception 'reversal changed'; end if;
 d:=replace(d,old,'DECLARE c record; p jsonb; original_invoice jsonb; original_id text;');
 old:=' p := _sf_post_payload(_collection,_connection);'; if strpos(d,old)=0 then raise exception 'reversal body changed'; end if;
 d:=replace(d,old,$part$ p := _sf_post_payload(_collection,_connection);
 SELECT w.request_payload,w.wafeq_id INTO original_invoice,original_id FROM wf_operations w WHERE w.connection_id=_connection AND w.source_type='sf_obligations' AND w.operation='invoice.create' AND w.state='succeeded' AND w.wafeq_id IS NOT NULL AND w.source_id IN (SELECT obligation_id FROM sf_allocations WHERE collection_id=c.id) ORDER BY w.created_at LIMIT 1;
 IF original_id IS NULL THEN p:=jsonb_set(p,'{ok}','false'::jsonb); p:=jsonb_set(p,'{issues}',coalesce(p->'issues','[]')||'["original_invoice_snapshot_required"]'); END IF;
 p:=jsonb_set(p,'{issues}',coalesce(p->'issues','[]')||'["refund_evidence_required"]'); p:=jsonb_set(p,'{ok}','false'::jsonb);$part$);
 d:=replace(d,'''original_reference'',c.id','''original_reference'',original_id');
 d:=replace(d,'''lines'',p#>''{invoice,lines}''','''lines'',original_invoice->''line_items''');
 d:=replace(d,'''refund'',jsonb_build_object','''refund_preview_unapproved'',jsonb_build_object');
 execute d;
 d:=pg_get_functiondef('public.sf_post_test_run(uuid,integer)'::regprocedure);
 old:=' FOR c IN SELECT'; if strpos(d,old)=0 then raise exception 'test stage changed'; end if;
 d:=replace(d,old,$part$ IF NOT EXISTS(SELECT 1 FROM wf_connections WHERE id=_connection AND name='اختبار' AND environment='demo' AND status='connected' AND NOT financial_posting_enabled) THEN RAISE EXCEPTION 'isolated_test_connection_required'; END IF;
 FOR c IN SELECT$part$);
 old:='WHERE sc.org_id=v_org AND sc.wafeq_id IS NULL'; if strpos(d,old)=0 then raise exception 'test scope changed'; end if;
 d:=replace(d,old,'WHERE sc.school_id=''aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427''::uuid AND sc.org_id=v_org AND sc.wafeq_id IS NULL'); execute d;
END $patch$;