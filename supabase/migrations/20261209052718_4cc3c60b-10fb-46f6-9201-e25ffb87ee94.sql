-- Rikaz Banking Gateway — Phase 02 foundation (structure only; no payments, no external calls). Rollback: docs/rollback/banking_phase02_down.sql
create or replace function public._bank_iban_ok(_iban text) returns boolean language plpgsql immutable set search_path=public as $$
declare s text := upper(regexp_replace(coalesce(_iban,''),'\s','','g')); r text := ''; c text; m int := 0; i int;
begin
  if s !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then return false; end if;
  if left(s,2)='SA' and length(s)<>24 then return false; end if;
  s := substr(s,5)||left(s,4);
  for i in 1..length(s) loop c := substr(s,i,1); r := r || case when c ~ '[0-9]' then c else (ascii(c)-55)::text end; end loop;
  for i in 1..length(r) loop m := (m*10 + substr(r,i,1)::int) % 97; end loop;
  return m = 1;
end $$;
create or replace function public._bank_mask(_v text) returns text language sql immutable as $$ select case when _v is null then null when length(_v)<=6 then '****' else left(_v,4)||repeat('*',greatest(length(_v)-8,0))||right(_v,4) end $$;

create or replace function public._bank_step_ok(_kind text, _from text, _to text) returns boolean language sql immutable as $$
 select _from is not distinct from _to or (_kind, _from, _to) in (
  ('txn','received','verifying'),('txn','received','confirmed'),('txn','received','reversed'),('txn','received','returned'),
  ('txn','verifying','confirmed'),('txn','verifying','received'),('txn','verifying','reversed'),('txn','verifying','returned'),
  ('txn','confirmed','reversed'),('txn','confirmed','returned'),
  ('txn_match','unmatched','possible'),('txn_match','unmatched','confirmed'),('txn_match','possible','unmatched'),('txn_match','possible','confirmed'),
  ('txn_match','possible','rejected'),('txn_match','confirmed','pending_approval'),('txn_match','confirmed','rejected'),('txn_match','pending_approval','approved'),
  ('txn_match','pending_approval','rejected'),('txn_match','rejected','unmatched'),('txn_match','rejected','possible'),('txn_match','approved','unmatched'),
  ('match','possible','confirmed'),('match','possible','rejected'),('match','confirmed','pending_approval'),('match','confirmed','rejected'),
  ('match','pending_approval','approved'),('match','pending_approval','rejected'),
  ('claim','submitted','under_review'),('claim','submitted','cancelled'),('claim','submitted','rejected'),('claim','under_review','awaiting_txn'),
  ('claim','under_review','matched'),('claim','under_review','rejected'),('claim','under_review','cancelled'),('claim','awaiting_txn','matched'),
  ('claim','awaiting_txn','rejected'),('claim','awaiting_txn','cancelled'),('claim','matched','approved'),('claim','matched','rejected'),('claim','matched','awaiting_txn'),
  ('group','draft','pending_approval'),('group','draft','cancelled'),('group','pending_approval','approved'),('group','pending_approval','draft'),
  ('group','pending_approval','cancelled'),('group','approved','partially_cancelled'),('group','approved','cancelled'),('group','approved','reversed'),
  ('group','partially_cancelled','cancelled'),('group','partially_cancelled','reversed'),
  ('recon','open','submitted'),('recon','submitted','open'),('recon','submitted','approved'))
$$;

create table public.banks (
  id uuid primary key default gen_random_uuid(), code text not null unique check (code ~ '^[A-Z0-9_]{2,16}$'),
  name_ar text not null, name_en text not null, logo_path text, is_active boolean not null default true,
  integration text not null default 'none' check (integration in ('none','file','api','mock')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
insert into public.banks (code,name_ar,name_en,integration) values ('SNB','البنك الأهلي السعودي','Saudi National Bank','none'),('RJHI','مصرف الراجحي','Al Rajhi Bank','none'),('MOCK','بنك المحاكاة للاختبار','Mock Test Bank','mock');

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(), bank_id uuid not null references public.banks(id),
  org_id uuid not null references public.organizations(id), school_id uuid not null references public.schools(id),
  beneficiary_name text not null check (length(beneficiary_name) between 2 and 200), account_name text check (length(account_name)<=200),
  account_number text check (account_number ~ '^[0-9A-Z]{4,34}$'), iban text not null check (public._bank_iban_ok(iban)),
  currency text not null default 'SAR' check (currency ~ '^[A-Z]{3}$'), is_active boolean not null default true,
  connection_status text not null default 'not_connected' check (connection_status in ('not_connected','pending','connected','error','disabled')),
  visible_to_guardian boolean not null default false, legacy_fin_pay_index int,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (bank_id, iban));
create unique index bank_accounts_iban_uq on public.bank_accounts (upper(replace(iban,' ','')));
create index bank_accounts_school_idx on public.bank_accounts (school_id); create index bank_accounts_org_idx on public.bank_accounts (org_id);

create table public.bank_connections (
  id uuid primary key default gen_random_uuid(), bank_id uuid not null references public.banks(id), org_id uuid not null references public.organizations(id),
  kind text not null check (kind in ('api','sftp','file','mock')), environment text not null default 'test' check (environment in ('test','production')),
  status text not null default 'disabled' check (status in ('disabled','configured','active','error')), enabled boolean not null default false,
  secret_ref text check (secret_ref ~ '^[A-Z0-9_]{3,64}$'), last_success_at timestamptz, last_attempt_at timestamptz, last_error_code text check (length(last_error_code)<=80),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (not enabled or status in ('active','error')));
create index bank_connections_org_idx on public.bank_connections (org_id); create index bank_connections_bank_idx on public.bank_connections (bank_id);
create table public.bank_connection_accounts (connection_id uuid not null references public.bank_connections(id) on delete cascade, account_id uuid not null references public.bank_accounts(id), primary key (connection_id, account_id));
create index bank_connection_accounts_acc_idx on public.bank_connection_accounts (account_id);

create table public.bank_import_batches (
  id uuid primary key default gen_random_uuid(), account_id uuid not null references public.bank_accounts(id), org_id uuid not null, school_id uuid not null,
  source text not null check (source in ('csv','xlsx','api','mock')), file_name text check (length(file_name)<=255), file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  imported_by uuid, imported_at timestamptz not null default now(), rows_total int not null default 0 check (rows_total>=0),
  rows_new int not null default 0 check (rows_new>=0), rows_duplicate int not null default 0 check (rows_duplicate>=0), rows_rejected int not null default 0 check (rows_rejected>=0),
  status text not null default 'pending' check (status in ('pending','processing','completed','failed')), error_summary jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  unique (account_id, file_sha256), check (rows_new+rows_duplicate+rows_rejected<=rows_total));
create index bank_import_batches_school_idx on public.bank_import_batches (school_id);

create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(), account_id uuid not null references public.bank_accounts(id), org_id uuid not null, school_id uuid not null,
  bank_txn_id text check (length(bank_txn_id) between 1 and 120), bank_ref text check (length(bank_ref) between 1 and 120), extra_refs jsonb not null default '[]',
  direction text not null check (direction in ('in','out','reversal','return')), amount numeric(14,2) not null check (amount>0), currency text not null default 'SAR' check (currency ~ '^[A-Z]{3}$'),
  occurred_at timestamptz, booking_date date, value_date date, payer_name text check (length(payer_name)<=200), payer_account_masked text, payer_account_hash text,
  description text check (length(description)<=1000), source text not null check (source in ('api','statement','mock')), import_id uuid references public.bank_import_batches(id),
  status text not null default 'received' check (status in ('received','verifying','confirmed','reversed','returned')),
  match_status text not null default 'unmatched' check (match_status in ('unmatched','possible','confirmed','pending_approval','approved','rejected')),
  needs_review boolean not null default false, received_at timestamptz not null default now(), reversal_of uuid references public.bank_transactions(id), raw jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((direction in ('reversal','return')) = (reversal_of is not null)));
create unique index bank_txn_bankid_uq on public.bank_transactions (account_id, bank_txn_id) where bank_txn_id is not null;
create unique index bank_txn_ref_uq on public.bank_transactions (account_id, direction, bank_ref) where bank_ref is not null;
create index bank_txn_school_idx on public.bank_transactions (school_id, value_date); create index bank_txn_org_idx on public.bank_transactions (org_id);
create index bank_txn_import_idx on public.bank_transactions (import_id); create index bank_txn_rev_idx on public.bank_transactions (reversal_of);
create table public.bank_transaction_sources (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.bank_transactions(id), account_id uuid not null references public.bank_accounts(id),
  source text not null check (source in ('api','statement','mock')), source_key text not null check (length(source_key) between 1 and 200), import_id uuid references public.bank_import_batches(id),
  received_at timestamptz not null default now(), unique (account_id, source, source_key));
create index bank_txn_sources_txn_idx on public.bank_transaction_sources (transaction_id); create index bank_txn_sources_import_idx on public.bank_transaction_sources (import_id);

create table public.bank_transfer_claims (
  id uuid primary key default gen_random_uuid(), guardian_id uuid not null references public.guardians(id), org_id uuid not null, school_id uuid not null references public.schools(id),
  account_id uuid not null references public.bank_accounts(id), amount numeric(14,2) not null check (amount>0), transfer_date date not null, claimed_ref text check (length(claimed_ref) between 1 and 120),
  payer_name text check (length(payer_name)<=200), payer_account_masked text, file_id uuid references public.files(id), request_key uuid not null,
  status text not null default 'submitted' check (status in ('submitted','under_review','awaiting_txn','matched','approved','rejected','cancelled')),
  transaction_id uuid references public.bank_transactions(id), guardian_note text check (length(guardian_note)<=1000), accountant_note text check (length(accountant_note)<=1000),
  reviewed_by uuid, reviewed_at timestamptz, approved_by uuid, approved_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (guardian_id, request_key), check (status <> 'approved' or (transaction_id is not null and approved_by is not null)));
create unique index bank_claims_ref_uq on public.bank_transfer_claims (account_id, claimed_ref) where claimed_ref is not null and status not in ('rejected','cancelled');
create index bank_claims_guardian_idx on public.bank_transfer_claims (guardian_id); create index bank_claims_school_idx on public.bank_transfer_claims (school_id, status);
create index bank_claims_txn_idx on public.bank_transfer_claims (transaction_id); create index bank_claims_file_idx on public.bank_transfer_claims (file_id);
create table public.bank_transfer_claim_students (claim_id uuid not null references public.bank_transfer_claims(id) on delete cascade, student_id uuid not null references public.students(id), amount numeric(14,2) not null check (amount>0), primary key (claim_id, student_id));
create index bank_claim_students_student_idx on public.bank_transfer_claim_students (student_id);

create table public.bank_transaction_matches (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.bank_transactions(id), claim_id uuid references public.bank_transfer_claims(id),
  guardian_id uuid references public.guardians(id), collection_id uuid references public.sf_collections(id), kind text not null check (kind in ('auto','manual')),
  confidence numeric(5,2) check (confidence between 0 and 100), evidence jsonb not null default '[]',
  status text not null default 'possible' check (status in ('possible','confirmed','pending_approval','approved','rejected')),
  reviewed_by uuid, decided_at timestamptz, reject_reason text check (length(reject_reason)<=500), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (status <> 'rejected' or reject_reason is not null), check (status <> 'approved' or (reviewed_by is not null and decided_at is not null)));
create unique index bank_match_one_approved on public.bank_transaction_matches (transaction_id) where status='approved';
create index bank_match_txn_idx on public.bank_transaction_matches (transaction_id); create index bank_match_claim_idx on public.bank_transaction_matches (claim_id);
create index bank_match_guardian_idx on public.bank_transaction_matches (guardian_id); create index bank_match_collection_idx on public.bank_transaction_matches (collection_id);

create table public.bank_receipt_groups (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.bank_transactions(id), org_id uuid not null, school_id uuid not null,
  guardian_id uuid references public.guardians(id), total_amount numeric(14,2) not null check (total_amount>0), allocated_amount numeric(14,2) not null default 0 check (allocated_amount>=0),
  unallocated_amount numeric(14,2) generated always as (total_amount-allocated_amount) stored, currency text not null default 'SAR', internal_ref text not null unique default ('BRG-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','partially_cancelled','cancelled','reversed')),
  approved_by uuid, approved_at timestamptz, cancel_refs jsonb not null default '[]', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (allocated_amount<=total_amount), check (status <> 'approved' or (approved_by is not null and approved_at is not null)));
create unique index bank_group_one_live on public.bank_receipt_groups (transaction_id) where status not in ('cancelled','reversed');
create index bank_group_school_idx on public.bank_receipt_groups (school_id); create index bank_group_guardian_idx on public.bank_receipt_groups (guardian_id);
create table public.bank_receipt_allocations (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.bank_receipt_groups(id), student_id uuid not null references public.students(id),
  year_id uuid references public.academic_years(id), obligation_id uuid references public.sf_obligations(id), kind text not null check (kind in ('current','previous','credit')),
  amount numeric(14,2) not null check (amount>0), collection_id uuid unique references public.sf_collections(id), receipt_id uuid references public.sf_receipts(id),
  status text not null default 'planned' check (status in ('planned','posted','cancelled')), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (kind <> 'previous' or obligation_id is not null), check (status <> 'posted' or collection_id is not null));
create unique index bank_alloc_obl_uq on public.bank_receipt_allocations (group_id, obligation_id, kind) where obligation_id is not null and status <> 'cancelled';
create index bank_alloc_group_idx on public.bank_receipt_allocations (group_id); create index bank_alloc_student_idx on public.bank_receipt_allocations (student_id);
create index bank_alloc_year_idx on public.bank_receipt_allocations (year_id); create index bank_alloc_obl_idx on public.bank_receipt_allocations (obligation_id); create index bank_alloc_receipt_idx on public.bank_receipt_allocations (receipt_id);
create table public.bank_collection_links (collection_id uuid primary key references public.sf_collections(id), transaction_id uuid not null references public.bank_transactions(id), via text not null check (via in ('allocation','manual_match')), created_at timestamptz not null default now());
create index bank_collection_links_txn_idx on public.bank_collection_links (transaction_id);

create table public.verified_payer_accounts (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.organizations(id), guardian_id uuid not null references public.guardians(id),
  payer_account_hash text not null check (payer_account_hash ~ '^[0-9a-f]{64}$'), payer_account_masked text not null, payer_name text,
  verified_by uuid not null, verified_at timestamptz not null default now(), revoked_by uuid, revoked_at timestamptz, revoke_reason text,
  check ((revoked_at is null) = (revoked_by is null)));
create unique index verified_payer_live_uq on public.verified_payer_accounts (org_id, payer_account_hash) where revoked_at is null;
create index verified_payer_guardian_idx on public.verified_payer_accounts (guardian_id);

create table public.bank_reconciliations (
  id uuid primary key default gen_random_uuid(), account_id uuid not null references public.bank_accounts(id), org_id uuid not null, school_id uuid not null, day date not null,
  total_in numeric(14,2) not null default 0, matched_total numeric(14,2) not null default 0, posted_total numeric(14,2) not null default 0, unmatched_total numeric(14,2) not null default 0,
  unlinked_manual_total numeric(14,2) not null default 0, reversed_total numeric(14,2) not null default 0, difference numeric(14,2) not null default 0,
  status text not null default 'open' check (status in ('open','submitted','approved')), approved_by uuid, approved_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (account_id, day),
  check (status <> 'approved' or approved_by is not null));
create index bank_recon_school_idx on public.bank_reconciliations (school_id, day);
create table public.bank_reconciliation_items (
  id uuid primary key default gen_random_uuid(), reconciliation_id uuid not null references public.bank_reconciliations(id) on delete cascade,
  transaction_id uuid references public.bank_transactions(id), collection_id uuid references public.sf_collections(id),
  kind text not null check (kind in ('matched','posted','unmatched','reversed','manual_unlinked','difference')), amount numeric(14,2) not null,
  check (transaction_id is not null or collection_id is not null));
create index bank_recon_items_rec_idx on public.bank_reconciliation_items (reconciliation_id); create index bank_recon_items_txn_idx on public.bank_reconciliation_items (transaction_id);
create index bank_recon_items_col_idx on public.bank_reconciliation_items (collection_id);

create table public.bank_events (
  id bigint generated always as identity primary key, org_id uuid, school_id uuid, entity text not null, entity_id uuid, action text not null,
  before_data jsonb, after_data jsonb, actor uuid default auth.uid(), attempt int, error_code text, created_at timestamptz not null default now());
create index bank_events_entity_idx on public.bank_events (entity, entity_id); create index bank_events_org_idx on public.bank_events (org_id, created_at);

-- Grants: RPC-only. Browser roles get no table privileges; service_role keeps full access.
revoke all on public.banks, public.bank_accounts, public.bank_connections, public.bank_connection_accounts, public.bank_import_batches, public.bank_transactions, public.bank_transaction_sources, public.bank_transfer_claims, public.bank_transfer_claim_students, public.bank_transaction_matches, public.bank_receipt_groups, public.bank_receipt_allocations, public.bank_collection_links, public.verified_payer_accounts, public.bank_reconciliations, public.bank_reconciliation_items, public.bank_events from anon, authenticated;
grant all on public.banks, public.bank_accounts, public.bank_connections, public.bank_connection_accounts, public.bank_import_batches, public.bank_transactions, public.bank_transaction_sources, public.bank_transfer_claims, public.bank_transfer_claim_students, public.bank_transaction_matches, public.bank_receipt_groups, public.bank_receipt_allocations, public.bank_collection_links, public.verified_payer_accounts, public.bank_reconciliations, public.bank_reconciliation_items, public.bank_events to service_role;
grant usage on sequence public.bank_events_id_seq to service_role;
do $$ declare t text; begin foreach t in array array['banks','bank_accounts','bank_connections','bank_connection_accounts','bank_import_batches','bank_transactions','bank_transaction_sources','bank_transfer_claims','bank_transfer_claim_students','bank_transaction_matches','bank_receipt_groups','bank_receipt_allocations','bank_collection_links','verified_payer_accounts','bank_reconciliations','bank_reconciliation_items','bank_events'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('create policy "rpc only" on public.%I for all to authenticated using (false) with check (false)', t);
end loop; end $$;

create or replace function public._bank_scope_trg() returns trigger language plpgsql set search_path=public as $$
declare a record; begin
  if tg_table_name='bank_accounts' then
    if public.school_org(new.school_id) is distinct from new.org_id then raise exception 'bank: school % is not in org', new.school_id; end if;
    new.iban := upper(regexp_replace(new.iban,'\s','','g'));
  else
    select org_id, school_id into a from bank_accounts where id=new.account_id;
    if a is null then raise exception 'bank: account not found'; end if;
    new.org_id := a.org_id; new.school_id := a.school_id;
  end if;
  if tg_op='UPDATE' then new.updated_at := now(); end if; return new; end $$;
create trigger bank_accounts_scope before insert or update on public.bank_accounts for each row execute function public._bank_scope_trg();
create trigger bank_import_scope before insert or update on public.bank_import_batches for each row execute function public._bank_scope_trg();
create trigger bank_txn_scope before insert or update on public.bank_transactions for each row execute function public._bank_scope_trg();
create trigger bank_recon_scope before insert or update on public.bank_reconciliations for each row execute function public._bank_scope_trg();
create or replace function public._bank_claim_scope_trg() returns trigger language plpgsql set search_path=public as $$
declare a record; begin
  select org_id, school_id into a from bank_accounts where id=new.account_id;
  if a.school_id is distinct from new.school_id then raise exception 'bank: claim account belongs to another school'; end if;
  new.org_id := a.org_id;
  if not exists (select 1 from guardians g where g.id=new.guardian_id and public.school_org(g.school_id)=a.org_id) then raise exception 'bank: guardian outside org'; end if;
  if tg_op='UPDATE' then new.updated_at := now(); end if; return new; end $$;
create trigger bank_claim_scope before insert or update on public.bank_transfer_claims for each row execute function public._bank_claim_scope_trg();
create or replace function public._bank_claim_student_trg() returns trigger language plpgsql set search_path=public as $$
declare c record; tot numeric; begin
  select * into c from bank_transfer_claims where id=new.claim_id for update;
  if not exists (select 1 from student_guardians sg where sg.student_id=new.student_id and sg.guardian_id=c.guardian_id) then raise exception 'bank: student not linked to claim guardian'; end if;
  select coalesce(sum(amount),0) into tot from bank_transfer_claim_students where claim_id=new.claim_id and student_id<>new.student_id;
  if tot+new.amount > c.amount then raise exception 'bank: claim split exceeds transfer amount'; end if; return new; end $$;
create trigger bank_claim_student_chk before insert or update on public.bank_transfer_claim_students for each row execute function public._bank_claim_student_trg();

create or replace function public._bank_txn_guard_trg() returns trigger language plpgsql set search_path=public as $$ begin
  if row(new.account_id,new.bank_txn_id,new.bank_ref,new.direction,new.amount,new.currency,new.occurred_at,new.booking_date,new.value_date,new.source,new.raw,new.reversal_of,new.payer_account_hash)
     is distinct from row(old.account_id,old.bank_txn_id,old.bank_ref,old.direction,old.amount,old.currency,old.occurred_at,old.booking_date,old.value_date,old.source,old.raw,old.reversal_of,old.payer_account_hash)
  then raise exception 'bank: original transaction data is immutable'; end if;
  if not public._bank_step_ok('txn',old.status,new.status) then raise exception 'bank: transaction status % -> % not allowed', old.status, new.status; end if;
  if not public._bank_step_ok('txn_match',old.match_status,new.match_status) then raise exception 'bank: match status % -> % not allowed', old.match_status, new.match_status; end if;
  if new.match_status='approved' and old.match_status<>'approved' and not exists (select 1 from bank_transaction_matches m where m.transaction_id=new.id and m.status='approved') then raise exception 'bank: approved match required'; end if;
  return new; end $$;
create trigger bank_txn_guard before update on public.bank_transactions for each row execute function public._bank_txn_guard_trg();
create or replace function public._bank_status_trg() returns trigger language plpgsql set search_path=public as $$
declare k text := tg_argv[0]; t record; begin
  if tg_op='UPDATE' then
    if not public._bank_step_ok(k, old.status, new.status) then raise exception 'bank: % status % -> % not allowed', k, old.status, new.status; end if;
    new.updated_at := now();
  end if;
  if tg_op='INSERT' and k='group' then
    select amount, org_id, school_id, direction into t from bank_transactions where id=new.transaction_id;
    if t.direction <> 'in' then raise exception 'bank: receipt group needs an incoming transaction'; end if;
    new.total_amount := t.amount; new.org_id := t.org_id; new.school_id := t.school_id; new.allocated_amount := 0;
    if new.status not in ('draft','pending_approval') then raise exception 'bank: a receipt group starts as draft'; end if;
  end if;
  if k='match' and new.status='approved' then
    select status into t from bank_transactions where id=new.transaction_id;
    if t.status <> 'confirmed' then raise exception 'bank: transaction must be bank-confirmed before approval'; end if;
  end if;
  if k='group' and tg_op='UPDATE' and new.status='approved' and old.status<>'approved' then
    select status into t from bank_transactions where id=new.transaction_id;
    if t.status <> 'confirmed' then raise exception 'bank: transaction must be bank-confirmed before approval'; end if;
    if not exists (select 1 from bank_transaction_matches m where m.transaction_id=new.transaction_id and m.status='approved') then raise exception 'bank: approved match required'; end if;
    if exists (select 1 from bank_receipt_allocations a where a.group_id=new.id and a.status='planned') or not exists (select 1 from bank_receipt_allocations a where a.group_id=new.id and a.status='posted') then raise exception 'bank: every allocation must be posted to a collection'; end if;
  end if;
  if k='claim' and tg_op='UPDATE' and new.status='approved' and old.status<>'approved' then
    if not exists (select 1 from bank_transaction_matches m where m.transaction_id=new.transaction_id and m.status='approved') then raise exception 'bank: approved match required'; end if;
  end if;
  return new; end $$;
create trigger bank_match_status before insert or update on public.bank_transaction_matches for each row execute function public._bank_status_trg('match');
create trigger bank_claim_status before update on public.bank_transfer_claims for each row execute function public._bank_status_trg('claim');
create trigger bank_group_status before insert or update on public.bank_receipt_groups for each row execute function public._bank_status_trg('group');
create trigger bank_recon_status before update on public.bank_reconciliations for each row execute function public._bank_status_trg('recon');

create or replace function public._bank_alloc_trg() returns trigger language plpgsql set search_path=public as $$
declare g record; tot numeric; c record; begin
  select * into g from bank_receipt_groups where id=new.group_id for update;
  if g.status not in ('draft','pending_approval') and tg_op='INSERT' then raise exception 'bank: group is closed for new allocations'; end if;
  if public.school_org((select school_id from students where id=new.student_id)) is distinct from g.org_id then raise exception 'bank: student outside group org'; end if;
  if g.guardian_id is not null and not exists (select 1 from student_guardians sg where sg.student_id=new.student_id and sg.guardian_id=g.guardian_id) then raise exception 'bank: student not linked to guardian'; end if;
  if new.obligation_id is not null and not exists (select 1 from sf_obligations o where o.id=new.obligation_id and o.student_id=new.student_id) then raise exception 'bank: obligation belongs to another student'; end if;
  if new.collection_id is not null then
    select * into c from sf_collections where id=new.collection_id;
    if c.student_id <> new.student_id then raise exception 'bank: collection belongs to another student'; end if;
    if c.status = 'reversed' then raise exception 'bank: reversed collection cannot be linked'; end if;
  end if;
  select coalesce(sum(amount),0) into tot from bank_receipt_allocations where group_id=new.group_id and status<>'cancelled' and id<>new.id;
  if new.status<>'cancelled' then tot := tot+new.amount; end if;
  if tot > g.total_amount then raise exception 'bank: allocations exceed transfer amount'; end if;
  update bank_receipt_groups set allocated_amount=tot where id=g.id;
  if tg_op='UPDATE' then new.updated_at := now(); end if;
  return new; end $$;
create trigger bank_alloc_chk before insert or update on public.bank_receipt_allocations for each row execute function public._bank_alloc_trg();
create or replace function public._bank_link_trg() returns trigger language plpgsql set search_path=public as $$
declare tx uuid; begin
  if tg_table_name='bank_receipt_allocations' then
    if new.collection_id is null or (tg_op='UPDATE' and old.collection_id is not distinct from new.collection_id) then return new; end if;
    select transaction_id into tx from bank_receipt_groups where id=new.group_id;
    insert into bank_collection_links(collection_id,transaction_id,via) values (new.collection_id,tx,'allocation');
  else
    if new.collection_id is null or new.status<>'approved' or (tg_op='UPDATE' and old.status='approved') then return new; end if;
    if (select status from sf_collections where id=new.collection_id)='reversed' then raise exception 'bank: reversed collection cannot be linked'; end if;
    insert into bank_collection_links(collection_id,transaction_id,via) values (new.collection_id,new.transaction_id,'manual_match');
  end if;
  return new; end $$;
create trigger bank_alloc_link after insert or update on public.bank_receipt_allocations for each row execute function public._bank_link_trg();
create trigger bank_match_link after insert or update on public.bank_transaction_matches for each row execute function public._bank_link_trg();

create or replace function public._bank_audit_trg() returns trigger language plpgsql security definer set search_path=public as $$
declare o jsonb := case when tg_op<>'INSERT' then to_jsonb(old) end; n jsonb := case when tg_op<>'DELETE' then to_jsonb(new) end; r jsonb := coalesce(n,o); begin
  if tg_op='UPDATE' and (o->>'status') is not distinct from (n->>'status') and (o->>'match_status') is not distinct from (n->>'match_status') then return new; end if;
  insert into bank_events(org_id,school_id,entity,entity_id,action,before_data,after_data)
  values ((r->>'org_id')::uuid, nullif(r->>'school_id','')::uuid, tg_table_name, (r->>'id')::uuid, lower(tg_op),
    case when o is null then null else jsonb_strip_nulls(jsonb_build_object('status',o->>'status','match_status',o->>'match_status')) end,
    jsonb_strip_nulls(jsonb_build_object('status',n->>'status','match_status',n->>'match_status','amount',n->'amount')));
  return coalesce(new,old); end $$;
do $$ declare t text; begin foreach t in array array['bank_transactions','bank_transfer_claims','bank_transaction_matches','bank_receipt_groups','bank_reconciliations','bank_accounts','bank_connections'] loop
  execute format('create trigger %I after insert or update on public.%I for each row execute function public._bank_audit_trg()', t||'_audit', t); end loop; end $$;

create or replace function public._bank_nodelete_trg() returns trigger language plpgsql set search_path=public as $$ begin
  if current_setting('rikaz.bank_purge', true) = 'on' and current_user in ('postgres','supabase_admin') then return old; end if;
  raise exception 'bank: % rows are append-only', tg_table_name; end $$;
create or replace function public._bank_events_ro_trg() returns trigger language plpgsql set search_path=public as $$ begin
  if tg_op='DELETE' and current_setting('rikaz.bank_purge', true) = 'on' and current_user in ('postgres','supabase_admin') then return old; end if;
  raise exception 'bank: audit log is append-only'; end $$;
do $$ declare t text; begin foreach t in array array['bank_transactions','bank_transaction_sources','bank_transaction_matches','bank_receipt_groups','bank_receipt_allocations','bank_collection_links','bank_transfer_claims','bank_import_batches'] loop
  execute format('create trigger %I before delete on public.%I for each row execute function public._bank_nodelete_trg()', t||'_nodel', t); end loop; end $$;
create trigger bank_events_ro before update or delete on public.bank_events for each row execute function public._bank_events_ro_trg();

create or replace function public._bank_txn_ingest(_account uuid, _p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_src text := _p->>'source'; v_key text := coalesce(_p->>'source_key', _p->>'bank_txn_id', _p->>'bank_ref'); v_dir text := coalesce(_p->>'direction','in'); dup boolean := false; begin
  if v_key is not null then select transaction_id into v_id from bank_transaction_sources where account_id=_account and source=v_src and source_key=v_key; end if;
  if v_id is not null then return jsonb_build_object('id',v_id,'duplicate',true,'via','source'); end if;
  perform 1 from bank_accounts where id=_account for update;
  if _p->>'bank_txn_id' is not null then select id into v_id from bank_transactions where account_id=_account and bank_txn_id=_p->>'bank_txn_id'; end if;
  if v_id is null and _p->>'bank_ref' is not null then select id into v_id from bank_transactions where account_id=_account and direction=v_dir and bank_ref=_p->>'bank_ref'; end if;
  if v_id is not null then
    dup := true;
    if (select amount from bank_transactions where id=v_id) <> (_p->>'amount')::numeric then
      insert into bank_events(entity,entity_id,action,after_data) values ('bank_transactions',v_id,'conflict',jsonb_build_object('source',v_src,'amount',_p->'amount'));
      update bank_transactions set needs_review=true where id=v_id;
    end if;
  else
    insert into bank_transactions(account_id,bank_txn_id,bank_ref,extra_refs,direction,amount,currency,occurred_at,booking_date,value_date,payer_name,payer_account_masked,payer_account_hash,description,source,import_id,reversal_of,raw,needs_review,status)
    values (_account,_p->>'bank_txn_id',_p->>'bank_ref',coalesce(_p->'extra_refs','[]'),v_dir,(_p->>'amount')::numeric,coalesce(_p->>'currency','SAR'),(_p->>'occurred_at')::timestamptz,(_p->>'booking_date')::date,(_p->>'value_date')::date,
      _p->>'payer_name',_p->>'payer_account_masked',_p->>'payer_account_hash',_p->>'description',v_src,(_p->>'import_id')::uuid,(_p->>'reversal_of')::uuid,coalesce(_p->'raw','{}'),
      (_p->>'bank_txn_id' is null and _p->>'bank_ref' is null), case when _p->>'bank_txn_id' is null and _p->>'bank_ref' is null then 'verifying' else 'received' end)
    returning id into v_id;
  end if;
  if v_key is not null then insert into bank_transaction_sources(transaction_id,account_id,source,source_key,import_id) values (v_id,_account,v_src,v_key,(_p->>'import_id')::uuid) on conflict do nothing; end if;
  return jsonb_build_object('id',v_id,'duplicate',dup);
end $$;
revoke all on function public._bank_txn_ingest(uuid,jsonb) from public, anon, authenticated; grant execute on function public._bank_txn_ingest(uuid,jsonb) to service_role;

create or replace function public.bank_accounts_list(_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  if not (public.is_org_owner(public.school_org(_school)) or public._sf_ok(_school,'view')) then raise exception 'not allowed' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'bank',b.code,'bank_name',b.name_ar,'beneficiary',a.beneficiary_name,'account_name',a.account_name,
    'iban',public._bank_mask(a.iban),'currency',a.currency,'active',a.is_active,'connection',a.connection_status,'visible_to_guardian',a.visible_to_guardian) order by b.code, a.created_at)
    from bank_accounts a join banks b on b.id=a.bank_id where a.school_id=_school),'[]'); end $$;
create or replace function public.bank_account_save(_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_school uuid := (_p->>'school_id')::uuid; v_org uuid := public.school_org(v_school); v_id uuid := (_p->>'id')::uuid; begin
  if v_org is null or not public.is_org_owner(v_org) then raise exception 'not allowed' using errcode='42501'; end if;
  if v_id is null then
    if not public._bank_iban_ok(_p->>'iban') then raise exception 'invalid IBAN' using errcode='22023'; end if;
    insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,account_name,account_number,iban,currency,is_active,visible_to_guardian,created_by)
    values ((select id from banks where code=_p->>'bank' and is_active),v_org,v_school,_p->>'beneficiary',_p->>'account_name',_p->>'account_number',_p->>'iban',coalesce(_p->>'currency','SAR'),coalesce((_p->>'active')::boolean,true),coalesce((_p->>'visible_to_guardian')::boolean,false),auth.uid())
    returning id into v_id;
  else
    update bank_accounts set beneficiary_name=coalesce(_p->>'beneficiary',beneficiary_name), account_name=coalesce(_p->>'account_name',account_name), is_active=coalesce((_p->>'active')::boolean,is_active), visible_to_guardian=coalesce((_p->>'visible_to_guardian')::boolean,visible_to_guardian)
    where id=v_id and org_id=v_org and school_id=v_school; if not found then raise exception 'not found'; end if;
  end if; return v_id; end $$;
revoke all on function public.bank_accounts_list(uuid), public.bank_account_save(jsonb) from public, anon; grant execute on function public.bank_accounts_list(uuid), public.bank_account_save(jsonb) to authenticated, service_role;
revoke all on function public._bank_iban_ok(text), public._bank_mask(text), public._bank_step_ok(text,text,text) from public, anon; grant execute on function public._bank_iban_ok(text), public._bank_mask(text), public._bank_step_ok(text,text,text) to authenticated, service_role;
revoke all on function public._bank_scope_trg(), public._bank_claim_scope_trg(), public._bank_claim_student_trg(), public._bank_txn_guard_trg(), public._bank_status_trg(), public._bank_alloc_trg(), public._bank_link_trg(), public._bank_audit_trg(), public._bank_nodelete_trg(), public._bank_events_ro_trg() from public, anon, authenticated;