create or replace function public._bank_score_previous(t public.bank_transactions, p public.sf_collections, s public.bank_match_settings) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare score int:=0; matched jsonb:='[]'; differ jsonb:='[]'; missing jsonb:='[]'; d int; ref text:=public._bank_norm_ref(p.ref); begin
  if p.school_id<>t.school_id or t.direction<>'in' or p.status='reversed' or p.method not in ('bank','electronic') then return jsonb_build_object('eligible',false); end if;
  if ref is null then missing:=missing||'"ref"'; elsif ref in (public._bank_norm_ref(t.bank_ref),public._bank_norm_ref(t.bank_txn_id)) or exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof(t.extra_refs)='array' then t.extra_refs else '[]' end) x where public._bank_norm_ref(x)=ref) then score:=score+s.w_ref; matched:=matched||'"ref"'; else differ:=differ||'"ref"'; end if;
  if p.amount=t.amount then score:=score+s.w_amount; matched:=matched||'"amount"'; else differ:=differ||'"amount"'; end if;
  if p.paid_at is null or public._bank_txn_date(t) is null then missing:=missing||'"date"'; else d:=abs(public._bank_txn_date(t)-p.paid_at);
    if d<=1 then score:=score+s.w_date; matched:=matched||'"date"'; elsif d<=s.date_window_days then score:=score+(s.w_date/2); matched:=matched||'"date_near"'; else differ:=differ||'"date"'; end if; end if;
  if public._bank_norm_name(p.payer) is null or public._bank_norm_name(t.payer_name) is null then missing:=missing||'"payer_name"'; elsif public._bank_norm_name(p.payer)=public._bank_norm_name(t.payer_name) then score:=score+s.w_name; matched:=matched||'"payer_name"'; else differ:=differ||'"payer_name"'; end if;
  if not (matched ?| array['ref','payer_name']) then score:=least(score,s.weak_min-1); end if;
  return jsonb_build_object('eligible',true,'score',score,'matched',matched,'different',differ,'missing',missing,'warnings',jsonb_build_array('possible_previous_manual_payment'),
    'collection_status',p.status,'review_status',(select pt.status from public.sf_pending_transfers pt where pt.collection_id=p.id order by pt.created_at desc limit 1),
    'receipt_number',(select r.number from public.sf_receipts r where r.collection_id=p.id),'amount_diff',t.amount-p.amount,
    'rules_version',s.rules_version,'scored_at',now(),'why_not_final','previous payment link requires human confirmation; never a new collection or financial approval');
end $$;
revoke execute on function public._bank_score_previous(public.bank_transactions,public.sf_collections,public.bank_match_settings) from public,anon,authenticated;

do $mig$
declare def text;
  old1 constant text := $$for p in select p2.* from sf_collections p2 where p2.school_id=t.school_id and p2.status<>'reversed' and p2.method in ('bank','electronic') and p2.amount=t.amount$$;
  new1 constant text := $$for p in select p2.* from sf_collections p2 where p2.school_id=t.school_id and p2.status<>'reversed' and p2.method in ('bank','electronic') and p2.amount<=t.amount
      and ((public._bank_norm_ref(p2.ref) is not null and public._bank_norm_ref(p2.ref) in (public._bank_norm_ref(t.bank_ref),public._bank_norm_ref(t.bank_txn_id)))
        or (p2.payer is not null and t.payer_name is not null and public._bank_norm_name(p2.payer)=public._bank_norm_name(t.payer_name)))$$;
  old2 constant text := $$values(t.id,p.id,'previous',sc,ev,'possible',s.rules_version,run,t.amount)$$;
  new2 constant text := $$values(t.id,p.id,'previous',sc,ev,'possible',s.rules_version,run,p.amount)$$;
begin
  select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.proname='_bank_match_engine' and p.pronamespace='public'::regnamespace;
  if position(old1 in def)=0 or position(old2 in def)=0 then raise exception 'migration guard: previous-payment engine source not found'; end if;
  def:=replace(def,old1,new1); def:=replace(def,old2,new2); execute def;
end $mig$;
revoke execute on function public._bank_match_engine(uuid,uuid,jsonb,text,uuid) from public,anon,authenticated;

do $mig$
declare def text;
  old1 constant text := $$'collection',(select jsonb_build_object('id',p.id,'amount',p.amount,'paid_at',p.paid_at,'method',p.method,'ref',p.ref,'payer',p.payer,'status',p.status,'student',(select full_name from students where id=p.student_id)) from sf_collections p where p.id=m.collection_id)$$;
  new1 constant text := $$'collection',(select jsonb_build_object('id',p.id,'amount',p.amount,'paid_at',p.paid_at,'method',p.method,'ref',p.ref,'payer',p.payer,'status',p.status,
      'review_status',(select pt.status from sf_pending_transfers pt where pt.collection_id=p.id order by pt.created_at desc limit 1),
      'receipt_number',(select r.number from sf_receipts r where r.collection_id=p.id),'student',(select full_name from students where id=p.student_id)) from sf_collections p where p.id=m.collection_id)$$;
begin
  select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.proname='_bank_match_row' and p.pronamespace='public'::regnamespace;
  if position(old1 in def)=0 then raise exception 'migration guard: match row collection projection not found'; end if;
  execute replace(def,old1,new1);
end $mig$;
revoke execute on function public._bank_match_row(public.bank_transaction_matches) from public,anon,authenticated;

do $mig$
declare def text;
  old1 constant text := $$if t.match_status not in ('possible','review','unmatched','confirmed') then raise exception 'bank: transaction state % cannot be confirmed', t.match_status using errcode='23514'; end if;$$;
  new1 constant text := $$if t.match_status not in ('possible','review','unmatched','confirmed','previous_payment') or (t.match_status='previous_payment' and m.kind<>'previous') then raise exception 'bank: transaction state % cannot be confirmed', t.match_status using errcode='23514'; end if;$$;
  old2 constant text := $$update bank_transaction_matches set status='confirmed',matched_amount=t.amount,reviewed_by=auth.uid(),decided_at=now(),idem_key=k,evidence=evidence||jsonb_build_object('decision_reason',reason) where id=m.id;$$;
  new2 constant text := $$update bank_transaction_matches set status='confirmed',matched_amount=(select amount from sf_collections where id=m.collection_id),reviewed_by=auth.uid(),decided_at=now(),idem_key=k,evidence=evidence||jsonb_build_object('decision_reason',reason) where id=m.id;$$;
  old3 constant text := $$update bank_transaction_matches set status='withdrawn',updated_at=now() where status='possible' and id<>m.id and transaction_id=t.id;$$;
  new3 constant text := $$update bank_transaction_matches set status='withdrawn',updated_at=now() where status='possible' and id<>m.id and transaction_id=t.id and claim_id is not null;$$;
begin
  select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.proname='bank_match_action' and p.pronamespace='public'::regnamespace;
  if position(old1 in def)=0 or position(old2 in def)=0 or position(old3 in def)=0 then raise exception 'migration guard: previous-payment confirmation source not found'; end if;
  def:=replace(def,old1,new1); def:=replace(def,old2,new2); def:=replace(def,old3,new3); execute def;
end $mig$;

create index if not exists sf_collections_bank_match_idx on public.sf_collections(school_id,method,status,amount) where method in ('bank','electronic');
create index if not exists sf_pending_transfers_collection_status_idx on public.sf_pending_transfers(collection_id,status);
