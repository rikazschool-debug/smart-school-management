alter table public.bank_transactions drop constraint bank_transactions_match_status_check;
alter table public.bank_transactions add constraint bank_transactions_match_status_check check (match_status = any (array['unmatched','possible','review','conflict','confirmed','previous_payment','pending_approval','approved','rejected','not_student','special']));
alter table public.bank_transaction_matches drop constraint bank_transaction_matches_status_check;
alter table public.bank_transaction_matches add constraint bank_transaction_matches_status_check check (status = any (array['possible','withdrawn','confirmed','pending_approval','approved','rejected','cancelled']));
alter table public.bank_transaction_matches drop constraint bank_transaction_matches_kind_check;
alter table public.bank_transaction_matches add constraint bank_transaction_matches_kind_check check (kind = any (array['auto','manual','previous']));
alter table public.bank_transaction_matches
  add column matched_amount numeric(14,2),
  add column classification text check (classification in ('strong','possible','weak','conflict')),
  add column rules_version text,
  add column run_id uuid,
  add column idem_key uuid unique,
  add column cancel_reason text check (length(cancel_reason) between 3 and 500),
  add column special_case text check (special_case in ('multi_child','split','multi_claim','amount_diff','overpay'));
alter table public.bank_transaction_matches add constraint bank_match_cancel_reason check (status <> 'cancelled' or cancel_reason is not null);
alter table public.bank_transaction_matches add constraint bank_match_target check ((claim_id is not null) <> (collection_id is not null) or status in ('rejected','withdrawn','cancelled'));
create unique index bank_match_open_pair on public.bank_transaction_matches (transaction_id, coalesce(claim_id, collection_id)) where status in ('possible','withdrawn');
create unique index bank_match_live_pair on public.bank_transaction_matches (transaction_id, coalesce(claim_id, collection_id)) where status in ('confirmed','pending_approval');
create unique index bank_match_one_previous on public.bank_transaction_matches (collection_id) where kind='previous' and status in ('confirmed','pending_approval');
alter table public.bank_transactions add column special_note text check (length(special_note) <= 500);

create table public.bank_match_settings(
  org_id uuid primary key references organizations(id),
  rules_version text not null default 'v1',
  w_ref int not null default 45, w_amount int not null default 20, w_payer int not null default 15, w_date int not null default 10, w_name int not null default 5, w_bank int not null default 5,
  date_window_days int not null default 5 check (date_window_days between 0 and 30),
  conflict_gap int not null default 10 check (conflict_gap between 0 and 50),
  strong_min int not null default 90, possible_min int not null default 70, weak_min int not null default 40,
  auto_run boolean not null default true,
  updated_by uuid, updated_at timestamptz not null default now(),
  check (w_ref+w_amount+w_payer+w_date+w_name+w_bank = 100 and least(w_ref,w_amount,w_payer,w_date,w_name,w_bank) >= 0),
  check (weak_min < possible_min and possible_min < strong_min and strong_min <= 100)
);
grant select on public.bank_match_settings to authenticated; grant all on public.bank_match_settings to service_role;
alter table public.bank_match_settings enable row level security;
create policy "rpc only" on public.bank_match_settings for all to authenticated using (false) with check (false);

create table public.bank_match_runs(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id), school_id uuid references schools(id),
  trigger text not null check (trigger in ('auto_txn','auto_claim','auto_reversal','manual')),
  scope jsonb not null default '{}', rules_version text not null,
  started_at timestamptz not null default clock_timestamp(), finished_at timestamptz, duration_ms int,
  txns int not null default 0, claims int not null default 0, new_suggestions int not null default 0, strong int not null default 0,
  conflicts int not null default 0, unmatched int not null default 0, previous int not null default 0, errors jsonb not null default '[]', actor uuid
);
create index bank_match_runs_org_idx on public.bank_match_runs(org_id, started_at desc);
create index bank_match_runs_school_idx on public.bank_match_runs(school_id);
grant select on public.bank_match_runs to authenticated; grant all on public.bank_match_runs to service_role;
alter table public.bank_match_runs enable row level security;
create policy "rpc only" on public.bank_match_runs for all to authenticated using (false) with check (false);

create table public.bank_payer_accounts(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id), school_id uuid not null references schools(id),
  guardian_id uuid not null references guardians(id),
  payer_account_hash text not null, payer_account_masked text, payer_name text check (length(payer_name) <= 200),
  shared boolean not null default false,
  status text not null default 'verified' check (status in ('verified','revoked')),
  evidence_match uuid references bank_transaction_matches(id),
  verified_by uuid not null, verified_at timestamptz not null default now(),
  revoked_by uuid, revoked_at timestamptz, revoke_reason text check (length(revoke_reason) between 3 and 500),
  check (status <> 'revoked' or (revoked_by is not null and revoke_reason is not null))
);
create unique index bank_payer_live on public.bank_payer_accounts(guardian_id, payer_account_hash) where status='verified';
create index bank_payer_hash_idx on public.bank_payer_accounts(payer_account_hash);
create index bank_payer_org_idx on public.bank_payer_accounts(org_id);
create index bank_payer_school_idx on public.bank_payer_accounts(school_id);
create index bank_payer_evidence_idx on public.bank_payer_accounts(evidence_match);
grant select on public.bank_payer_accounts to authenticated; grant all on public.bank_payer_accounts to service_role;
alter table public.bank_payer_accounts enable row level security;
create policy "rpc only" on public.bank_payer_accounts for all to authenticated using (false) with check (false);
create trigger bank_payer_accounts_audit after insert or update on public.bank_payer_accounts for each row execute function public._bank_audit_trg();
create trigger bank_payer_accounts_nodel before delete on public.bank_payer_accounts for each row execute function public._bank_nodelete_trg();
create trigger bank_match_runs_nodel before delete on public.bank_match_runs for each row execute function public._bank_nodelete_trg();
create trigger bank_match_settings_audit after insert or update on public.bank_match_settings for each row execute function public._bank_audit_trg();

create or replace function public._bank_step_ok(_kind text, _from text, _to text) returns boolean language sql stable set search_path to 'public' as $$
  select case
  when _kind='claim' then _from is not distinct from _to or (_from,_to) in (
    ('submitted','under_review'),('submitted','cancelled'),('submitted','rejected'),
    ('under_review','awaiting_txn'),('under_review','needs_info'),('under_review','rejected'),('under_review','cancelled'),
    ('awaiting_txn','under_review'),('awaiting_txn','needs_info'),('awaiting_txn','rejected'),('awaiting_txn','cancelled'),
    ('needs_info','under_review'),('needs_info','rejected'),('needs_info','cancelled'),
    ('submitted','matched'),('under_review','matched'),('awaiting_txn','matched'),('needs_info','matched'),
    ('submitted','pending_financial'),('under_review','pending_financial'),('awaiting_txn','pending_financial'),('needs_info','pending_financial'),
    ('matched','pending_financial'),('pending_financial','matched'),('matched','under_review'),('pending_financial','under_review'))
  when _kind='txn_match' then _from is not distinct from _to or (_from in ('unmatched','possible','review','conflict') and _to in ('unmatched','possible','review','conflict','confirmed','pending_approval','previous_payment','not_student','special'))
    or (_from in ('confirmed','pending_approval') and _to in ('confirmed','pending_approval','unmatched','possible','review','conflict','special'))
    or (_from in ('previous_payment','not_student','special') and _to in ('unmatched','possible','review','conflict'))
  when _kind='match' then _from is not distinct from _to or (_from,_to) in (('possible','confirmed'),('possible','pending_approval'),('possible','rejected'),('possible','withdrawn'),('withdrawn','possible'),('withdrawn','rejected'),
    ('confirmed','pending_approval'),('pending_approval','confirmed'),('confirmed','cancelled'),('pending_approval','cancelled'))
  else public._bank_step_ok_pre05(_kind,_from,_to) end
$$;

create or replace function public._bank_claim_phase05_guard() returns trigger language plpgsql set search_path to 'public' as $function$ begin
  if current_setting('rikaz.bank_claim_rpc',true)<>'on' then raise exception 'bank: claim changes require a guarded RPC' using errcode='42501'; end if;
  if new.status='approved' or old.status='approved' then raise exception 'bank: financial approval is disabled until phase 07' using errcode='42501'; end if;
  if (new.status in ('matched','pending_financial') or old.status in ('matched','pending_financial')) and new.status is distinct from old.status and current_setting('rikaz.bank_match_rpc',true)<>'on' then raise exception 'bank: bank matching changes require the matching RPC' using errcode='42501'; end if;
  if new.revision<>old.revision+1 then raise exception 'bank: claim revision conflict' using errcode='23514'; end if;
  if row(new.guardian_id,new.org_id,new.school_id,new.account_id,new.request_key,new.claim_no) is distinct from row(old.guardian_id,old.org_id,old.school_id,old.account_id,old.request_key,old.claim_no) then raise exception 'bank: claim identity is immutable' using errcode='42501'; end if;
  if row(new.amount,new.transfer_date,new.transfer_time,new.sender_bank,new.claimed_ref,new.payer_name,new.payer_account_masked,new.payer_account_enc,new.payer_account_hash,new.guardian_note,new.remainder_kind,new.remainder_student_id) is distinct from row(old.amount,old.transfer_date,old.transfer_time,old.sender_bank,old.claimed_ref,old.payer_name,old.payer_account_masked,old.payer_account_enc,old.payer_account_hash,old.guardian_note,old.remainder_kind,old.remainder_student_id)
    and not(old.status='needs_info' and new.status='under_review') then raise exception 'bank: original claim data can only change through completion' using errcode='42501'; end if;
  return new;
end $function$;

create or replace function public._bank_match_phase06_guard() returns trigger language plpgsql set search_path to 'public' as $$ begin
  if new.status='approved' then raise exception 'bank: financial approval is disabled until phase 07' using errcode='42501'; end if;
  if tg_op='UPDATE' and row(new.transaction_id,new.claim_id,new.collection_id,new.kind) is distinct from row(old.transaction_id,old.claim_id,old.collection_id,old.kind) then raise exception 'bank: match identity is immutable' using errcode='42501'; end if;
  return new; end $$;
create trigger bank_match_phase06_guard before insert or update on public.bank_transaction_matches for each row execute function public._bank_match_phase06_guard();

create or replace function public._bank_match_cap_trg() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare t bank_transactions; tx_used numeric; cl_used numeric; cl_amount numeric; rev numeric; begin
  if new.status not in ('confirmed','pending_approval') then return new; end if;
  select * into t from bank_transactions where id=new.transaction_id for update;
  if new.matched_amount is null or new.matched_amount<=0 then raise exception 'bank: matched amount required' using errcode='22023'; end if;
  rev:=coalesce((select sum(r.amount) from bank_transactions r where r.reversal_of=t.id),0);
  tx_used:=coalesce((select sum(m.matched_amount) from bank_transaction_matches m where m.transaction_id=t.id and m.id<>new.id and m.status in ('confirmed','pending_approval')),0);
  if tx_used+new.matched_amount > t.amount-rev then raise exception 'bank: transaction amount already fully matched' using errcode='23514'; end if;
  if new.claim_id is not null then
    select amount into cl_amount from bank_transfer_claims where id=new.claim_id for update;
    cl_used:=coalesce((select sum(m.matched_amount) from bank_transaction_matches m where m.claim_id=new.claim_id and m.id<>new.id and m.status in ('confirmed','pending_approval')),0);
    if cl_used+new.matched_amount > cl_amount then raise exception 'bank: claim amount already fully matched' using errcode='23514'; end if;
    if exists(select 1 from bank_transaction_matches m where m.transaction_id=t.id and m.id<>new.id and m.kind='previous' and m.status in ('confirmed','pending_approval')) then raise exception 'bank: transaction is linked to a previous payment' using errcode='23514'; end if;
  else
    if exists(select 1 from bank_transaction_matches m where m.transaction_id=t.id and m.id<>new.id and m.claim_id is not null and m.status in ('confirmed','pending_approval')) then raise exception 'bank: transaction is already matched to a claim' using errcode='23514'; end if;
    if exists(select 1 from bank_collection_links l where l.collection_id=new.collection_id and l.transaction_id<>t.id) then raise exception 'bank: payment already linked to another transaction' using errcode='23514'; end if;
  end if;
  return new; end $$;
revoke execute on function public._bank_match_cap_trg() from public, anon, authenticated;
create trigger bank_match_cap before insert or update on public.bank_transaction_matches for each row execute function public._bank_match_cap_trg();

create or replace function public._bank_norm_name(_s text) returns text language sql immutable set search_path=public as $$
  select nullif(btrim(regexp_replace(regexp_replace(translate(lower(regexp_replace(coalesce(_s,''), '[\u064B-\u065F\u0670\u0640]', '', 'g')), 'أإآٱةىؤئ', 'اااايهيوي'), '[^[:alnum:]\s]', ' ', 'g'), '\s+', ' ', 'g')),'')
$$;
create or replace function public._bank_norm_ref(_s text) returns text language sql immutable set search_path=public as $$
  select nullif(upper(regexp_replace(coalesce(_s,''), '[\s\-]', '', 'g')),'')
$$;
create or replace function public._bank_txn_date(t bank_transactions) returns date language sql stable set search_path=public as $$
  select coalesce(t.value_date, t.booking_date, (t.occurred_at at time zone 'Asia/Riyadh')::date, (t.received_at at time zone 'Asia/Riyadh')::date)
$$;
create or replace function public._bank_settings(_org uuid) returns bank_match_settings language sql stable security definer set search_path=public as $$
  select coalesce((select s from bank_match_settings s where s.org_id=_org), row(_org,'v1',45,20,15,10,5,5,5,10,90,70,40,true,null,now())::bank_match_settings)
$$;
create or replace function public._bank_txn_available(_txn uuid) returns numeric language sql stable security definer set search_path=public as $$
  select t.amount - coalesce((select sum(r.amount) from bank_transactions r where r.reversal_of=t.id),0)
    - coalesce((select sum(m.matched_amount) from bank_transaction_matches m where m.transaction_id=t.id and m.status in ('confirmed','pending_approval')),0)
  from bank_transactions t where t.id=_txn
$$;
create or replace function public._bank_claim_available(_claim uuid) returns numeric language sql stable security definer set search_path=public as $$
  select c.amount - coalesce((select sum(m.matched_amount) from bank_transaction_matches m where m.claim_id=c.id and m.status in ('confirmed','pending_approval')),0)
  from bank_transfer_claims c where c.id=_claim
$$;

create or replace function public._bank_score_claim(t bank_transactions, c bank_transfer_claims, s bank_match_settings) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare score int:=0; matched jsonb:='[]'; differ jsonb:='[]'; missing jsonb:='[]'; warn jsonb:='[]'; d int; ref text:=public._bank_norm_ref(c.claimed_ref); payer_ok boolean; avail numeric:=public._bank_txn_available(t.id); cav numeric:=public._bank_claim_available(c.id); nt text; nc text; begin
  if t.school_id<>c.school_id or t.account_id<>c.account_id or t.currency<>'SAR' or t.direction<>'in' then return jsonb_build_object('eligible',false); end if;
  if ref is null then missing:=missing||'"ref"'; elsif ref in (public._bank_norm_ref(t.bank_ref), public._bank_norm_ref(t.bank_txn_id)) or exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof(t.extra_refs)='array' then t.extra_refs else '[]' end) x where public._bank_norm_ref(x)=ref) then
    score:=score+s.w_ref; matched:=matched||'"ref"'; warn:=warn||'"ref_guardian_entered_uniqueness_unproven"';
  else differ:=differ||'"ref"'; end if;
  if c.amount=t.amount then score:=score+s.w_amount; matched:=matched||'"amount"'; else differ:=differ||'"amount"'; warn:=warn||'"amount_difference"'; end if;
  if t.payer_account_hash is null then missing:=missing||'"payer_account"';
  else payer_ok:= c.payer_account_hash=t.payer_account_hash or exists(select 1 from bank_payer_accounts p where p.guardian_id=c.guardian_id and p.payer_account_hash=t.payer_account_hash and p.status='verified');
    if payer_ok then score:=score+s.w_payer; matched:=matched||'"payer_account"'; warn:=warn||'"payer_account_not_proof_of_student"';
    elsif c.payer_account_hash is null then missing:=missing||'"payer_account"'; else differ:=differ||'"payer_account"'; end if;
    if exists(select 1 from bank_payer_accounts p where p.payer_account_hash=t.payer_account_hash and p.status='verified' and p.shared) then warn:=warn||'"shared_payer_account"'; end if;
  end if;
  if c.transfer_date is null or public._bank_txn_date(t) is null then missing:=missing||'"date"';
  else d:=abs(public._bank_txn_date(t)-c.transfer_date);
    if d<=1 then score:=score+s.w_date; matched:=matched||'"date"'; elsif d<=s.date_window_days then score:=score+(s.w_date/2); matched:=matched||'"date_near"'; else differ:=differ||'"date"'; end if;
  end if;
  nt:=public._bank_norm_name(t.payer_name); nc:=public._bank_norm_name(c.payer_name);
  if nt is null or nc is null then missing:=missing||'"payer_name"'; elsif nt=nc or (length(nc)>=6 and position(nc in nt)>0) or (length(nt)>=6 and position(nt in nc)>0) then score:=score+s.w_name; matched:=matched||'"payer_name"'; else differ:=differ||'"payer_name"'; end if;
  if public._bank_norm_name(c.sender_bank) is null or public._bank_norm_name(t.raw->>'sender_bank') is null then missing:=missing||'"sender_bank"';
  elsif public._bank_norm_name(c.sender_bank)=public._bank_norm_name(t.raw->>'sender_bank') then score:=score+s.w_bank; matched:=matched||'"sender_bank"'; else differ:=differ||'"sender_bank"'; end if;
  if exists(select 1 from bank_transactions r where r.reversal_of=t.id) then warn:=warn||'"reversal_exists"'; end if;
  if c.duplicate_suspected then warn:=warn||'"claim_duplicate_suspected"'; end if;
  if avail<=0 then warn:=warn||'"transaction_fully_used"'; end if;
  if not (matched ?| array['ref','payer_account','payer_name','sender_bank']) then score:=least(score, s.weak_min-1); warn:=warn||'"insufficient_identity_factors"'; end if;
  return jsonb_build_object('eligible',true,'score',least(score,100),'matched',matched,'different',differ,'missing',missing,'warnings',warn,
    'amount_diff',t.amount-c.amount,'txn_available',avail,'claim_available',cav,'rules_version',s.rules_version,'scored_at',now(),
    'why_not_final','phase06_requires_human_bank_confirmation; no trusted bank reference specification');
end $$;

create or replace function public._bank_score_previous(t bank_transactions, p sf_collections, s bank_match_settings) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare score int:=0; matched jsonb:='[]'; differ jsonb:='[]'; missing jsonb:='[]'; d int; begin
  if p.school_id<>t.school_id or t.direction<>'in' or p.status='reversed' or p.method not in ('bank','electronic') then return jsonb_build_object('eligible',false); end if;
  if public._bank_norm_ref(p.ref) is null then missing:=missing||'"ref"'; elsif public._bank_norm_ref(p.ref) in (public._bank_norm_ref(t.bank_ref),public._bank_norm_ref(t.bank_txn_id)) then score:=score+s.w_ref; matched:=matched||'"ref"'; else differ:=differ||'"ref"'; end if;
  if p.amount=t.amount then score:=score+s.w_amount; matched:=matched||'"amount"'; else differ:=differ||'"amount"'; end if;
  if p.paid_at is null or public._bank_txn_date(t) is null then missing:=missing||'"date"'; else d:=abs(public._bank_txn_date(t)-p.paid_at);
    if d<=1 then score:=score+s.w_date; matched:=matched||'"date"'; elsif d<=s.date_window_days then score:=score+(s.w_date/2); matched:=matched||'"date_near"'; else differ:=differ||'"date"'; end if; end if;
  if public._bank_norm_name(p.payer) is null or public._bank_norm_name(t.payer_name) is null then missing:=missing||'"payer_name"'; elsif public._bank_norm_name(p.payer)=public._bank_norm_name(t.payer_name) then score:=score+s.w_name; matched:=matched||'"payer_name"'; else differ:=differ||'"payer_name"'; end if;
  if not (matched ?| array['ref','payer_name']) then score:=least(score, s.weak_min-1); end if;
  return jsonb_build_object('eligible',true,'score',score,'matched',matched,'different',differ,'missing',missing,'warnings',jsonb_build_array('possible_previous_manual_payment'),
    'collection_status',p.status,'rules_version',s.rules_version,'scored_at',now(),'why_not_final','previous payment link requires human confirmation; never a new collection');
end $$;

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
      and public._bank_claim_available(c4.id)>0 and not exists(select 1 from bank_transaction_matches r where r.transaction_id=t.id and r.claim_id=c4.id and r.status in ('rejected','confirmed','pending_approval','cancelled')) loop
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
    select max(confidence) into top from bank_transaction_matches where transaction_id=t.id and status='possible';
    select confidence into second from bank_transaction_matches where transaction_id=t.id and status='possible' order by confidence desc offset 1 limit 1;
    has_prev:=exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible' and kind='previous' and confidence>=s.possible_min)
      and exists(select 1 from bank_transaction_matches where transaction_id=t.id and status='possible' and kind<>'previous' and confidence>=s.possible_min);
    update bank_transaction_matches m set classification = case
        when (second is not null and top-second<=s.conflict_gap and m.confidence>=top-s.conflict_gap and second>=s.weak_min) or has_prev
          or exists(select 1 from bank_transaction_matches o where o.claim_id=m.claim_id and o.transaction_id<>m.transaction_id and o.status='possible' and abs(o.confidence-m.confidence)<=s.conflict_gap and o.confidence>=s.possible_min and m.confidence>=s.possible_min) then 'conflict'
        when m.confidence>=s.strong_min then 'strong' when m.confidence>=s.possible_min then 'possible' else 'weak' end
      where m.transaction_id=t.id and m.status='possible';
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
revoke execute on function public._bank_match_engine(uuid,uuid,jsonb,text,uuid), public._bank_score_claim(bank_transactions,bank_transfer_claims,bank_match_settings), public._bank_score_previous(bank_transactions,sf_collections,bank_match_settings), public._bank_settings(uuid), public._bank_txn_available(uuid), public._bank_claim_available(uuid) from public, anon, authenticated;
grant execute on function public._bank_match_engine(uuid,uuid,jsonb,text,uuid) to service_role;

create or replace function public._bank_match_auto_trg() returns trigger language plpgsql security definer set search_path=public as $$
declare o uuid; sch uuid; sc jsonb; trg text; begin
  if tg_table_name='bank_transactions' then
    if new.direction='in' and tg_op='INSERT' then o:=new.org_id; sch:=new.school_id; sc:=jsonb_build_object('txn',new.id); trg:='auto_txn';
    elsif new.reversal_of is not null and tg_op='INSERT' then o:=new.org_id; sch:=new.school_id; sc:=jsonb_build_object('txn',new.reversal_of); trg:='auto_reversal';
      update bank_transactions set match_status='special', special_note='reversal/return received' where id=new.reversal_of and match_status in ('confirmed','pending_approval','previous_payment');
    elsif tg_op='UPDATE' and new.status in ('reversed','returned') and old.status not in ('reversed','returned') then
      update bank_transactions set match_status='special', special_note='transaction '||new.status where id=new.id and match_status in ('confirmed','pending_approval','previous_payment');
      return null;
    else return null; end if;
  else
    if not (tg_op='INSERT' or new.status is distinct from old.status or new.data_version is distinct from old.data_version) or new.status not in ('submitted','under_review','awaiting_txn','needs_info') then return null; end if;
    o:=new.org_id; sch:=new.school_id; sc:=jsonb_build_object('claim',new.id,'account',new.account_id); trg:='auto_claim';
  end if;
  if not (public._bank_settings(o)).auto_run then return null; end if;
  begin perform public._bank_match_engine(o,sch,sc,trg,auth.uid()); exception when others then raise warning 'bank match auto run failed: %', sqlerrm; end;
  return null; end $$;
revoke execute on function public._bank_match_auto_trg() from public, anon, authenticated;
create trigger bank_txn_match_auto after insert or update of status on public.bank_transactions for each row execute function public._bank_match_auto_trg();
create trigger bank_claim_match_auto after insert or update on public.bank_transfer_claims for each row execute function public._bank_match_auto_trg();

create or replace function public._bank_match_ok(_school uuid, _action text) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from schools s join organizations o on o.id=s.org_id and o.is_active where s.id=_school and s.is_active)
    and (coalesce(public.is_org_owner(public.school_org(_school)),false) or (_action in ('match_view','match_run','match_confirm','match_reject','match_unconfirm','txn_classify','payer_view','payer_verify') and public.perm_allows(_school,'bank_reconciliation',_action)))
$$;
revoke execute on function public._bank_match_ok(uuid,text) from public, anon; grant execute on function public._bank_match_ok(uuid,text) to authenticated, service_role;

alter function public.perm_catalog() rename to _perm_catalog_v_bank06;
create function public.perm_catalog() returns jsonb language sql stable security definer set search_path=public as $$
  with b as(select public._perm_catalog_v_bank06() c), s as(select jsonb_agg(case when x.value->>'key'='bank_reconciliation' then jsonb_set(jsonb_set(x.value,'{actions}',coalesce(x.value->'actions','[]')||'["match_view","match_run","match_confirm","match_reject","match_unconfirm","txn_classify","payer_view","payer_verify"]'::jsonb),'{labels}',coalesce(x.value->'labels','{}')||jsonb_build_object('match_view','عرض اقتراحات المطابقة','match_run','تشغيل محرك المطابقة','match_confirm','تأكيد المطابقة البنكية','match_reject','رفض اقتراح المطابقة','match_unconfirm','إلغاء تأكيد المطابقة','txn_classify','تصنيف الحركات البنكية','payer_view','عرض حسابات المحولين','payer_verify','توثيق حسابات المحولين')) else x.value end) sections from b,jsonb_array_elements(b.c->'sections') x)
  select jsonb_set(b.c,'{sections}',s.sections) from b,s
$$;
revoke all on function public.perm_catalog() from public,anon; grant execute on function public.perm_catalog() to authenticated,service_role;
alter function public._perm_valid(text,text,text) rename to _perm_valid_pre_bank06;
create function public._perm_valid(_section text,_action text,_scope text) returns boolean language sql stable set search_path=public as $$
  select case when _section='bank_reconciliation' then _action in ('view','import','claim_view','claim_review','claim_info','claim_reject','claim_files','match_view','match_run','match_confirm','match_reject','match_unconfirm','txn_classify','payer_view','payer_verify') and (_scope is null or _scope in ('branch','org')) else public._perm_valid_pre_bank06(_section,_action,_scope) end
$$;
revoke all on function public._perm_valid(text,text,text) from public,anon; grant execute on function public._perm_valid(text,text,text) to authenticated,service_role;

create or replace function public.bank_match_run(_school uuid, _scope jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public as $$ begin
  if not public._bank_match_ok(_school,'match_run') then raise exception 'not allowed' using errcode='42501'; end if;
  if _scope ? 'txn' and not exists(select 1 from bank_transactions where id=(_scope->>'txn')::uuid and school_id=_school) then raise exception 'not allowed' using errcode='42501'; end if;
  if _scope ? 'claim' and not exists(select 1 from bank_transfer_claims where id=(_scope->>'claim')::uuid and school_id=_school) then raise exception 'not allowed' using errcode='42501'; end if;
  if _scope ? 'account' and not exists(select 1 from bank_accounts where id=(_scope->>'account')::uuid and school_id=_school) then raise exception 'not allowed' using errcode='42501'; end if;
  return public._bank_match_engine(public.school_org(_school),_school,coalesce(_scope,'{}'),'manual',auth.uid());
end $$;

create or replace function public._bank_match_row(m bank_transaction_matches) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('id',m.id,'status',m.status,'kind',m.kind,'classification',m.classification,'confidence',m.confidence,'evidence',m.evidence,'matched_amount',m.matched_amount,'rules_version',m.rules_version,
    'special_case',m.special_case,'decided_at',m.decided_at,'reviewed_by',public._adm_name(m.reviewed_by),'reject_reason',m.reject_reason,'cancel_reason',m.cancel_reason,'created_at',m.created_at,'updated_at',m.updated_at,
    'txn',(select jsonb_build_object('id',t.id,'amount',t.amount,'currency',t.currency,'date',public._bank_txn_date(t),'occurred_at',t.occurred_at,'bank_ref',t.bank_ref,'payer_name',t.payer_name,'payer_masked',t.payer_account_masked,'description',t.description,'source',t.source,'status',t.status,'match_status',t.match_status,
        'account',(select jsonb_build_object('id',a.id,'iban_last4',right(a.iban,4),'bank',b.name_ar,'bank_code',b.code) from bank_accounts a join banks b on b.id=a.bank_id where a.id=t.account_id)) from bank_transactions t where t.id=m.transaction_id),
    'claim',(select jsonb_build_object('id',c.id,'claim_no',c.claim_no,'amount',c.amount,'status',c.status,'transfer_date',c.transfer_date,'claimed_ref',c.claimed_ref,'payer_name',c.payer_name,'guardian',g.full_name,
        'students',coalesce((select jsonb_agg(st.full_name order by st.full_name) from bank_transfer_claim_students cs join students st on st.id=cs.student_id where cs.claim_id=c.id),'[]')) from bank_transfer_claims c join guardians g on g.id=c.guardian_id where c.id=m.claim_id),
    'collection',(select jsonb_build_object('id',p.id,'amount',p.amount,'paid_at',p.paid_at,'method',p.method,'ref',p.ref,'payer',p.payer,'status',p.status,'student',(select full_name from students where id=p.student_id)) from sf_collections p where p.id=m.collection_id),
    'competitors',(select count(*) from bank_transaction_matches o where o.id<>m.id and o.status='possible' and (o.transaction_id=m.transaction_id or (m.claim_id is not null and o.claim_id=m.claim_id))))
$$;
revoke execute on function public._bank_match_row(bank_transaction_matches) from public, anon, authenticated;

create or replace function public.bank_match_list(_school uuid, _f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$
declare lim int:=least(greatest(coalesce((_f->>'limit')::int,25),1),200); off int:=greatest(coalesce((_f->>'offset')::int,0),0); q text:=nullif(btrim(_f->>'q'),''); tab text:=coalesce(_f->>'tab','suggestions'); total int; rows jsonb; begin
  if not public._bank_match_ok(_school,'match_view') then raise exception 'not allowed' using errcode='42501'; end if;
  with base as (
    select m.* from bank_transaction_matches m join bank_transactions t on t.id=m.transaction_id left join bank_transfer_claims c on c.id=m.claim_id left join guardians g on g.id=c.guardian_id
    where t.school_id=_school and case tab when 'suggestions' then m.status='possible' and coalesce(m.classification,'')<>'conflict' when 'conflicts' then m.status='possible' and m.classification='conflict'
        when 'confirmed' then m.status in ('confirmed','pending_approval') and m.kind<>'previous' when 'previous' then m.kind='previous' and m.status in ('possible','confirmed','pending_approval')
        when 'pending_financial' then m.status='pending_approval' when 'decided' then m.status in ('rejected','cancelled') else false end
      and (_f->>'class' is null or m.classification=_f->>'class')
      and (q is null or c.claim_no ilike '%'||q||'%' or t.bank_ref ilike '%'||q||'%' or g.full_name ilike '%'||q||'%' or t.payer_name ilike '%'||q||'%' or t.amount::text=q))
  select coalesce(jsonb_agg(public._bank_match_row(mm) order by b.ord),'[]') into rows from (select base.id, row_number() over (order by case when _f->>'sort'='date' then base.created_at end desc nulls last, case when _f->>'sort'='amount' then base.matched_amount end desc nulls last, base.confidence desc, base.created_at desc) ord from base order by ord limit lim offset off) b join bank_transaction_matches mm on mm.id=b.id;
  select count(*) into total from bank_transaction_matches m join bank_transactions t on t.id=m.transaction_id left join bank_transfer_claims c on c.id=m.claim_id left join guardians g on g.id=c.guardian_id
    where t.school_id=_school and case tab when 'suggestions' then m.status='possible' and coalesce(m.classification,'')<>'conflict' when 'conflicts' then m.status='possible' and m.classification='conflict'
        when 'confirmed' then m.status in ('confirmed','pending_approval') and m.kind<>'previous' when 'previous' then m.kind='previous' and m.status in ('possible','confirmed','pending_approval')
        when 'pending_financial' then m.status='pending_approval' when 'decided' then m.status in ('rejected','cancelled') else false end
      and (_f->>'class' is null or m.classification=_f->>'class')
      and (q is null or c.claim_no ilike '%'||q||'%' or t.bank_ref ilike '%'||q||'%' or g.full_name ilike '%'||q||'%' or t.payer_name ilike '%'||q||'%' or t.amount::text=q);
  return jsonb_build_object('total',total,'rows',rows);
end $$;

create or replace function public.bank_match_detail(_match uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare m bank_transaction_matches; sch uuid; begin
  select * into m from bank_transaction_matches where id=_match; select school_id into sch from bank_transactions where id=m.transaction_id;
  if m.id is null or not public._bank_match_ok(sch,'match_view') then raise exception 'not allowed' using errcode='42501'; end if;
  return public._bank_match_row(m) || jsonb_build_object(
    'alternatives',coalesce((select jsonb_agg(public._bank_match_row(o) order by o.confidence desc) from bank_transaction_matches o where o.id<>m.id and o.status in ('possible','confirmed','pending_approval') and (o.transaction_id=m.transaction_id or (m.claim_id is not null and o.claim_id=m.claim_id))),'[]'),
    'history',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'at',e.created_at,'actor',public._adm_name(e.actor),'after',e.after_data) order by e.id) from bank_events e where e.entity='bank_transaction_matches' and e.entity_id=m.id),'[]'),
    'claim_events',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'to',e.to_status,'note',e.note,'at',e.created_at) order by e.created_at) from bank_transfer_claim_events e where e.claim_id=m.claim_id),'[]'),
    'allocations',coalesce((select jsonb_agg(to_jsonb(a) - 'org_id') from bank_transfer_claim_allocations a where a.claim_id=m.claim_id),'[]'),
    'caps',jsonb_build_object('confirm',public._bank_match_ok(sch,'match_confirm'),'reject',public._bank_match_ok(sch,'match_reject'),'unconfirm',public._bank_match_ok(sch,'match_unconfirm'),'classify',public._bank_match_ok(sch,'txn_classify'),'payer_verify',public._bank_match_ok(sch,'payer_verify')));
end $$;

create or replace function public.bank_match_action(_match uuid, _action text, _p jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public as $$
declare m bank_transaction_matches; t bank_transactions; c bank_transfer_claims; sch uuid; k uuid:=nullif(_p->>'idem_key','')::uuid; reason text:=nullif(btrim(_p->>'reason'),''); amt numeric; perm text; full_cover boolean; done bank_transaction_matches; ev jsonb; begin
  perm:=case _action when 'confirm' then 'match_confirm' when 'reject' then 'match_reject' when 'unconfirm' then 'match_unconfirm' else null end;
  if perm is null then raise exception 'bank: unknown action' using errcode='22023'; end if;
  if k is not null then select * into done from bank_transaction_matches where idem_key=k; if done.id is not null then
    if done.id<>_match then raise exception 'bank: idempotency key reused for another match' using errcode='23505'; end if;
    return jsonb_build_object('id',done.id,'status',done.status,'replayed',true); end if; end if;
  select * into m from bank_transaction_matches where id=_match for update;
  if m.id is null then raise exception 'not allowed' using errcode='42501'; end if;
  select * into t from bank_transactions where id=m.transaction_id for update; sch:=t.school_id;
  if not public._bank_match_ok(sch,perm) then raise exception 'not allowed' using errcode='42501'; end if;
  if m.claim_id is not null then select * into c from bank_transfer_claims where id=m.claim_id for update; end if;
  perform set_config('rikaz.bank_action','match_'||_action,true); perform set_config('rikaz.bank_match_rpc','on',true); perform set_config('rikaz.bank_claim_rpc','on',true);
  if _action='reject' then
    if m.status not in ('possible','withdrawn') then raise exception 'bank: only open suggestions can be rejected' using errcode='23514'; end if;
    if reason is null or length(reason)<3 then raise exception 'bank: reason required' using errcode='22023'; end if;
    update bank_transaction_matches set status='rejected',reject_reason=reason,reviewed_by=auth.uid(),decided_at=now(),idem_key=k where id=m.id;
    perform public._bank_match_engine(t.org_id,sch,jsonb_build_object('txn',t.id),'manual',auth.uid());
    return jsonb_build_object('id',m.id,'status','rejected');
  elsif _action='confirm' then
    if m.status<>'possible' then raise exception 'bank: suggestion is no longer open' using errcode='23514'; end if;
    if coalesce((_p->>'expected_updated_at')::timestamptz, m.updated_at) <> m.updated_at then raise exception 'bank: suggestion changed, reload' using errcode='40001'; end if;
    if m.classification='conflict' or exists(select 1 from bank_transaction_matches o where o.id<>m.id and o.status='possible' and o.classification='conflict' and (o.transaction_id=m.transaction_id or (m.claim_id is not null and o.claim_id=m.claim_id))) then
      raise exception 'bank: resolve the conflict first (reject competing suggestions)' using errcode='23514'; end if;
    if t.status in ('reversed','returned') or exists(select 1 from bank_transactions r where r.reversal_of=t.id and r.amount>=t.amount) then raise exception 'bank: transaction reversed or returned' using errcode='23514'; end if;
    if t.match_status not in ('possible','review','unmatched','confirmed') then raise exception 'bank: transaction state % cannot be confirmed', t.match_status using errcode='23514'; end if;
    if m.kind<>'previous' then
      if c.id is null or c.status not in ('submitted','under_review','awaiting_txn','needs_info','matched') then raise exception 'bank: claim is not open' using errcode='23514'; end if;
      if not exists(select 1 from schools s join organizations o on o.id=s.org_id and o.is_active where s.id=c.school_id and s.is_active) or c.school_id<>t.school_id or c.account_id<>t.account_id then raise exception 'not allowed' using errcode='42501'; end if;
      amt:=coalesce(nullif(_p->>'amount','')::numeric, least(public._bank_txn_available(t.id), public._bank_claim_available(c.id)));
      if amt<=0 or amt>public._bank_txn_available(t.id) or amt>public._bank_claim_available(c.id) then raise exception 'bank: amount exceeds the available transaction or claim amount' using errcode='23514'; end if;
      if amt<>c.amount and reason is null then raise exception 'bank: reason required for partial or different amounts' using errcode='22023'; end if;
      ev:=public._bank_score_claim(t,c,public._bank_settings(t.org_id));
      full_cover:= public._bank_claim_available(c.id)-amt=0;
      update bank_transaction_matches set status=case when full_cover then 'pending_approval' else 'confirmed' end,matched_amount=amt,evidence=ev||jsonb_build_object('decision_reason',reason,'confirmed_score',ev->'score'),reviewed_by=auth.uid(),decided_at=now(),idem_key=k,
        special_case=case when amt<>t.amount and t.amount>c.amount then 'overpay' when amt<>c.amount then 'split' when amt<>t.amount then 'multi_claim' when (select count(*) from bank_transfer_claim_students s where s.claim_id=c.id)>1 then 'multi_child' else null end where id=m.id;
      update bank_transactions set match_status=case when public._bank_txn_available(t.id)=0 then 'pending_approval' else 'confirmed' end where id=t.id;
      update bank_transfer_claims set status=case when full_cover then 'pending_financial' else 'matched' end, transaction_id=coalesce(transaction_id,t.id), reviewed_by=auth.uid(), reviewed_at=now(), revision=revision+1 where id=c.id;
      insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,note,visibility,actor,revision) values(c.id,'bank_match_confirmed',c.status,case when full_cover then 'pending_financial' else 'matched' end,'تمت مطابقة الحوالة مع حركة بنكية واردة، وهي بانتظار الاعتماد المالي. لم يُسجل سداد بعد.','guardian',auth.uid(),c.revision+1);
      perform public._notify(g.user_id, c.school_id, 'bank', 'تمت مطابقة حوالتك بنكيًا', 'طلب '||c.claim_no||': وصلت الحوالة وتمت مطابقتها، وهي بانتظار الاعتماد المالي.', '/app/family', 'bank-match-'||m.id) from guardians g where g.id=c.guardian_id;
      update bank_transaction_matches set status='withdrawn',updated_at=now() where status='possible' and id<>m.id and ((full_cover and claim_id=c.id) or (transaction_id=t.id and public._bank_txn_available(t.id)=0));
    else
      if (select status from sf_collections where id=m.collection_id)='reversed' then raise exception 'bank: payment reversed' using errcode='23514'; end if;
      if exists(select 1 from bank_transaction_matches o where o.transaction_id=t.id and o.claim_id is not null and o.status in ('confirmed','pending_approval')) then raise exception 'bank: transaction is already matched to a claim' using errcode='23514'; end if;
      update bank_transaction_matches set status='confirmed',matched_amount=t.amount,reviewed_by=auth.uid(),decided_at=now(),idem_key=k,evidence=evidence||jsonb_build_object('decision_reason',reason) where id=m.id;
      update bank_transactions set match_status='previous_payment' where id=t.id;
      update bank_transaction_matches set status='withdrawn',updated_at=now() where status='possible' and id<>m.id and transaction_id=t.id;
    end if;
    return jsonb_build_object('id',m.id,'status',(select status from bank_transaction_matches where id=m.id));
  else
    if m.status not in ('confirmed','pending_approval') then raise exception 'bank: match is not confirmed' using errcode='23514'; end if;
    if reason is null or length(reason)<3 then raise exception 'bank: reason required' using errcode='22023'; end if;
    update bank_transaction_matches set status='cancelled',cancel_reason=reason,idem_key=k,updated_at=now() where id=m.id;
    update bank_transactions set match_status=case when exists(select 1 from bank_transaction_matches o where o.transaction_id=t.id and o.status in ('confirmed','pending_approval')) then 'confirmed' else 'review' end where id=t.id and match_status in ('confirmed','pending_approval','previous_payment','special');
    if c.id is not null then
      update bank_transfer_claims set status=case when exists(select 1 from bank_transaction_matches o where o.claim_id=c.id and o.status in ('confirmed','pending_approval')) then 'matched' else 'under_review' end,
        transaction_id=case when exists(select 1 from bank_transaction_matches o where o.claim_id=c.id and o.status in ('confirmed','pending_approval')) then transaction_id else null end, revision=revision+1 where id=c.id;
      insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,note,visibility,actor,revision) select c.id,'bank_match_cancelled',c.status,x.status,'أُلغيت مطابقة الحوالة وعاد الطلب للمراجعة.','guardian',auth.uid(),x.revision from bank_transfer_claims x where x.id=c.id;
    end if;
    return jsonb_build_object('id',m.id,'status','cancelled');
  end if;
end $$;

create or replace function public.bank_match_manual(_txn uuid, _claim uuid, _p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare t bank_transactions; c bank_transfer_claims; mid uuid; reason text:=nullif(btrim(_p->>'reason'),''); k uuid:=nullif(_p->>'idem_key','')::uuid; ev jsonb; begin
  select * into t from bank_transactions where id=_txn for update; select * into c from bank_transfer_claims where id=_claim for update;
  if t.id is null or c.id is null or not public._bank_match_ok(t.school_id,'match_confirm') then raise exception 'not allowed' using errcode='42501'; end if;
  if c.school_id<>t.school_id or c.account_id<>t.account_id or t.direction<>'in' or t.currency<>'SAR' then raise exception 'bank: claim and transaction must share school, account and currency' using errcode='23514'; end if;
  if reason is null or length(reason)<3 then raise exception 'bank: reason required' using errcode='22023'; end if;
  if k is not null and exists(select 1 from bank_transaction_matches where idem_key=k) then return jsonb_build_object('id',(select id from bank_transaction_matches where idem_key=k),'replayed',true); end if;
  perform set_config('rikaz.bank_action','match_manual',true);
  ev:=public._bank_score_claim(t,c,public._bank_settings(t.org_id));
  select id into mid from bank_transaction_matches where transaction_id=t.id and claim_id=c.id and status in ('possible','withdrawn');
  if mid is null then insert into bank_transaction_matches(transaction_id,claim_id,guardian_id,kind,confidence,evidence,status,classification,rules_version,matched_amount)
    values(t.id,c.id,c.guardian_id,'manual',coalesce((ev->>'score')::int,0),ev||jsonb_build_object('manual_reason',reason),'possible','possible',(public._bank_settings(t.org_id)).rules_version,least(t.amount,c.amount)) returning id into mid;
  else update bank_transaction_matches set status='possible' where id=mid; end if;
  return public.bank_match_action(mid,'confirm',_p);
end $$;

create or replace function public.bank_txn_classify(_txn uuid, _action text, _reason text) returns jsonb language plpgsql security definer set search_path=public as $$
declare t bank_transactions; st text; begin
  select * into t from bank_transactions where id=_txn for update;
  if t.id is null or not public._bank_match_ok(t.school_id,'txn_classify') then raise exception 'not allowed' using errcode='42501'; end if;
  if coalesce(length(btrim(_reason)),0)<3 then raise exception 'bank: reason required' using errcode='22023'; end if;
  st:=case _action when 'not_student' then 'not_student' when 'review' then 'review' when 'special' then 'special' when 'duplicate' then 'special' when 'reopen' then 'unmatched' else null end;
  if st is null then raise exception 'bank: unknown action' using errcode='22023'; end if;
  if t.match_status in ('confirmed','pending_approval','previous_payment') then raise exception 'bank: cancel the confirmed match first' using errcode='23514'; end if;
  perform set_config('rikaz.bank_action','txn_'||_action,true);
  update bank_transactions set match_status=st, special_note=left(case when _action='duplicate' then 'duplicate suspected: ' else '' end||btrim(_reason),500), needs_review=(_action in ('review','duplicate','special')) where id=t.id;
  if st in ('not_student','special') then update bank_transaction_matches set status='withdrawn',updated_at=now() where transaction_id=t.id and status='possible'; end if;
  if st='unmatched' then perform public._bank_match_engine(t.org_id,t.school_id,jsonb_build_object('txn',t.id),'manual',auth.uid()); end if;
  return jsonb_build_object('id',t.id,'match_status',(select match_status from bank_transactions where id=t.id));
end $$;

create or replace function public.bank_payer_verify(_match uuid, _shared boolean, _reason text) returns uuid language plpgsql security definer set search_path=public as $$
declare m bank_transaction_matches; t bank_transactions; c bank_transfer_claims; pid uuid; begin
  select * into m from bank_transaction_matches where id=_match; select * into t from bank_transactions where id=m.transaction_id; select * into c from bank_transfer_claims where id=m.claim_id;
  if m.id is null or c.id is null or not public._bank_match_ok(t.school_id,'payer_verify') then raise exception 'not allowed' using errcode='42501'; end if;
  if m.status not in ('confirmed','pending_approval') then raise exception 'bank: verify only from a confirmed bank match' using errcode='23514'; end if;
  if t.payer_account_hash is null then raise exception 'bank: transaction has no payer account' using errcode='23514'; end if;
  if coalesce(length(btrim(_reason)),0)<3 then raise exception 'bank: reason required' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','payer_verify',true);
  insert into bank_payer_accounts(org_id,school_id,guardian_id,payer_account_hash,payer_account_masked,payer_name,shared,evidence_match,verified_by)
    values(t.org_id,t.school_id,c.guardian_id,t.payer_account_hash,t.payer_account_masked,t.payer_name,coalesce(_shared,false),m.id,auth.uid())
    on conflict (guardian_id,payer_account_hash) where status='verified' do update set shared=excluded.shared returning id into pid;
  return pid; end $$;
create or replace function public.bank_payer_revoke(_id uuid, _reason text) returns void language plpgsql security definer set search_path=public as $$
declare p bank_payer_accounts; begin
  select * into p from bank_payer_accounts where id=_id for update;
  if p.id is null or not public._bank_match_ok(p.school_id,'payer_verify') then raise exception 'not allowed' using errcode='42501'; end if;
  if coalesce(length(btrim(_reason)),0)<3 then raise exception 'bank: reason required' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','payer_revoke',true);
  update bank_payer_accounts set status='revoked',revoked_by=auth.uid(),revoked_at=now(),revoke_reason=btrim(_reason) where id=_id and status='verified'; end $$;
create or replace function public.bank_payer_list(_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  if not public._bank_match_ok(_school,'payer_view') then raise exception 'not allowed' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'guardian',g.full_name,'masked',p.payer_account_masked,'payer_name',p.payer_name,'shared',p.shared,'status',p.status,'verified_at',p.verified_at,'verified_by',public._adm_name(p.verified_by),'revoke_reason',p.revoke_reason) order by p.verified_at desc)
    from bank_payer_accounts p join guardians g on g.id=p.guardian_id where p.school_id=_school),'[]'); end $$;

create or replace function public.bank_match_settings_get(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  if not public.is_org_owner(_org) then raise exception 'not allowed' using errcode='42501'; end if;
  return to_jsonb(public._bank_settings(_org)); end $$;
create or replace function public.bank_match_settings_save(_org uuid, _p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare cur bank_match_settings:=public._bank_settings(_org); v int; begin
  if not public.is_org_owner(_org) then raise exception 'not allowed' using errcode='42501'; end if;
  perform set_config('rikaz.bank_action','match_settings',true);
  v:=coalesce(nullif(substring(cur.rules_version from 2),'')::int,1);
  insert into bank_match_settings(org_id,rules_version,w_ref,w_amount,w_payer,w_date,w_name,w_bank,date_window_days,conflict_gap,strong_min,possible_min,weak_min,auto_run,updated_by,updated_at)
  values(_org,'v'||(v+1),coalesce((_p->>'w_ref')::int,cur.w_ref),coalesce((_p->>'w_amount')::int,cur.w_amount),coalesce((_p->>'w_payer')::int,cur.w_payer),coalesce((_p->>'w_date')::int,cur.w_date),coalesce((_p->>'w_name')::int,cur.w_name),coalesce((_p->>'w_bank')::int,cur.w_bank),
    coalesce((_p->>'date_window_days')::int,cur.date_window_days),coalesce((_p->>'conflict_gap')::int,cur.conflict_gap),coalesce((_p->>'strong_min')::int,cur.strong_min),coalesce((_p->>'possible_min')::int,cur.possible_min),coalesce((_p->>'weak_min')::int,cur.weak_min),coalesce((_p->>'auto_run')::boolean,cur.auto_run),auth.uid(),now())
  on conflict (org_id) do update set rules_version=excluded.rules_version,w_ref=excluded.w_ref,w_amount=excluded.w_amount,w_payer=excluded.w_payer,w_date=excluded.w_date,w_name=excluded.w_name,w_bank=excluded.w_bank,date_window_days=excluded.date_window_days,conflict_gap=excluded.conflict_gap,strong_min=excluded.strong_min,possible_min=excluded.possible_min,weak_min=excluded.weak_min,auto_run=excluded.auto_run,updated_by=excluded.updated_by,updated_at=now();
  return to_jsonb(public._bank_settings(_org)); end $$;

create or replace function public.bank_match_overview(_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare r jsonb; begin
  if not public._bank_match_ok(_school,'match_view') then raise exception 'not allowed' using errcode='42501'; end if;
  select jsonb_build_object(
    'incoming_count',count(*) filter (where t.direction='in'),'incoming_amount',coalesce(sum(t.amount) filter (where t.direction='in'),0),
    'reversed_count',count(*) filter (where t.direction in ('reversal','return') or t.status in ('reversed','returned')),
    'unmatched',count(*) filter (where t.direction='in' and t.match_status='unmatched'),'conflicts',count(*) filter (where t.match_status='conflict'),
    'confirmed',count(*) filter (where t.match_status in ('confirmed','pending_approval')),'previous_payment',count(*) filter (where t.match_status='previous_payment'),
    'pending_financial',count(*) filter (where t.match_status='pending_approval'),'not_student',count(*) filter (where t.match_status='not_student'),'special',count(*) filter (where t.match_status in ('special','review'))) into r
    from bank_transactions t join schools s on s.id=t.school_id and s.is_active join organizations o on o.id=t.org_id and o.is_active where t.school_id=_school;
  return r || jsonb_build_object(
    'strong',(select count(distinct m.transaction_id) from bank_transaction_matches m join bank_transactions x on x.id=m.transaction_id where x.school_id=_school and m.status='possible' and m.classification='strong'),
    'possible',(select count(distinct m.transaction_id) from bank_transaction_matches m join bank_transactions x on x.id=m.transaction_id where x.school_id=_school and m.status='possible' and m.classification='possible'),
    'previous_candidates',(select count(distinct m.transaction_id) from bank_transaction_matches m join bank_transactions x on x.id=m.transaction_id where x.school_id=_school and m.status='possible' and m.kind='previous'),
    'matched_amount',coalesce((select sum(m.matched_amount) from bank_transaction_matches m join bank_transactions x on x.id=m.transaction_id where x.school_id=_school and m.status in ('confirmed','pending_approval') and m.kind<>'previous'),0),
    'claims',(select count(*) from bank_transfer_claims c where c.school_id=_school),'claims_amount',(select coalesce(sum(amount),0) from bank_transfer_claims c where c.school_id=_school and c.status not in ('rejected','cancelled')),
    'awaiting_txn',(select count(*) from bank_transfer_claims c where c.school_id=_school and c.status in ('submitted','under_review','awaiting_txn','needs_info')),
    'last_run',(select to_jsonb(x) - 'org_id' from bank_match_runs x where x.school_id=_school order by started_at desc limit 1));
end $$;

create or replace function public.bank_match_runs_list(_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  if not public._bank_match_ok(_school,'match_view') then raise exception 'not allowed' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) - 'org_id' order by r.started_at desc) from (select * from bank_match_runs where school_id=_school order by started_at desc limit 50) r),'[]'); end $$;

create or replace function public.bank_financial_queue(_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  if not public._bank_match_ok(_school,'match_view') then raise exception 'not allowed' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(public._bank_match_row(m) order by m.decided_at) from bank_transaction_matches m join bank_transactions t on t.id=m.transaction_id where t.school_id=_school and m.status='pending_approval'),'[]'); end $$;

revoke all on function public.bank_match_run(uuid,jsonb), public.bank_match_list(uuid,jsonb), public.bank_match_detail(uuid), public.bank_match_action(uuid,text,jsonb), public.bank_match_manual(uuid,uuid,jsonb), public.bank_txn_classify(uuid,text,text),
  public.bank_payer_verify(uuid,boolean,text), public.bank_payer_revoke(uuid,text), public.bank_payer_list(uuid), public.bank_match_settings_get(uuid), public.bank_match_settings_save(uuid,jsonb), public.bank_match_overview(uuid), public.bank_match_runs_list(uuid), public.bank_financial_queue(uuid) from public, anon;
grant execute on function public.bank_match_run(uuid,jsonb), public.bank_match_list(uuid,jsonb), public.bank_match_detail(uuid), public.bank_match_action(uuid,text,jsonb), public.bank_match_manual(uuid,uuid,jsonb), public.bank_txn_classify(uuid,text,text),
  public.bank_payer_verify(uuid,boolean,text), public.bank_payer_revoke(uuid,text), public.bank_payer_list(uuid), public.bank_match_settings_get(uuid), public.bank_match_settings_save(uuid,jsonb), public.bank_match_overview(uuid), public.bank_match_runs_list(uuid), public.bank_financial_queue(uuid) to authenticated, service_role;
revoke execute on function public._bank_match_phase06_guard(), public._bank_norm_name(text), public._bank_norm_ref(text), public._bank_txn_date(bank_transactions) from public, anon, authenticated;