create or replace function public._perm_valid_pre_bank04(_section text,_action text,_scope text) returns boolean language sql stable set search_path=public as $$
  select case when _section in ('au_view','au_manage','au_control','au_data')
    then exists(select 1 from _au_perm_list() p where p.sec=_section and p.act=_action) and (_scope is null or _scope='org')
    else _perm_valid_pre_au(_section,_action,_scope) end
$$;
create or replace function public._perm_valid(_section text,_action text,_scope text) returns boolean language sql stable set search_path=public as $$
  select case when _section='bank_reconciliation'
    then _action in ('view','import') and (_scope is null or _scope in ('branch','org'))
    else _perm_valid_pre_bank04(_section,_action,_scope) end
$$;

create or replace function public._bank_txn_ingest(_account uuid,_p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_src text:=_p->>'source'; v_tx_src text:=case when _p->>'source' in ('csv','xlsx') then 'statement' else _p->>'source' end;
  v_key text:=coalesce(_p->>'source_key',_p->>'bank_txn_id',_p->>'bank_ref'); v_dir text:=coalesce(_p->>'direction','in'); dup boolean:=false;
  v_pacc text:=coalesce(_p->>'payer_account',_p->>'payer_iban'); v_needs boolean:=coalesce((_p->>'needs_review')::boolean,_p->>'bank_txn_id' is null and _p->>'bank_ref' is null);
  v_raw jsonb:=coalesce(_p->'raw','{}')-array['payer_account','payer_iban','payer_account_number','account_number','iban','beneficiary_account','beneficiary_iban']; begin
  if v_key is not null then select transaction_id into v_id from bank_transaction_sources where account_id=_account and source=v_src and source_key=v_key; end if;
  if v_id is not null then return jsonb_build_object('id',v_id,'duplicate',true,'via','source'); end if;
  perform 1 from bank_accounts where id=_account for update;
  if _p->>'bank_txn_id' is not null then select id into v_id from bank_transactions where account_id=_account and bank_txn_id=_p->>'bank_txn_id'; end if;
  if v_id is null and _p->>'bank_ref' is not null then select id into v_id from bank_transactions where account_id=_account and direction=v_dir and bank_ref=_p->>'bank_ref'; end if;
  if v_id is not null then
    dup:=true;
    if (select amount from bank_transactions where id=v_id)<>(_p->>'amount')::numeric then
      insert into bank_events(entity,entity_id,action,after_data) values('bank_transactions',v_id,'conflict',jsonb_build_object('source',v_src,'amount',_p->'amount'));
      update bank_transactions set needs_review=true where id=v_id;
    end if;
  else
    insert into bank_transactions(account_id,bank_txn_id,bank_ref,extra_refs,direction,amount,currency,occurred_at,booking_date,value_date,payer_name,payer_account_masked,payer_account_hash,payer_account_enc,description,source,import_id,reversal_of,raw,needs_review,status)
    values(_account,_p->>'bank_txn_id',_p->>'bank_ref',coalesce(_p->'extra_refs','[]'),v_dir,(_p->>'amount')::numeric,coalesce(_p->>'currency','SAR'),(_p->>'occurred_at')::timestamptz,(_p->>'booking_date')::date,(_p->>'value_date')::date,
      _p->>'payer_name',public._bank_mask(public._bank_norm(v_pacc)),public._bank_hmac(v_pacc),public._bank_enc(v_pacc),_p->>'description',v_tx_src,(_p->>'import_id')::uuid,(_p->>'reversal_of')::uuid,v_raw,v_needs,
      case when v_needs then 'verifying' else 'received' end) returning id into v_id;
    if v_dir in ('reversal','return') and nullif(_p->>'reversal_of','') is not null then
      update bank_transactions set status=case when v_dir='reversal' then 'reversed' else 'returned' end
      where id=(_p->>'reversal_of')::uuid and status in ('received','confirmed');
    end if;
  end if;
  if v_key is not null then insert into bank_transaction_sources(transaction_id,account_id,source,source_key,import_id) values(v_id,_account,v_src,v_key,(_p->>'import_id')::uuid) on conflict do nothing; end if;
  return jsonb_build_object('id',v_id,'duplicate',dup);
end $$;
revoke all on function public._bank_txn_ingest(uuid,jsonb) from public,anon,authenticated; grant execute on function public._bank_txn_ingest(uuid,jsonb) to service_role;