create or replace function public._bank_import_validate(_account uuid,_p jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare account_row record; r jsonb; out jsonb:='[]'; one jsonb; cls text; reason text; code text; dir text; amt numeric; cur text; ref text; bid text; existing uuid; rev uuid;
  occ timestamptz; bd date; vd date; seen_bids text[]:='{}'; seen_refs text[]:='{}'; refkey text; same boolean;
  n int:=0; nn int:=0; nd int:=0; nr int:=0; ni int:=0; sumin numeric:=0; sumout numeric:=0; src text:=_p->>'source'; fhash text:=_p->>'file_sha256'; rowno int; begin
  select ar.*,bk.reference_unique into account_row from bank_accounts ar join banks bk on bk.id=ar.bank_id where ar.id=_account;
  if account_row.id is null or not account_row.is_active then raise exception 'bank: account is inactive or missing' using errcode='22023'; end if;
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
    elsif coalesce(r->>'row_kind','transaction')<>'transaction' or coalesce(r->'description','')~*'(^|[^A-Za-z])(total|opening balance|closing balance)([^A-Za-z]|$)|رصيد افتتاحي|رصيد ختامي|إجمالي|اجمالي' then cls:='invalid'; code:='non_transaction_row'; reason:='صف عنوان أو إجمالي أو رصيد وليس حركة مالية';
    elsif dir not in ('in','out','reversal','return') then cls:='invalid'; code:='direction_required'; reason:='نوع الحركة غير محدد بصورة موثوقة';
    elsif amt is null or amt<=0 or amt>999999999999.99 or amt<>trunc(amt,2) then cls:='invalid'; code:='amount_invalid'; reason:='المبلغ يجب أن يكون موجبًا وبحد أقصى منزلتين عشريتين';
    elsif cur is null or cur!~'^[A-Z]{3}$' then cls:='invalid'; code:='currency_invalid'; reason:='العملة مطلوبة بصيغة صحيحة';
    elsif occ is null and bd is null and vd is null then cls:='invalid'; code:='date_required'; reason:='تاريخ الحركة أو القيد أو القيمة مطلوب';
    elsif length(bid)>120 or length(ref)>120 or length(coalesce(r->>'payer_name',''))>200 or length(coalesce(r->'description',''))>1000 then cls:='invalid'; code:='field_too_long'; reason:='أحد الحقول يتجاوز الطول المسموح';
    elsif nullif(coalesce(r->>'beneficiary_account',''),'') is not null and public._bank_norm(r->>'beneficiary_account') not in (public._bank_norm(account_row.iban),public._bank_norm(public._bank_dec(account_row.account_number_enc,account_row.key_version))) then cls:='invalid'; code:='beneficiary_mismatch'; reason:='الحساب المستفيد في الملف لا يطابق الحساب المختار'; end if;
    if cls<>'invalid' and dir in ('reversal','return') then select id into rev from bank_transactions where account_id=_account and (bank_txn_id=nullif(r->>'reversal_ref','') or bank_ref=nullif(r->>'reversal_ref','')) limit 1; if rev is null then cls:='invalid'; code:='reversal_original_missing'; reason:='الحركة الأصلية للعكس أو الارتجاع غير موجودة'; end if; end if;
    if cls<>'invalid' then
      refkey:=dir||'|'||coalesce(ref,'');
      if bid is not null and bid=any(seen_bids) then cls:='review'; code:='identity_conflict'; reason:='تكرار المعرّف داخل الملف يتطلب مطابقة البيانات قبل الدمج؛ لا دمج تلقائي';
      elsif ref is not null and refkey=any(seen_refs) then if account_row.reference_unique then cls:='duplicate'; code:='confirmed_duplicate'; reason:='تكرار مؤكد داخل الملف لبنك يثبت أن المرجع فريد'; else cls:='review'; code:='reference_not_unique'; reason:='تشابه مرجع لبنك لا يثبت أن المرجع فريد؛ يُعزل للمراجعة'; end if;
      else
        if bid is not null then select t.id,(t.amount=amt and t.currency=cur and t.direction=dir) into existing,same from bank_transactions t where t.account_id=_account and t.bank_txn_id=bid; end if;
        if existing is not null then if same then cls:='duplicate'; code:='confirmed_duplicate'; reason:='تطابق مؤكد بالمعرف البنكي والبيانات الجوهرية'; else cls:='review'; code:='identity_conflict'; reason:='المعرف البنكي مستخدم ببيانات جوهرية مختلفة؛ لا دمج تلقائي'; end if;
        elsif ref is not null then
          select t.id,(t.amount=amt and t.currency=cur and t.direction=dir) into existing,same from bank_transactions t where t.account_id=_account and t.direction=dir and t.bank_ref=ref limit 1;
          if existing is not null then if not account_row.reference_unique then cls:='review'; code:='reference_not_unique'; reason:='المرجع متشابه لكن مواصفات البنك لا تثبت أنه فريد؛ لا دمج تلقائي'; elsif same then cls:='duplicate'; code:='confirmed_duplicate'; reason:='تطابق مؤكد بمرجع فريد والبيانات الجوهرية'; else cls:='review'; code:='identity_conflict'; reason:='المرجع الفريد مستخدم ببيانات مختلفة؛ يُعزل للمراجعة'; end if; end if;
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
drop function if exists public._bank_simulator_save_debug(uuid,jsonb,uuid);