DO $patch$
DECLARE d text; old text;
BEGIN
 d:=pg_get_functiondef('public._sf_return_payload(uuid,uuid)'::regprocedure);
 old:='l record; v_contact text;'; if strpos(d,old)=0 then raise exception 'return declaration changed'; end if;
 d:=replace(d,old,'l record; v_contact text; original_invoice jsonb; original_id text;');
 old:='  notes:=notes||jsonb_build_object'; if strpos(d,old)=0 then raise exception 'return body changed'; end if;
 d:=replace(d,old,$part$  original_invoice:=NULL;original_id:=NULL;
  SELECT w.request_payload,w.wafeq_id INTO original_invoice,original_id FROM wf_operations w WHERE w.connection_id=_connection AND w.source_type='sf_obligations' AND w.source_id=l.obligation_id AND w.operation='invoice.create' AND w.state='succeeded' AND w.wafeq_id IS NOT NULL ORDER BY w.created_at LIMIT 1;
  IF original_id IS NULL THEN issues:=issues||jsonb_build_array('original_invoice_snapshot_required:'||l.obligation_id); END IF;
  IF original_invoice IS NOT NULL AND jsonb_array_length(coalesce(original_invoice->'line_items','[]'))<>1 THEN issues:=issues||'["original_line_allocation_required"]'; END IF;
  notes:=notes||jsonb_build_object$part$);
 old:='''document'',''credit_note'',''tax'',''as_original_invoice'''; if strpos(d,old)=0 then raise exception 'return tax marker changed'; end if;
 d:=replace(d,old,'''document'',''credit_note'',''original_invoice'',original_id,''original_line'',original_invoice#>''{line_items,0}'',''original_discount_amount'',original_invoice->''discount_amount'',''original_discount_account'',original_invoice->''discount_account'',''tax_amount_type'',original_invoice->''tax_amount_type''');
 execute d;
END $patch$;