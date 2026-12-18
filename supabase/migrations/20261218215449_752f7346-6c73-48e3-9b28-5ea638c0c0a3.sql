-- security-selected: bank claim payload allowlist
CREATE OR REPLACE FUNCTION public._bank_claim_payload_allowlist(_p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if jsonb_typeof(_p) <> 'object' or jsonb_typeof(_p->'allocations') <> 'array' then
    raise exception 'bank: invalid claim payload' using errcode='22023';
  end if;
  return jsonb_build_object(
    'account_id',_p->>'account_id','request_key',_p->>'request_key','amount',_p->>'amount',
    'transfer_date',_p->>'transfer_date','transfer_time',_p->>'transfer_time','sender_bank',_p->>'sender_bank',
    'payer_name',_p->>'payer_name','claimed_ref',_p->>'claimed_ref','payer_account',_p->>'payer_account',
    'guardian_note',_p->>'guardian_note','remainder_kind',_p->>'remainder_kind',
    'remainder_student_id',_p->>'remainder_student_id','claim_id',_p->>'claim_id','base_revision',_p->'base_revision',
    'allocations',coalesce((select jsonb_agg(jsonb_build_object(
      'student_id',line->>'student_id','obligation_id',line->>'obligation_id','year_id',line->>'year_id',
      'kind',line->>'kind','amount',line->>'amount'
    )) from jsonb_array_elements(_p->'allocations') line),'[]'::jsonb)
  );
end
$function$;
REVOKE ALL ON FUNCTION public._bank_claim_payload_allowlist(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._bank_claim_payload_allowlist(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public._bank_claim_validate(_p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare a record; r jsonb; total numeric:=0; v numeric; sid uuid; oid uuid; yid uuid; kind text; raw text; result jsonb; begin
  _p:=public._bank_claim_payload_allowlist(_p);
  select * into a from bank_accounts where id=(_p->>'account_id')::uuid;
  if a.id is null or not public._bank_family_account_ok(a.id) then raise exception 'bank: account is not available to this guardian' using errcode='42501'; end if;
  if coalesce(_p->>'amount','')!~'^[0-9]+([.][0-9]{1,2})?$' or (_p->>'amount')::numeric<=0 then raise exception 'bank: invalid claim amount' using errcode='22023'; end if;
  if coalesce(_p->>'transfer_date','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (_p->>'transfer_date')::date>public.school_today() then raise exception 'bank: invalid or future transfer date' using errcode='22023'; end if;
  if coalesce(_p->>'transfer_time','')<>'' and _p->>'transfer_time'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bank: invalid transfer time' using errcode='22023'; end if;
  if length(coalesce(_p->>'claimed_ref',''))>120 or length(coalesce(_p->>'sender_bank',''))>120 or length(coalesce(_p->>'payer_name',''))>200 or length(coalesce(_p->>'guardian_note',''))>1000 then raise exception 'bank: claim field too long' using errcode='22023'; end if;
  if coalesce(_p->>'remainder_kind','unassigned') not in ('unassigned','credit_proposed') then raise exception 'bank: invalid remainder choice' using errcode='22023'; end if;
  if jsonb_typeof(_p->'allocations')<>'array' or jsonb_array_length(_p->'allocations')<1 or jsonb_array_length(_p->'allocations')>100 then raise exception 'bank: at least one allocation is required' using errcode='22023'; end if;
  for r in select value from jsonb_array_elements(_p->'allocations') loop
    sid:=(r->>'student_id')::uuid; oid:=nullif(r->>'obligation_id','')::uuid; yid:=nullif(r->>'year_id','')::uuid; kind:=r->>'kind';
    if not public._bank_family_child_ok(a.id,sid) then raise exception 'bank: student is not linked to this guardian and account school' using errcode='42501'; end if;
    if kind not in ('tuition','transport','previous','credit') or coalesce(r->>'amount','')!~'^[0-9]+([.][0-9]{1,2})?$' then raise exception 'bank: invalid allocation' using errcode='22023'; end if;
    v:=(r->>'amount')::numeric; if v<=0 then raise exception 'bank: invalid allocation amount' using errcode='22023'; end if; total:=total+v;
    if oid is not null and not exists(select 1 from sf_obligations b where b.id=oid and b.student_id=sid and (yid is null or b.year_id=yid)) then raise exception 'bank: obligation does not belong to student/year' using errcode='22023'; end if;
    if yid is not null and not exists(select 1 from academic_years y where y.id=yid and y.school_id=a.school_id) then raise exception 'bank: year belongs to another school' using errcode='22023'; end if;
  end loop;
  if total>(_p->>'amount')::numeric then raise exception 'bank: allocations exceed transfer amount' using errcode='22023'; end if;
  if total<(_p->>'amount')::numeric and _p->>'remainder_kind'='credit_proposed' then sid:=nullif(_p->>'remainder_student_id','')::uuid; if sid is null or not exists(select 1 from jsonb_array_elements(_p->'allocations') r where (r->>'student_id')::uuid=sid) then raise exception 'bank: residual credit student required' using errcode='22023'; end if; end if;
  result:=_p||jsonb_build_object('amount',to_char((_p->>'amount')::numeric,'FM999999999999.00'),'org_id',a.org_id,'school_id',a.school_id);
  raw:=nullif(regexp_replace(coalesce(_p->>'payer_account',''),'[^0-9A-Za-z]','','g'),'');
  if raw is not null then
    if length(raw)<4 or length(raw)>34 then raise exception 'bank: invalid payer account' using errcode='22023'; end if;
    result:=(result-'payer_account')||jsonb_build_object('payer_account_masked','****'||right(raw,4),'payer_account_enc',encode(public._bank_enc(raw),'base64'),'payer_account_hash',public._bank_hmac(raw),'key_version',1);
  else result:=result-'payer_account'; end if;
  return result;
end $function$;