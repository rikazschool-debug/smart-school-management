create or replace function public._bank_match_engine(_org uuid, _school uuid, _scope jsonb, _trigger text, _actor uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare s bank_match_settings:=public._bank_settings(_org); run uuid; t bank_transactions; c bank_transfer_claims; p sf_collections; ev jsonb; sc int;
  n_t int:=0; n_c int:=0; n_new int:=0; n_strong int:=0; n_conf int:=0; n_un int:=0; n_prev int:=0; errs jsonb:='[]'; existing bank_transaction_matches; keep uuid[]; top int; second int; has_prev boolean; st text; t0 timestamptz:=clock_timestamp();
  _txn uuid:=nullif(_scope->>'txn',''); _claim uuid:=nullif(_scope->>'claim',''); _acc uuid:=nullif(_scope->>'account',''); _from date:=nullif(_scope->>'from','')::date; _to date:=nullif(_scope->>'to','')::date; begin
  if not exists(select 1 from organizations o where o.id=_org and o.is_active) then raise exception 'bank: organization archived' using errcode='42501'; end if;
  insert into bank_match_runs(org_id,school_id,trigger,scope,rules_version,actor) values(_org,_school,_trigger,coalesce(_scope,'{}'),s.rules_version,_actor) returning id into run;
  perform set_config('rikaz.bank_action','match_engine',true);
  select count(*) into n_c from bank_transfer_claims c2 join schools sc2 on sc2.id=c2.school_id and sc2.is_active where c2.org_id=_org and (_school is null or c2.school_id=_school) and c2.status in ('submitted','under_review','awaiting_txn','needs_info','matched') and (_claim is null or c2.id=_claim) and (_acc is null or c2.account_id=_acc);
  for t in select x.* from bank_transactions x join schools sx on sx.id=x.school_id and sx.is_active join bank_accounts ax on ax.id=x.account_id and ax.is_active
    where x.org_id=_org and (_school is null or x.school_id=_school) and x.direction='in' and x.status not in ('reversed','returned') and x.match_status in ('unmatched','possible','conflict','review','confirmed')
      and (_txn is null or x.id=_txn) and (_acc is null or x.account_id=_acc) and (_from is null or public._bank_txn_date(x)>=_from) and (_to is null or public._bank_txn_date(x)<=_to)
      and (_claim is null or exists(select 1 from bank_transfer_claims c3 where c3.id=_claim and c3.account_id=x.account_id))
    order by x.id
  loop begin
    n_t:=n_t+1; keep:='{}';
    perform pg_advisory_xact_lock(hashtextextended('bank-match-txn:'||t.id,0));
    if public._bank_txn_available(t.id)>0 then
    for c in select c4.* from bank_transfer_claims c4 where c4.account_id=t.account_id and c4.school_id=t.school_id and c4.status in ('submitted','under_review','awaiting_txn','needs_info','matched') and (_claim is null or c4.id=_claim)
      and ((public._bank_norm_ref(c4.claimed_ref) is not null and public._bank_norm_ref(c4.claimed_ref) in (public._bank_norm_ref(t.bank_ref), public._bank_norm_ref(t.bank_txn_id)))
        or (t.payer_account_hash is not null and (c4.payer_account_hash=t.payer_account_hash or exists(select 1 from bank_payer_accounts pa where pa.guardian_id=c4.guardian_id and pa.payer_account_hash=t.payer_account_hash and pa.status='verified')))
        or (jsonb_typeof(t.extra_refs)='array' and jsonb_array_length(t.extra_refs)>0)
        or (c4.amount=t.amount and c4.payer_name is not null and t.payer_name is not null))
      and not exists(select 1 from bank_transaction_matches r where r.transaction_id=t.id and r.claim_id=c4.id and r.status in ('rejected','confirmed','pending_approval','cancelled')) loop
      continue when public._bank_claim_available(c.id)<=0;
      ev:=public._bank_score_claim(t,c,s); sc:=(ev->>'score')::int;
      continue when not coalesce((ev->>'eligible')::boolean,false) or sc<s.weak_min;
      select * into existing from bank_transaction_matches m where m.transaction_id=t.id and m.claim_id=c.id and m.status in ('possible','withdrawn');
      if existing.id is null then
        insert into bank_transaction_matches(transaction_id,claim_id,guardian_id,kind,confidence,evidence,status,rules_version,run_id,matched_amount)
          values(t.id,c.id,c.guardian_id,'auto',sc,ev,'possible',s.rules_version,run,least(t.amount,c.amount)) returning id into existing.id; n_new:=n_new+1;
      else update bank_transaction_matches set confidence=sc,evidence=ev,status='possible',rules_version=s.rules_version,run_id=run,updated_at=now() where id=existing.id; end if;
      keep:=keep||existing.id; existing:=null;
    end loop;
    if not exists(select 1 from bank_transaction_matches m where m.transaction_id=t.id and m.status in ('confirmed','pending_approval')) then
    for p in select p2.* from sf_collections p2 where p2.school_id=t.school_id and p2.status<>'reversed' and p2.method in ('bank','electronic') and p2.amount=t.amount
      and not exists(select 1 from bank_collection_links l where l.collection_id=p2.id)
      and not exists(select 1 from bank_transaction_matches r where r.collection_id=p2.id and (r.status in ('confirmed','pending_approval') or (r.transaction_id=t.id and r.status in ('rejected','cancelled')))) loop
      ev:=public._bank_score_previous(t,p,s); sc:=(ev->>'score')::int;
      continue when not coalesce((ev->>'eligible')::boolean,false) or sc<s.weak_min;
      select * into existing from bank_transaction_matches m where m.transaction_id=t.id and m.collection_id=p.id and m.status in ('possible','withdrawn');
      if existing.id is null then
        insert into bank_transaction_matches(transaction_id,collection_id,kind,confidence,evidence,status,rules_version,run_id,matched_amount)
          values(t.id,p.id,'previous',sc,ev,'possible',s.rules_version,run,t.amount) returning id into existing.id; n_new:=n_new+1;
      else update bank_transaction_matches set confidence=sc,evidence=ev,status='possible',rules_version=s.rules_version,run_id=run,updated_at=now() where id=existing.id; end if;
      keep:=keep||existing.id; existing:=null;
    end loop; end if;
    end if;
    update bank_transaction_matches set status='withdrawn',updated_at=now() where transaction_id=t.id and status='possible' and not (id = any(keep)) and (_claim is null or claim_id=_claim);
    select max(confidence) into top from bank_transaction_matches where transaction_id=t.id and status='possible' and matched_amount>=public._bank_txn_available(t.id);
    select confidence into second from bank_transaction_matches where transaction_id=t.id and status='possible' and matched_amount>=public._bank_txn_available(t.id) order by confidence desc offset 1 limit 1;
    has_prev:=exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible' and kind='previous' and confidence>=s.possible_min)
      and exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible' and kind<>'previous' and confidence>=s.possible_min);
    update bank_transaction_matches m set classification = case
        when (second is not null and top-second<=s.conflict_gap and m.confidence>=top-s.conflict_gap and second>=s.weak_min and m.matched_amount>=public._bank_txn_available(t.id)) or has_prev
          or (m.claim_id is not null and m.matched_amount>=public._bank_claim_available(m.claim_id) and exists(select 1 from bank_transaction_matches o where o.claim_id=m.claim_id and o.transaction_id<>m.transaction_id and o.status='possible' and o.matched_amount>=public._bank_claim_available(m.claim_id) and abs(o.confidence-m.confidence)<=s.conflict_gap and o.confidence>=s.weak_min and m.confidence>=s.weak_min)) then 'conflict'
        when m.confidence>=s.strong_min then 'strong' when m.confidence>=s.possible_min then 'possible' else 'weak' end
      where m.transaction_id=t.id and m.status='possible';
    update bank_transaction_matches o set classification='conflict', updated_at=now() where o.status='possible' and o.transaction_id<>t.id and coalesce(o.classification,'')<>'conflict'
      and o.claim_id in (select m2.claim_id from bank_transaction_matches m2 where m2.transaction_id=t.id and m2.status='possible' and m2.classification='conflict' and m2.claim_id is not null)
      and o.matched_amount>=public._bank_claim_available(o.claim_id);
    update bank_transactions x set match_status='conflict' where x.match_status in ('unmatched','possible') and x.id in (select o.transaction_id from bank_transaction_matches o where o.transaction_id<>t.id and o.status='possible' and o.classification='conflict'
      and o.claim_id in (select m2.claim_id from bank_transaction_matches m2 where m2.transaction_id=t.id and m2.status='possible' and m2.classification='conflict' and m2.claim_id is not null));
    if exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible' and classification='conflict') then n_conf:=n_conf+1; end if;
    if exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible' and classification='strong') then n_strong:=n_strong+1; end if;
    if exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible' and kind='previous') then n_prev:=n_prev+1; end if;
    if t.match_status in ('unmatched','possible','conflict') then
      st:=case when exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible' and classification='conflict') then 'conflict'
               when exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible') then 'possible' else 'unmatched' end;
      if st='unmatched' then n_un:=n_un+1; end if;
      if st<>t.match_status then update bank_transactions set match_status=st where id=t.id; end if;
    end if;
  exception when others then errs:=errs||jsonb_build_object('txn',t.id,'error',sqlerrm); end; end loop;
  update bank_match_runs set finished_at=clock_timestamp(), duration_ms=(extract(epoch from clock_timestamp()-t0)*1000)::int, txns=n_t, claims=n_c, new_suggestions=n_new, strong=n_strong, conflicts=n_conf, unmatched=n_un, previous=n_prev, errors=errs where id=run;
  return (select to_jsonb(r) from bank_match_runs r where r.id=run);
end $$;
revoke execute on function public._bank_match_engine(uuid,uuid,jsonb,text,uuid) from public, anon, authenticated;

create or replace function public._bank_match_rejected_trg() returns trigger language plpgsql security definer set search_path=public as $$ begin
  if new.status='rejected' and old.status<>'rejected' and new.claim_id is not null then
    perform public._bank_match_engine(t.org_id,t.school_id,jsonb_build_object('claim',new.claim_id),'manual',auth.uid()) from bank_transactions t where t.id=new.transaction_id;
  end if; return null; end $$;
revoke execute on function public._bank_match_rejected_trg() from public, anon, authenticated;
drop trigger if exists bank_match_rejected_rerun on public.bank_transaction_matches;
create trigger bank_match_rejected_rerun after update of status on public.bank_transaction_matches for each row execute function public._bank_match_rejected_trg();