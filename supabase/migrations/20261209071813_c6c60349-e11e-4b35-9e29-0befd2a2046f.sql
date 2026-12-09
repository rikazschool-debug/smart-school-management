create or replace function public.bank_account_save(_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_school uuid:=(_p->>'school_id')::uuid; v_org uuid:=public.school_org(v_school); v_id uuid:=(_p->>'id')::uuid; v_bank uuid; v_code text; v_number text:=nullif(_p->>'account_number',''); v_synth boolean; begin
  if v_org is null or not public.is_org_owner(v_org) then raise exception 'not allowed' using errcode='42501'; end if;
  if coalesce(trim(_p->>'beneficiary'),'')='' then raise exception 'bank: beneficiary required' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','account_save',true);
  if v_id is null then
    if not public._bank_iban_ok(_p->>'iban') then raise exception 'bank: invalid IBAN' using errcode='22023'; end if;
    select id,code into v_bank,v_code from banks where (id::text=_p->>'bank' or (code=_p->>'bank' and org_id is null)) and is_active and (org_id is null or org_id=v_org) limit 1;
    if v_bank is null then raise exception 'bank: bank not available' using errcode='22023'; end if;
    if (v_code='SNB' and substring(upper(replace(_p->>'iban',' ','')) from 5 for 2)<>'10') or (v_code='RJHI' and substring(upper(replace(_p->>'iban',' ','')) from 5 for 2)<>'80') then raise exception 'bank: IBAN bank code does not match selected bank' using errcode='22023'; end if;
    v_synth:=v_code='MOCK' and coalesce((_p->>'synthetic')::boolean,false);
    if v_code='MOCK' and not v_synth then raise exception 'bank: mock accounts must be synthetic' using errcode='22023'; end if;
    if v_code<>'MOCK' and coalesce((_p->>'synthetic')::boolean,false) then raise exception 'bank: only mock accounts may be synthetic' using errcode='22023'; end if;
    insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,account_name,account_number,account_number_enc,account_number_masked,account_number_hmac,key_version,iban,currency,is_active,visible_to_guardian,notes,is_synthetic,created_by)
    values(v_bank,v_org,v_school,trim(_p->>'beneficiary'),nullif(trim(_p->>'account_name'),''),null,public._bank_enc(v_number),public._bank_mask(public._bank_norm(v_number)),public._bank_hmac(v_number),case when v_number is null then 0 else 1 end,upper(replace(_p->>'iban',' ','')),coalesce(nullif(_p->>'currency',''),'SAR'),coalesce((_p->>'active')::boolean,true),coalesce((_p->>'visible_to_guardian')::boolean,false) and not v_synth,nullif(_p->>'notes',''),v_synth,auth.uid()) returning id into v_id;
  else
    if _p?'iban' and not public._bank_iban_ok(_p->>'iban') then raise exception 'bank: invalid IBAN' using errcode='22023'; end if;
    if exists(select 1 from bank_accounts a join banks b on b.id=a.bank_id where a.id=v_id and ((b.code='SNB' and substring(upper(replace(coalesce(_p->>'iban',a.iban),' ','')) from 5 for 2)<>'10') or (b.code='RJHI' and substring(upper(replace(coalesce(_p->>'iban',a.iban),' ','')) from 5 for 2)<>'80'))) then raise exception 'bank: IBAN bank code does not match selected bank' using errcode='22023'; end if;
    update bank_accounts set beneficiary_name=trim(_p->>'beneficiary'),account_name=nullif(trim(_p->>'account_name'),''),iban=upper(replace(coalesce(_p->>'iban',iban),' ','')),account_number=null,
      account_number_enc=case when _p?'account_number' then public._bank_enc(v_number) else account_number_enc end,account_number_masked=case when _p?'account_number' then public._bank_mask(public._bank_norm(v_number)) else account_number_masked end,
      account_number_hmac=case when _p?'account_number' then public._bank_hmac(v_number) else account_number_hmac end,key_version=case when _p?'account_number' and v_number is not null then 1 else key_version end,
      currency=coalesce(nullif(_p->>'currency',''),currency),is_active=coalesce((_p->>'active')::boolean,is_active),visible_to_guardian=coalesce((_p->>'visible_to_guardian')::boolean,visible_to_guardian) and not is_synthetic,notes=nullif(_p->>'notes',''),updated_at=now()
    where id=v_id and org_id=v_org and school_id=v_school; if not found then raise exception 'bank: account not found in this school' using errcode='42501'; end if;
  end if; return v_id;
end $$;

create or replace function public.bank_admin_accounts(_org uuid,_f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return coalesce((select jsonb_agg(x order by x->>'school_name',x->>'bank_code') from(select jsonb_build_object('id',a.id,'school_id',a.school_id,'school_name',s.name,'bank_id',a.bank_id,'bank_code',b.code,'bank_name',b.name_ar,'beneficiary',a.beneficiary_name,'account_name',a.account_name,
    'account_number',a.account_number_masked,'iban',a.iban,'currency',a.currency,'active',a.is_active,'connection',a.connection_status,'visible_to_guardian',a.visible_to_guardian,'notes',a.notes,'synthetic',a.is_synthetic,'org_active',o.is_active,
    'legacy',a.legacy_fin_pay_index is not null,'used',exists(select 1 from bank_transactions t where t.account_id=a.id) or exists(select 1 from bank_transfer_claims c where c.account_id=a.id),'created_at',a.created_at,'updated_at',a.updated_at) x
    from bank_accounts a join schools s on s.id=a.school_id join organizations o on o.id=a.org_id join banks b on b.id=a.bank_id
    where a.org_id=_org and (_f->>'school' is null or a.school_id=(_f->>'school')::uuid) and (_f->>'bank' is null or a.bank_id=(_f->>'bank')::uuid)
      and (_f->>'status' is null or (_f->>'status'='active' and a.is_active) or (_f->>'status'='inactive' and not a.is_active))
      and (coalesce(_f->>'q','')='' or s.name ilike '%'||(_f->>'q')||'%' or a.beneficiary_name ilike '%'||(_f->>'q')||'%' or coalesce(a.account_name,'') ilike '%'||(_f->>'q')||'%' or a.iban ilike '%'||upper(replace(_f->>'q',' ',''))||'%')) t),'[]');
end $$;

create or replace function public._bank_import_validate(_account uuid,_p jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare a record; r jsonb; out jsonb:='[]'; one jsonb; cls text; reason text; code text; dir text; amt numeric; cur text; ref text; bid text; existing uuid; rev uuid;
  occ timestamptz; bd date; vd date; seen_bids text[]:='{}'; seen_refs text[]:='{}'; refkey text; same boolean;
  n int:=0; nn int:=0; nd int:=0; nr int:=0; ni int:=0; sumin numeric:=0; sumout numeric:=0; src text:=_p->>'source'; fhash text:=_p->>'file_sha256'; rowno int; begin
  select a.*,b.reference_unique into a from bank_accounts a join banks b on b.id=a.bank_id where a.id=_account; if a.id is null or not a.is_active then raise exception 'bank: account is inactive or missing' using errcode='22023'; end if;
  if src not in ('csv','xlsx','mock') then raise exception 'bank: invalid import source' using errcode='22023'; end if;
  if fhash!~'^[0-9a-f]{64}$' then raise exception 'bank: invalid file fingerprint' using errcode='22023'; end if;
  if jsonb_typeof(_p->'rows')<>'array' or jsonb_array_length(_p->'rows')=0 or jsonb_array_length(_p->'rows')>5000 then raise exception 'bank: invalid row count' using errcode='22023'; end if;
  for r in select value from jsonb_array_elements(_p->'rows') loop
    n:=n+1; rowno:=coalesce((r->>'row_no')::int,n); cls:='new'; reason:=null; code:=null; existing:=null; rev:=null; same:=false;
    bid:=nullif(trim(coalesce(r->>'bank_txn_id','')),''); ref:=nullif(trim(coalesce(r->>'bank_ref','')),''); dir:=nullif(trim(coalesce(r->>'direction','')),''); cur:=upper(nullif(trim(coalesce(r->>'currency','')),''));
    if r->>'amount'!~'^-?[0-9]+([.][0-9]{1,2})?$' then amt:=null; else amt:=(r->>'amount')::numeric; end if; occ:=null; bd:=null; vd:=null;
    begin occ:=nullif(r->>'occurred_at','')::timestamptz; bd:=nullif(r->>'booking_date','')::date; vd:=nullif(r->>'value_date','')::date; exception when others then cls:='invalid'; code:='date_invalid'; reason:='صيغة التاريخ غير صالحة أو ملتبسة'; end;
    if cls='invalid' then
    elsif coalesce(r->>'parser_error','')<>'' then cls:='invalid'; code:='parser_error'; reason:=left(r->>'parser_error',500);
    elsif coalesce(r->>'row_kind','transaction')<>'transaction' or coalesce(r->>'description','')~*'(^|[^A-Za-z])(total|opening balance|closing balance)([^A-Za-z]|$)|رصيد افتتاحي|رصيد ختامي|إجمالي|اجمالي' then cls:='invalid'; code:='non_transaction_row'; reason:='صف عنوان أو إجمالي أو رصيد وليس حركة مالية';
    elsif dir not in ('in','out','reversal','return') then cls:='invalid'; code:='direction_required'; reason:='نوع الحركة غير محدد بصورة موثوقة';
    elsif amt is null or amt<=0 or amt>999999999999.99 or amt<>trunc(amt,2) then cls:='invalid'; code:='amount_invalid'; reason:='المبلغ يجب أن يكون موجبًا وبحد أقصى منزلتين عشريتين';
    elsif cur is null or cur!~'^[A-Z]{3}$' then cls:='invalid'; code:='currency_invalid'; reason:='العملة مطلوبة بصيغة صحيحة';
    elsif occ is null and bd is null and vd is null then cls:='invalid'; code:='date_required'; reason:='تاريخ الحركة أو القيد أو القيمة مطلوب';
    elsif length(bid)>120 or length(ref)>120 or length(coalesce(r->>'payer_name',''))>200 or length(coalesce(r->>'description',''))>1000 then cls:='invalid'; code:='field_too_long'; reason:='أحد الحقول يتجاوز الطول المسموح';
    elsif nullif(coalesce(r->>'beneficiary_account',''),'') is not null and public._bank_norm(r->>'beneficiary_account') not in (public._bank_norm(a.iban),public._bank_norm(public._bank_dec(a.account_number_enc,a.key_version))) then cls:='invalid'; code:='beneficiary_mismatch'; reason:='الحساب المستفيد في الملف لا يطابق الحساب المختار'; end if;
    if cls<>'invalid' and dir in ('reversal','return') then select id into rev from bank_transactions where account_id=_account and (bank_txn_id=nullif(r->>'reversal_ref','') or bank_ref=nullif(r->>'reversal_ref','')) limit 1; if rev is null then cls:='invalid'; code:='reversal_original_missing'; reason:='الحركة الأصلية للعكس أو الارتجاع غير موجودة'; end if; end if;
    if cls<>'invalid' then
      refkey:=dir||'|'||coalesce(ref,'');
      if bid is not null and bid=any(seen_bids) then cls:='review'; code:='identity_conflict'; reason:='تكرار المعرّف داخل الملف يتطلب مطابقة البيانات قبل الدمج؛ لا دمج تلقائي';
      elsif ref is not null and refkey=any(seen_refs) then if a.reference_unique then cls:='duplicate'; code:='confirmed_duplicate'; reason:='تكرار مؤكد داخل الملف لبنك يثبت أن المرجع فريد'; else cls:='review'; code:='reference_not_unique'; reason:='تشابه مرجع لبنك لا يثبت أن المرجع فريد؛ يُعزل للمراجعة'; end if;
      else
        if bid is not null then select t.id,(t.amount=amt and t.currency=cur and t.direction=dir) into existing,same from bank_transactions t where t.account_id=_account and t.bank_txn_id=bid; end if;
        if existing is not null then if same then cls:='duplicate'; code:='confirmed_duplicate'; reason:='تطابق مؤكد بالمعرف البنكي والبيانات الجوهرية'; else cls:='review'; code:='identity_conflict'; reason:='المعرف البنكي مستخدم ببيانات جوهرية مختلفة؛ لا دمج تلقائي'; end if;
        elsif ref is not null then
          select t.id,(t.amount=amt and t.currency=cur and t.direction=dir) into existing,same from bank_transactions t where t.account_id=_account and t.direction=dir and t.bank_ref=ref limit 1;
          if existing is not null then if not a.reference_unique then cls:='review'; code:='reference_not_unique'; reason:='المرجع متشابه لكن مواصفات البنك لا تثبت أنه فريد؛ لا دمج تلقائي'; elsif same then cls:='duplicate'; code:='confirmed_duplicate'; reason:='تطابق مؤكد بمرجع فريد والبيانات الجوهرية'; else cls:='review'; code:='identity_conflict'; reason:='المرجع الفريد مستخدم ببيانات مختلفة؛ يُعزل للمراجعة'; end if; end if;
        elsif bid is null then
          cls:='review'; code:='identity_missing'; reason:='لا يوجد معرف بنكي أو مرجع؛ تُعزل للمراجعة ولا تُدمج تلقائيًا';
          if exists(select 1 from bank_transactions t where t.account_id=_account and t.direction=dir and t.amount=amt and coalesce(t.value_date,t.booking_date,t.occurred_at::date)=coalesce(vd,bd,occ::date)) then cls:='possible'; code:='possible_duplicate'; reason:='تشابه في المبلغ والتاريخ فقط؛ لا يثبت التكرار وتُعزل للمراجعة'; end if;
        end if;
      end if;
    end if;
    if cls='invalid' then nr:=nr+1; else if bid is not null then seen_bids:=seen_bids||bid; end if; if ref is not null then seen_refs:=seen_refs||refkey; end if; if cls='duplicate' then nd:=nd+1; else nn:=nn+1; if cls in ('review','possible') then ni:=ni+1; end if; end if; if dir='in' then sumin:=sumin+amt; elsif dir='out' then sumout:=sumout+amt; end if; end if;
    one:=jsonb_build_object('row_no',rowno,'classification',cls,'reason_code',code,'reason',reason,'bank_txn_id',bid,'bank_ref',ref,'direction',dir,'amount',to_char(amt,'FM999999999999.00'),'currency',cur,'occurred_at',occ,'booking_date',bd,'value_date',vd,'payer_name',nullif(r->>'payer_name',''),'payer_account',coalesce(nullif(r->>'payer_account',''),nullif(r->>'payer_iban','')),'description',nullif(r->>'description',''),'balance_after',nullif(r->>'balance_after',''),'extra_refs',coalesce(r->'extra_refs','[]'),'raw',coalesce(r->'raw','{}'),'reversal_of',rev,'existing_id',existing,'source',src,'source_key',fhash||':'||rowno,'needs_review',cls in ('review','possible'));
    out:=out||jsonb_build_array(one);
  end loop;
  return jsonb_build_object('rows',out,'summary',jsonb_build_object('total',n,'new',nn,'duplicate',nd,'review',ni,'invalid',nr,'amount_in',sumin,'amount_out',sumout),'file_sha256',fhash,'source',src);
end $$;

create or replace function public._bank_txn_ingest(_account uuid,_p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_src text:=_p->>'source'; v_tx_src text:=case when _p->>'source' in ('csv','xlsx') then 'statement' else _p->>'source' end; v_key text:=coalesce(_p->>'source_key',_p->>'bank_txn_id',_p->>'bank_ref'); v_dir text:=coalesce(_p->>'direction','in'); dup boolean:=false; conflict boolean:=false; ref_unique boolean:=false;
  v_pacc text:=coalesce(_p->>'payer_account',_p->>'payer_iban'); v_needs boolean:=coalesce((_p->>'needs_review')::boolean,_p->>'bank_txn_id' is null and _p->>'bank_ref' is null); v_bid text:=_p->>'bank_txn_id';
  v_raw jsonb:=coalesce(_p->'raw','{}')-array['payer_account','payer_iban','payer_account_number','account_number','iban','beneficiary_account','beneficiary_iban']; begin
  if v_key is not null then select transaction_id into v_id from bank_transaction_sources where account_id=_account and source=v_src and source_key=v_key; end if;
  if v_id is not null then return jsonb_build_object('id',v_id,'duplicate',true,'via','source'); end if;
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
end $$;

create or replace function public._bank_simulator_run(_account uuid,_p jsonb,_actor uuid) returns jsonb language plpgsql security definer set search_path=public as $$ declare a record; v jsonb; v_id uuid; begin
  select a.*,b.code into a from bank_accounts a join banks b on b.id=a.bank_id where a.id=_account and a.is_active;
  if a.id is null or _actor is null or not a.is_synthetic or a.code<>'MOCK' then raise exception 'bank: simulator account unavailable' using errcode='42501'; end if;
  v:=public._bank_import_validate(_account,_p||'{"source":"mock"}'); insert into bank_simulator_runs(account_id,actor,scenarios,result) values(_account,_actor,coalesce(_p->'scenarios','[]'),v) returning id into v_id;
  return v||jsonb_build_object('run_id',v_id,'dry_run',true,'source','mock');
end $$;

create or replace function public._bank_simulator_save(_account uuid,_p jsonb,_actor uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare a record; v jsonb; run_id uuid; batch uuid; r jsonb; j jsonb; tid uuid; nn int:=0; nd int:=0; nr int:=0; nv int:=0; nl int:=0; errs jsonb:='[]'; begin
  select a.*,b.code into a from bank_accounts a join banks b on b.id=a.bank_id where a.id=_account and a.is_active;
  if a.id is null or _actor is null or not a.is_synthetic or a.code<>'MOCK' then raise exception 'bank: simulator save requires a synthetic mock account' using errcode='42501'; end if;
  v:=public._bank_import_validate(_account,_p||'{"source":"mock"}');
  insert into bank_simulator_runs(account_id,actor,scenarios,result) values(_account,_actor,coalesce(_p->'scenarios','[]'),v) returning id into run_id;
  insert into bank_import_batches(account_id,org_id,school_id,source,file_name,file_sha256,imported_by,status,rows_total,rows_rejected,amount_in,amount_out,completed_at) values(_account,a.org_id,a.school_id,'mock','محاكاة اصطناعية '||run_id,_p->>'file_sha256',_actor,'processing',(v->'summary'->>'total')::int,0,(v->'summary'->>'amount_in')::numeric,(v->'summary'->>'amount_out')::numeric,now()) returning id into batch;
  for r in select value from jsonb_array_elements(v->'rows') loop
    if r->>'classification'='invalid' then nr:=nr+1; errs:=errs||jsonb_build_array(jsonb_build_object('row_no',r->'row_no','reason_code',r->'reason_code','reason',r->'reason')); tid:=null;
    else j:=public._bank_txn_ingest(_account,(r-'classification'-'reason_code'-'reason'-'existing_id')||jsonb_build_object('import_id',batch)); tid:=(j->>'id')::uuid; if (j->>'duplicate')::boolean then nd:=nd+1; nl:=nl+1; else nn:=nn+1; if r->>'classification' in ('review','possible') then nv:=nv+1; end if; end if; end if;
    insert into bank_import_rows(import_id,row_no,classification,reason_code,reason,bank_txn_id,bank_ref,direction,amount,transaction_id) values(batch,(r->>'row_no')::int,r->>'classification',r->'reason_code',r->'reason',r->>'bank_txn_id',r->>'bank_ref',r->>'direction',nullif(r->>'amount','')::numeric,tid);
  end loop;
  update bank_import_batches set status='completed',rows_new=nn,rows_duplicate=nd,rows_rejected=nr,rows_review=nv,sources_linked=nl,error_summary=errs,updated_at=now() where id=batch;
  return v||jsonb_build_object('run_id',run_id,'import_id',batch,'dry_run',false,'source','mock','saved',nn,'duplicate',nd,'rejected',nr,'review',nv);
end $$;
revoke all on function public._bank_simulator_save(uuid,jsonb,uuid) from public,anon,authenticated; grant execute on function public._bank_simulator_save(uuid,jsonb,uuid) to service_role;

create or replace function public.bank_overview(_org uuid,_f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$ declare r jsonb; begin
  perform public._bank_owner_guard(_org);
  if not exists(select 1 from organizations where id=_org and is_active) then return jsonb_build_object('banks',0,'accounts',0,'schools',0,'active',0,'inactive',0,'connected',0,'pending',0,'conn_ok',0,'conn_stopped',0,'last_sync',null,'errors',0,'schools_without_accounts',0); end if;
  with a as(select * from bank_accounts where org_id=_org and (_f->>'school' is null or school_id=(_f->>'school')::uuid) and (_f->>'bank' is null or bank_id=(_f->>'bank')::uuid) and (_f->>'status' is null or (_f->>'status'='active' and is_active) or (_f->>'status'='inactive' and not is_active))),c as(select * from bank_connections where org_id=_org and (_f->>'bank' is null or bank_id=(_f->>'bank')::uuid))
  select jsonb_build_object('banks',(select count(*) from banks where (org_id is null or org_id=_org) and is_active),'accounts',(select count(*) from a),'schools',(select count(distinct school_id) from a),'active',(select count(*) from a where is_active),'inactive',(select count(*) from a where not is_active),'connected',(select count(*) from a where connection_status='connected'),'pending',(select count(*) from a where connection_status in ('not_connected','pending')),'conn_ok',(select count(*) from c where status='active'),'conn_stopped',(select count(*) from c where status<>'active'),'last_sync',(select max(last_success_at) from c),'errors',(select count(*) from c where status='error' or last_error_code is not null),'schools_without_accounts',(select count(*) from schools s where s.org_id=_org and s.is_active and s.kind='school' and not exists(select 1 from bank_accounts x where x.school_id=s.id))) into r; return r;
end $$;

revoke all on function public._perm_catalog_v_bank05() from public,anon,authenticated; grant execute on function public._perm_catalog_v_bank05() to service_role;

do $$ begin
  perform set_config('rikaz.bank_action','account_save',true);
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,legacy_fin_pay_index,is_synthetic,key_version)
  select '8bc476fe-e2f7-4bd7-bb23-6724420059f7','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','مدرسة الضاحية الأهلية للبنات','SA7280000365608011077772','SAR',true,true,'not_connected',0,false,0
  where not exists(select 1 from bank_accounts where org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' and iban='SA7280000365608011077772');
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,is_synthetic,key_version)
  select '8288f53b-d002-4b40-b03d-30d994182a98','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','94274676-8c78-497b-8ea5-b762403c0e48','مدرسة الضاحية الأهلية','SA8110000001400005331307','SAR',true,true,'not_connected',false,0
  where not exists(select 1 from bank_accounts where org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' and iban='SA8110000001400005331307');
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,is_synthetic,key_version)
  select '8288f53b-d002-4b40-b03d-30d994182a98','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','cea2f42d-1d29-4218-9200-4d0ff11fc6ef','مدرسة قناديل الشرق الأهلية','SA1510000001400003450210','SAR',true,true,'not_connected',false,0
  where not exists(select 1 from bank_accounts where org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' and iban='SA1510000001400003450210');
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,is_synthetic,key_version)
  select '8288f53b-d002-4b40-b03d-30d994182a98','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','de63e722-3005-4897-8f89-f13c47d94378','مدرسة أجيال المعالي الأهلية','SA1210000017900000149402','SAR',true,true,'not_connected',false,0
  where not exists(select 1 from bank_accounts where org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' and iban='SA1210000017900000149402');
end $$;
