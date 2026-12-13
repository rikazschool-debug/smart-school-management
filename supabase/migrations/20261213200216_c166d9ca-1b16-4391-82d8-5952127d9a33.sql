do $$declare d text; anchor text; extra text; begin
 d:=pg_get_functiondef('public.wf_mapping_save(uuid,uuid,jsonb)'::regprocedure);
 anchor:=$q$if _id is not null then$q$;
 extra:=$q$if nullif(val->>'invoice_id','') is not null and not exists(select 1 from wf_reference r where r.connection_id=c.id and r.resource='invoices' and r.external_id=val->>'invoice_id') then raise exception 'original_invoice_outside_connection'; end if;
 if nullif(val->>'credit_note_id','') is not null and not exists(select 1 from wf_reference r where r.connection_id=c.id and r.resource='credit_notes' and r.external_id=val->>'credit_note_id') then raise exception 'original_credit_outside_connection'; end if;
 if nullif(val->>'bill_id','') is not null and not exists(select 1 from wf_reference r where r.connection_id=c.id and r.resource='bills' and r.external_id=val->>'bill_id') then raise exception 'original_bill_outside_connection'; end if;
 if nullif(val->>'debit_note_id','') is not null and not exists(select 1 from wf_reference r where r.connection_id=c.id and r.resource='debit_notes' and r.external_id=val->>'debit_note_id') then raise exception 'original_debit_outside_connection'; end if;
 if cat='policy' and k in('D09','D12') and exists(select 1 from jsonb_each_text(val) v where v.key in('debit_account','credit_account','settlement_debit_account','settlement_credit_account') and v.value<>'' and not exists(select 1 from wf_reference r where r.connection_id=c.id and r.resource='accounts' and r.external_id=v.value)) then raise exception 'journal_account_outside_connection'; end if;
 $q$;
 if position(anchor in d)=0 then raise exception 'mapping_patch_target_missing'; end if;
 execute replace(d,anchor,extra||anchor);
end$$;