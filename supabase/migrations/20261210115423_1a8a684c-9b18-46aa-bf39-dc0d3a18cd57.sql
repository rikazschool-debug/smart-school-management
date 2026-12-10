CREATE OR REPLACE FUNCTION public._bank_txn_ingest(_account uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_src text:=_p->>'source'; v_tx_src text:=case when _p->>'source' in ('csv','xlsx') then 'statement' else _p->>'source' end; v_key text:=coalesce(_p->>'source_key',_p->>'bank_txn_id',_p->>'bank_ref'); v_dir text:=coalesce(_p->>'direction','in'); dup boolean:=false; conflict boolean:=false; ref_unique boolean:=false;
  v_pacc text:=coalesce(_p->>'payer_account',_p->>'payer_iban'); v_needs boolean:=coalesce((_p->>'needs_review')::boolean,_p->>'bank_txn_id' is null and _p->>'bank_ref' is null); v_bid text:=_p->>'bank_txn_id';
  v_raw jsonb:=coalesce(_p->'raw','{}')-array['payer_account','payer_iban','payer_account_number','account_number','iban','beneficiary_account','beneficiary_iban']; begin
  if v_key is not null then select transaction_id into v_id from bank_transaction_sources where account_id=_account and source=v_src and source_key=v_key; end if;
  -- Same source key is a duplicate only when the money facts agree; otherwise fall through to identity checks (conflict → review).
  if v_id is not null and exists(select 1 from bank_transactions t where t.id=v_id and t.amount=(_p->>'amount')::numeric and t.currency=coalesce(_p->>'currency','SAR') and t.direction=v_dir) then return jsonb_build_object('id',v_id,'duplicate',true,'via','source'); end if;
  v_id:=null;
  perform 1 from bank_accounts where id=_account for update; select b.reference_unique into ref_unique from bank_accounts a join banks b on b.id=a.bank_id where a.id=_account;
  if v_bid is not null then select id into v_id from bank_transactions where account_id=_account and bank_txn_id=v_bid; end if;
  if v_id is not null then
    if exists(select 1 from bank_transactions t where t.id=v_id and t.amount=(_p->>'amount')::numeric and t.currency=coalesce(_p->>'currency','SAR') and t.direction=v_dir) then dup:=true; else conflict:=true; v_needs:=true; v_raw:=v_raw||jsonb_build_object('conflicting_transaction_id',v_id,'conflict','bank_identity'); v_id:=null; v_bid:=null; end if;
  end if;
  if v_id is null and not conflict and _p->>'bank_ref' is not null then
    select id into v_id from bank_transactions where account_id=_account and direction=v_dir and bank_ref=_p->>'bank_ref' limit 1;
    if v_id is not null then
      if ref_unique and exists(select 1 from bank_transactions t where t.id=v_id and t.amount=(_p->>'amount')::numeric and t.currency=coalesce(_p->>'currency','SAR') and t.direction=v_dir) then dup:=true;
      else conflict:=true; v_needs:=true; v_raw:=v_raw||jsonb_build_object('conflicting_transaction_id',v_id,'conflict',case when ref_unique then 'reference_data' else 'reference_not_unique' end); v_id:=null; end if;
    end if;
  end if;
  if not dup then
    insert into bank_transactions(account_id,bank_txn_id,bank_ref,extra_refs,direction,amount,currency,occurred_at,booking_date,value_date,payer_name,payer_account_masked,payer_account_hash,payer_account_enc,description,source,import_id,reversal_of,raw,needs_review,status)
    values(_account,v_bid,_p->>'bank_ref',coalesce(_p->'extra_refs','[]'),v_dir,(_p->>'amount')::numeric,coalesce(_p->>'currency','SAR'),(_p->>'occurred_at')::timestamptz,(_p->>'booking_date')::date,(_p->>'value_date')::date,_p->>'payer_name',public._bank_mask(public._bank_norm(v_pacc)),public._bank_hmac(v_pacc),public._bank_enc(v_pacc),_p->>'description',v_tx_src,(_p->>'import_id')::uuid,(_p->>'reversal_of')::uuid,v_raw,v_needs,case when v_needs then 'verifying' else 'received' end) returning id into v_id;
    if v_dir in ('reversal','return') and nullif(_p->>'reversal_of','') is not null then update bank_transactions set status=case when v_dir='reversal' then 'reversed' else 'returned' end where id=(_p->>'reversal_of')::uuid and status in ('received','confirmed'); end if;
  end if;
  if v_key is not null then insert into bank_transaction_sources(transaction_id,account_id,source,source_key,import_id) values(v_id,_account,v_src,v_key,(_p->>'import_id')::uuid) on conflict do nothing; end if;
  return jsonb_build_object('id',v_id,'duplicate',dup,'review',conflict);
end $function$