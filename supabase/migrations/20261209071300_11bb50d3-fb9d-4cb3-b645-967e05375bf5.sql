-- Rikaz banking phase 05 schema, TEST ONLY. No payments, receipts, matching or external calls.
alter table public.banks add column reference_unique boolean not null default false;
insert into public.banks(code,name_ar,name_en,integration,reference_unique) values('MOCK','بنك المحاكاة للاختبار','Mock Test Bank','mock',true) on conflict do nothing;
alter table public.bank_accounts add column is_synthetic boolean not null default false;
alter table public.bank_transfer_claims add column claim_no text,
  add column transfer_time time,
  add column sender_bank text check(length(sender_bank)<=120),
  add column key_version int not null default 1,
  add column revision int not null default 1 check(revision>0),
  add column data_version int not null default 1 check(data_version>0),
  add column completion_request_key uuid,
  add column remainder_kind text not null default 'unassigned' check(remainder_kind in ('unassigned','credit_proposed')),
  add column remainder_student_id uuid references public.students(id),
  add column duplicate_suspected boolean not null default false,
  add column related_claim_id uuid references public.bank_transfer_claims(id);
create sequence public.bank_claim_no_seq;
grant usage on public.bank_claim_no_seq to service_role;
create unique index bank_claims_no_uq on public.bank_transfer_claims(claim_no) where claim_no is not null;
drop index if exists public.bank_claims_ref_uq;
create index bank_claims_ref_review_idx on public.bank_transfer_claims(account_id,claimed_ref) where claimed_ref is not null;
alter table public.bank_transfer_claims drop constraint if exists bank_transfer_claims_status_check;
alter table public.bank_transfer_claims add constraint bank_transfer_claims_status_check check(status in ('submitted','under_review','awaiting_txn','needs_info','matched','pending_financial','approved','rejected','cancelled'));
drop index if exists public.bank_txn_ref_uq;
create index bank_txn_ref_review_idx on public.bank_transactions(account_id,direction,bank_ref) where bank_ref is not null;

create table public.bank_claim_drafts(
  id uuid primary key default gen_random_uuid(), guardian_id uuid not null references public.guardians(id), claim_id uuid references public.bank_transfer_claims(id),
  request_key uuid not null, payload jsonb not null, files jsonb not null default '[]', expires_at timestamptz not null, created_at timestamptz not null default now(),
  unique(guardian_id,request_key)
);
revoke all on public.bank_claim_drafts from anon,authenticated; grant all on public.bank_claim_drafts to service_role;
alter table public.bank_claim_drafts enable row level security; create policy "rpc only" on public.bank_claim_drafts for all to authenticated using(false) with check(false);
create index bank_claim_drafts_expiry on public.bank_claim_drafts(expires_at);

create table public.bank_transfer_claim_allocations(
  id uuid primary key default gen_random_uuid(), claim_id uuid not null references public.bank_transfer_claims(id), org_id uuid not null, school_id uuid not null,
  student_id uuid not null references public.students(id), obligation_id uuid references public.sf_obligations(id), year_id uuid references public.academic_years(id), version int not null default 1 check(version>0),
  kind text not null check(kind in ('tuition','transport','previous','credit')), amount numeric(14,2) not null check(amount>0 and amount=trunc(amount,2)), created_at timestamptz not null default now()
);
revoke all on public.bank_transfer_claim_allocations from anon,authenticated; grant all on public.bank_transfer_claim_allocations to service_role;
alter table public.bank_transfer_claim_allocations enable row level security; create policy "rpc only" on public.bank_transfer_claim_allocations for all to authenticated using(false) with check(false);
create index bank_claim_allocations_claim on public.bank_transfer_claim_allocations(claim_id,student_id);

create table public.bank_transfer_claim_attachments(
  id uuid primary key default gen_random_uuid(), claim_id uuid not null references public.bank_transfer_claims(id), org_id uuid not null, school_id uuid not null,
  version int not null check(version>0), storage_path text not null unique, file_name text not null check(length(file_name) between 1 and 255), mime text not null check(mime in ('application/pdf','image/png','image/jpeg','image/webp')),
  size int not null check(size>0 and size<=5242880), sha256 text not null check(sha256~'^[0-9a-f]{64}$'), created_by uuid, created_at timestamptz not null default now()
);
revoke all on public.bank_transfer_claim_attachments from anon,authenticated; grant all on public.bank_transfer_claim_attachments to service_role;
alter table public.bank_transfer_claim_attachments enable row level security; create policy "rpc only" on public.bank_transfer_claim_attachments for all to authenticated using(false) with check(false);
create index bank_claim_attachments_claim on public.bank_transfer_claim_attachments(claim_id,version);
create index bank_claim_attachments_hash on public.bank_transfer_claim_attachments(org_id,sha256);

create table public.bank_transfer_claim_versions(
  id uuid primary key default gen_random_uuid(), claim_id uuid not null references public.bank_transfer_claims(id), revision int not null,
  snapshot jsonb not null, created_by uuid, created_at timestamptz not null default now(), unique(claim_id,revision)
);
revoke all on public.bank_transfer_claim_versions from anon,authenticated; grant all on public.bank_transfer_claim_versions to service_role;
alter table public.bank_transfer_claim_versions enable row level security; create policy "rpc only" on public.bank_transfer_claim_versions for all to authenticated using(false) with check(false);

create table public.bank_transfer_claim_events(
  id uuid primary key default gen_random_uuid(), claim_id uuid not null references public.bank_transfer_claims(id), action text not null,
  from_status text, to_status text, note text check(length(note)<=2000), visibility text not null check(visibility in ('system','guardian','internal')),
  actor uuid, revision int not null, created_at timestamptz not null default now()
);
revoke all on public.bank_transfer_claim_events from anon,authenticated; grant all on public.bank_transfer_claim_events to service_role;
alter table public.bank_transfer_claim_events enable row level security; create policy "rpc only" on public.bank_transfer_claim_events for all to authenticated using(false) with check(false);
create index bank_claim_events_claim on public.bank_transfer_claim_events(claim_id,created_at);

create table public.bank_claim_rate(
  user_id uuid not null, window_started timestamptz not null, attempts int not null default 0, primary key(user_id,window_started)
);
revoke all on public.bank_claim_rate from anon,authenticated; grant all on public.bank_claim_rate to service_role;
alter table public.bank_claim_rate enable row level security; create policy "rpc only" on public.bank_claim_rate for all to authenticated using(false) with check(false);

create or replace function public._bank_claim_append_only() returns trigger language plpgsql set search_path=public as $$ begin raise exception 'bank: claim history is append-only' using errcode='42501'; end $$;
create trigger bank_claim_allocations_ro before update or delete on public.bank_transfer_claim_allocations for each row execute function public._bank_claim_append_only();
create trigger bank_claim_attachments_ro before update or delete on public.bank_transfer_claim_attachments for each row execute function public._bank_claim_append_only();
create trigger bank_claim_versions_ro before update or delete on public.bank_transfer_claim_versions for each row execute function public._bank_claim_append_only();
create trigger bank_claim_events_ro before update or delete on public.bank_transfer_claim_events for each row execute function public._bank_claim_append_only();
create trigger bank_claim_students_ro before update or delete on public.bank_transfer_claim_students for each row execute function public._bank_claim_append_only();

create or replace function public._bank_family_guardian() returns uuid language sql stable security definer set search_path=public as $$ select id from guardians where user_id=auth.uid() limit 1 $$;
create or replace function public._bank_family_account_ok(_account uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from bank_accounts a join schools s on s.id=a.school_id and s.is_active join organizations o on o.id=a.org_id and o.is_active
    where a.id=_account and a.is_active and a.visible_to_guardian and not a.is_synthetic and exists(select 1 from student_guardians sg join guardians g on g.id=sg.guardian_id and g.user_id=auth.uid()
      join students st on st.id=sg.student_id where st.school_id=a.school_id and sg.verified and sg.can_follow and (st.status='active' or exists(select 1 from sf_obligations b where b.student_id=st.id and b.status<>'void'))))
$$;
create or replace function public._bank_family_child_ok(_account uuid,_student uuid) returns boolean language sql stable security definer set search_path=public as $$
  select public._bank_family_account_ok(_account) and exists(select 1 from bank_accounts a join students st on st.school_id=a.school_id and st.id=_student
    join student_guardians sg on sg.student_id=st.id and sg.verified and sg.can_follow join guardians g on g.id=sg.guardian_id and g.user_id=auth.uid()
    where a.id=_account and (st.status='active' or exists(select 1 from sf_obligations b where b.student_id=st.id and b.status<>'void')))
$$;
create or replace function public._bank_claim_ok(_school uuid,_action text) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from schools s join organizations o on o.id=s.org_id and o.is_active where s.id=_school and s.is_active)
    and (coalesce(public.is_org_owner(public.school_org(_school)),false) or (_action in ('claim_view','claim_review','claim_info','claim_reject','claim_files') and public.perm_allows(_school,'bank_reconciliation',_action)))
$$;
create or replace function public._bank_claim_guard(_school uuid,_action text) returns void language plpgsql stable security definer set search_path=public as $$ begin
  if _school is null or not public._bank_claim_ok(_school,_action) then raise exception 'not allowed' using errcode='42501'; end if;
end $$;

alter function public._bank_step_ok(text,text,text) rename to _bank_step_ok_pre05;
revoke all on function public._bank_step_ok_pre05(text,text,text) from public,anon,authenticated; grant execute on function public._bank_step_ok_pre05(text,text,text) to service_role;
create function public._bank_step_ok(_kind text,_from text,_to text) returns boolean language sql stable security definer set search_path=public as $$
  select case when _kind='claim' then _from is not distinct from _to or (_from,_to) in (
    ('submitted','under_review'),('submitted','cancelled'),('submitted','rejected'),
    ('under_review','awaiting_txn'),('under_review','needs_info'),('under_review','rejected'),('under_review','cancelled'),
    ('awaiting_txn','under_review'),('awaiting_txn','needs_info'),('awaiting_txn','rejected'),('awaiting_txn','cancelled'),
    ('needs_info','under_review'),('needs_info','rejected'),('needs_info','cancelled'))
    else public._bank_step_ok_pre05(_kind,_from,_to) end
$$;
revoke all on function public._bank_step_ok(text,text,text) from public,anon; grant execute on function public._bank_step_ok(text,text,text) to authenticated,service_role;

create or replace function public._bank_claim_phase05_guard() returns trigger language plpgsql set search_path=public as $$ begin
  if current_setting('rikaz.bank_claim_rpc',true)<>'on' then raise exception 'bank: claim changes require a guarded RPC' using errcode='42501'; end if;
  if new.status in ('matched','pending_financial','approved') or old.status in ('matched','pending_financial','approved') then raise exception 'bank: financial matching and approval are disabled in phase 05' using errcode='42501'; end if;
  if new.revision<>old.revision+1 then raise exception 'bank: claim revision conflict' using errcode='23514'; end if;
  if row(new.guardian_id,new.org_id,new.school_id,new.account_id,new.request_key,new.claim_no) is distinct from row(old.guardian_id,old.org_id,old.school_id,old.account_id,old.request_key,old.claim_no) then raise exception 'bank: claim identity is immutable' using errcode='42501'; end if;
  if row(new.amount,new.transfer_date,new.transfer_time,new.sender_bank,new.claimed_ref,new.payer_name,new.payer_account_masked,new.payer_account_enc,new.payer_account_hash,new.guardian_note,new.remainder_kind,new.remainder_student_id) is distinct from row(old.amount,old.transfer_date,old.transfer_time,old.sender_bank,old.claimed_ref,old.payer_name,old.payer_account_masked,old.payer_account_enc,old.payer_account_hash,old.guardian_note,old.remainder_kind,old.remainder_student_id)
    and not(old.status='needs_info' and new.status='under_review') then raise exception 'bank: original claim data can only change through completion' using errcode='42501'; end if;
  return new;
end $$;
create trigger bank_claim_phase05_guard before update on public.bank_transfer_claims for each row execute function public._bank_claim_phase05_guard();

create or replace function public._bank_recon_guard(_school uuid,_action text) returns void language plpgsql stable security definer set search_path=public as $$ begin
  if _school is null or not exists(select 1 from schools s join organizations o on o.id=s.org_id and o.is_active where s.id=_school and s.is_active) or not public._bank_recon_ok(_school,_action) then raise exception 'not allowed' using errcode='42501'; end if;
end $$;

create or replace function public._bank_claim_rate_guard(_user uuid) returns void language plpgsql security definer set search_path=public as $$ declare w timestamptz:=date_trunc('hour',now()); n int; begin
  insert into bank_claim_rate(user_id,window_started,attempts) values(_user,w,1) on conflict(user_id,window_started) do update set attempts=bank_claim_rate.attempts+1 returning attempts into n;
  if n>30 then raise exception 'bank: too many claim attempts; retry later' using errcode='54000'; end if;
end $$;

create or replace function public._bank_claim_validate(_p jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare a record; r jsonb; total numeric:=0; v numeric; sid uuid; oid uuid; yid uuid; kind text; n int; begin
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
  if total<(_p->>'amount')::numeric and _p->>'remainder_kind'='credit_proposed' then
    sid:=nullif(_p->>'remainder_student_id','')::uuid; if sid is null or not exists(select 1 from jsonb_array_elements(_p->'allocations') r where (r->>'student_id')::uuid=sid) then raise exception 'bank: residual credit student required' using errcode='22023'; end if;
  end if;
  return _p||jsonb_build_object('amount',to_char((_p->>'amount')::numeric,'FM999999999999.00'),'org_id',a.org_id,'school_id',a.school_id);
end $$;

create or replace function public._bank_claim_notify_staff(_claim uuid,_action text) returns void language plpgsql security definer set search_path=public as $$
declare c record; m record; begin
  select * into c from bank_transfer_claims where id=_claim;
  for m in select distinct ms.user_id from memberships ms where ms.org_id=c.org_id and ms.is_active and not ms.branch_suspended and (ms.school_id=c.school_id or ms.school_id is null) loop
    if public._perm_owner(m.user_id,c.org_id) or public._perm_allows_user(c.school_id,m.user_id,'bank_reconciliation','claim_review') then
      perform public._notify(m.user_id,c.school_id,'bank_claim','طلب إثبات حوالة',c.claim_no||' — '||_action,'/app/bank-reconciliation?tab=claims&b='||c.school_id,'bank-claim-'||c.id||'-'||_action||'-'||c.revision||'-'||m.user_id);
    end if;
  end loop;
end $$;

revoke all on function public._bank_family_guardian(),public._bank_family_account_ok(uuid),public._bank_family_child_ok(uuid,uuid),public._bank_claim_ok(uuid,text),public._bank_claim_guard(uuid,text),public._bank_claim_rate_guard(uuid),public._bank_claim_validate(jsonb),public._bank_claim_notify_staff(uuid,text) from public,anon,authenticated;
grant execute on function public._bank_family_guardian(),public._bank_family_account_ok(uuid),public._bank_family_child_ok(uuid,uuid),public._bank_claim_ok(uuid,text),public._bank_claim_guard(uuid,text),public._bank_claim_rate_guard(uuid),public._bank_claim_validate(jsonb),public._bank_claim_notify_staff(uuid,text) to service_role;
