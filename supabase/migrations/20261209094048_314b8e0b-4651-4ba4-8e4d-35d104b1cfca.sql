do $mig$
declare def text;
  old1 constant text := $$_txn uuid:=nullif(_scope->>'txn',''); _claim uuid:=nullif(_scope->>'claim',''); _acc uuid:=nullif(_scope->>'account',''); _from date:=nullif(_scope->>'from','')::date; _to date:=nullif(_scope->>'to','')::date; begin$$;
  new1 constant text := $$_txn uuid:=nullif(_scope->>'txn',''); _claim uuid:=nullif(_scope->>'claim',''); _acc uuid:=nullif(_scope->>'account',''); _from date:=nullif(_scope->>'from','')::date; _to date:=nullif(_scope->>'to','')::date;
  _after uuid:=nullif(_scope->>'after_txn','')::uuid; _batch int:=least(greatest(coalesce(nullif(_scope->>'batch_size','')::int,0),0),500); last_txn uuid; more boolean; begin$$;
  old2 constant text := $$and (_claim is null or exists(select 1 from bank_transfer_claims c3 where c3.id=_claim and c3.account_id=x.account_id))
    order by x.id$$;
  new2 constant text := $$and (_claim is null or exists(select 1 from bank_transfer_claims c3 where c3.id=_claim and c3.account_id=x.account_id))
      and (_after is null or x.id>_after)
    order by x.id limit nullif(_batch,0)$$;
  old3 constant text := $$n_t:=n_t+1; keep:='{}';$$;
  new3 constant text := $$n_t:=n_t+1; last_txn:=t.id; keep:='{}';$$;
  old4 constant text := $$return (select to_jsonb(r) from bank_match_runs r where r.id=run);$$;
  new4 constant text := $$more:=last_txn is not null and exists(select 1 from bank_transactions x join schools sx on sx.id=x.school_id and sx.is_active join bank_accounts ax on ax.id=x.account_id and ax.is_active
    where x.org_id=_org and x.id>last_txn and (_school is null or x.school_id=_school) and x.direction='in' and x.status not in ('reversed','returned') and x.match_status in ('unmatched','possible','conflict','review','confirmed')
      and (_acc is null or x.account_id=_acc) and (_from is null or public._bank_txn_date(x)>=_from) and (_to is null or public._bank_txn_date(x)<=_to)
      and (_claim is null or exists(select 1 from bank_transfer_claims c3 where c3.id=_claim and c3.account_id=x.account_id)));
  return (select to_jsonb(r)||jsonb_build_object('next_txn',last_txn,'has_more',more,'batch_size',nullif(_batch,0)) from bank_match_runs r where r.id=run);$$;
begin
  select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.proname='_bank_match_engine' and p.pronamespace='public'::regnamespace;
  if position(old1 in def)=0 or position(old2 in def)=0 or position(old3 in def)=0 or position(old4 in def)=0 then raise exception 'migration guard: batching source not found'; end if;
  def:=replace(def,old1,new1); def:=replace(def,old2,new2); def:=replace(def,old3,new3); def:=replace(def,old4,new4); execute def;
end $mig$;
revoke execute on function public._bank_match_engine(uuid,uuid,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public._bank_match_engine(uuid,uuid,jsonb,text,uuid) to service_role;