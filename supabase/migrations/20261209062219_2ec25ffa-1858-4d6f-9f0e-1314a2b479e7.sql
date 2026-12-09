create or replace function public.bank_recon_transactions(_school uuid,_f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$
declare p int:=greatest(coalesce((_f->>'page')::int,1),1); ps int:=least(greatest(coalesce((_f->>'page_size')::int,25),1),100);
  sort text:=coalesce(_f->>'sort','received_at'); dir text:=case when _f->>'order'='asc' then 'asc' else 'desc' end; q text:=nullif(trim(coalesce(_f->>'q','')),''); result jsonb;
begin
  perform public._bank_recon_guard(_school,'view');
  if sort not in ('received_at','occurred_at','amount','bank','status','bank_ref') then raise exception 'bank: invalid sort' using errcode='22023'; end if;
  with t as (select x.*,b.name_ar bank_name,b.code bank_code,b.logo_path,a.iban from bank_transactions x join bank_accounts a on a.id=x.account_id join banks b on b.id=a.bank_id
    where x.school_id=_school and (_f->>'bank' is null or a.bank_id=(_f->>'bank')::uuid) and (_f->>'account' is null or x.account_id=(_f->>'account')::uuid)
    and (_f->>'from' is null or coalesce(x.value_date,x.booking_date,x.occurred_at::date)>=(_f->>'from')::date) and (_f->>'to' is null or coalesce(x.value_date,x.booking_date,x.occurred_at::date)<=(_f->>'to')::date)
    and (_f->>'direction' is null or x.direction=_f->>'direction') and (_f->>'source' is null or x.source=_f->>'source' or exists(select 1 from bank_transaction_sources s where s.transaction_id=x.id and s.source=_f->>'source'))
    and (_f->>'status' is null or x.status=_f->>'status') and (_f->>'match_status' is null or x.match_status=_f->>'match_status')
    and (q is null or coalesce(x.bank_ref,'') ilike '%'||q||'%' or coalesce(x.bank_txn_id,'') ilike '%'||q||'%' or coalesce(x.payer_name,'') ilike '%'||q||'%'
      or exists(select 1 from bank_transactions original where original.id=x.reversal_of and (coalesce(original.bank_ref,'') ilike '%'||q||'%' or coalesce(original.bank_txn_id,'') ilike '%'||q||'%'))
      or x.amount=case when q~'^[0-9]+([.][0-9]{1,2})?$' then q::numeric else null end)),
    n as (select count(*) total from t)
  select jsonb_build_object('total',(select total from n),'page',p,'page_size',ps,'rows',coalesce((select jsonb_agg(jsonb_build_object(
    'id',id,'account_id',account_id,'bank',bank_code,'bank_name',bank_name,'logo_path',logo_path,'account',public._bank_mask(iban),'bank_txn_id',bank_txn_id,'bank_ref',bank_ref,
    'direction',direction,'amount',amount,'currency',currency,'occurred_at',occurred_at,'booking_date',booking_date,'value_date',value_date,'payer_name',payer_name,
    'payer_account',payer_account_masked,'description',description,'source',source,'status',status,'match_status',match_status,'needs_review',needs_review,'received_at',received_at,'reversal_of',reversal_of)
    order by case when sort='received_at' and dir='desc' then received_at end desc,case when sort='received_at' and dir='asc' then received_at end asc,
      case when sort='occurred_at' and dir='desc' then occurred_at end desc nulls last,case when sort='occurred_at' and dir='asc' then occurred_at end asc nulls last,
      case when sort='amount' and dir='desc' then amount end desc,case when sort='amount' and dir='asc' then amount end asc,
      case when sort='bank' and dir='desc' then bank_name end desc,case when sort='bank' and dir='asc' then bank_name end asc,
      case when sort='status' and dir='desc' then status end desc,case when sort='status' and dir='asc' then status end asc,
      case when sort='bank_ref' and dir='desc' then bank_ref end desc nulls last,case when sort='bank_ref' and dir='asc' then bank_ref end asc nulls last,id)
    from (select * from t offset (p-1)*ps limit ps) z),'[]')) into result;
  return result;
end $$;