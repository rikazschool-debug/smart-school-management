do $$declare d text; begin
 d:=pg_get_functiondef('public._wf_stage_preview(uuid,uuid,uuid,text,uuid,text,text,jsonb,jsonb)'::regprocedure);
 d:=replace(d,$q$if not _operation=any(array['invoice.create','payment.create','bill.create','expense.create','credit.create','credit.apply','opening.review','contact.create','purchaseOrder.create','journal.create','debit.create']) then$q$,$q$if not (_operation=any(array['invoice.create','payment.create','bill.create','expense.create','credit.create','credit.apply','debit.apply','opening.review','contact.create','contact.update','purchaseOrder.create','journal.create','debit.create']) or _operation~'^journey\.[A-Za-z0-9_.:-]{1,160}$') then$q$);
 execute d;
 d:=pg_get_functiondef('public._wf_operation_bind(uuid,uuid,uuid,uuid,jsonb)'::regprocedure);
 d:=replace(d,$q$p~'^(contact|invoice|bill|credit_note|debit_note|purchase_order|prepayment_invoice)$'$q$,$q$p~'^(contact|invoice|bill|credit_note|debit_note|purchase_order|prepayment_invoice|_original_document_id)$'$q$);
 d:=replace(d,'dependency_ids=deps,','dependency_ids=(select coalesce(array_agg(distinct x),''{}''::uuid[]) from unnest(o.dependency_ids||deps) x),');
 execute d;
 d:=pg_get_functiondef('public._wf_event_read_finish(uuid,uuid,uuid,integer,uuid,text,text,boolean)'::regprocedure);
 d:=replace(d,'attempts=attempts+1,processed_at=now()','processed_at=now()'); execute d;
end$$;