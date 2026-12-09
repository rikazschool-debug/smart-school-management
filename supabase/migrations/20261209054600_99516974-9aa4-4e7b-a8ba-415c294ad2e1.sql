-- Banking phase 03: selective encryption, sealed audit, admin RPCs (test DB). No payments, no external calls.
do $$ begin
  if not exists (select 1 from vault.secrets where name='bank_enc_key_v1') then perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'bank_enc_key_v1','Rikaz banking field encryption key v1'); end if;
  if not exists (select 1 from vault.secrets where name='bank_hmac_key_v1') then perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'bank_hmac_key_v1','Rikaz banking lookup HMAC key v1'); end if;
end $$;
create or replace function public._bank_secret(_name text) returns text language sql stable security definer set search_path=public as $$ select decrypted_secret from vault.decrypted_secrets where name=_name $$;
create or replace function public._bank_norm(_v text) returns text language sql immutable set search_path=public as $$ select nullif(upper(regexp_replace(coalesce(_v,''),'[^0-9A-Za-z]','','g')),'') $$;
create or replace function public._bank_hmac(_v text) returns text language plpgsql stable security definer set search_path=public as $$
declare k text := public._bank_secret('bank_hmac_key_v1'); begin
  if public._bank_norm(_v) is null then return null; end if; if k is null then raise exception 'bank: lookup key unavailable'; end if;
  return encode(extensions.hmac(public._bank_norm(_v), k, 'sha256'),'hex'); end $$;
create or replace function public._bank_enc(_v text, _ver int default 1) returns bytea language plpgsql stable security definer set search_path=public as $$
declare k text := public._bank_secret('bank_enc_key_v'||_ver); begin
  if public._bank_norm(_v) is null then return null; end if; if k is null then raise exception 'bank: encryption key unavailable'; end if;
  return extensions.pgp_sym_encrypt(public._bank_norm(_v), k, 'cipher-algo=aes256'); end $$;
create or replace function public._bank_dec(_b bytea, _ver int default 1) returns text language sql stable security definer set search_path=public as $$ select case when _b is null then null else extensions.pgp_sym_decrypt(_b, public._bank_secret('bank_enc_key_v'||_ver)) end $$;
revoke all on function public._bank_secret(text), public._bank_hmac(text), public._bank_enc(text,int), public._bank_dec(bytea,int) from public, anon, authenticated;
grant execute on function public._bank_secret(text), public._bank_hmac(text), public._bank_enc(text,int), public._bank_dec(bytea,int) to service_role;
grant execute on function public._bank_norm(text) to authenticated, service_role;

alter table public.bank_accounts drop constraint if exists bank_accounts_account_number_check;
alter table public.bank_accounts add column account_number_enc bytea, add column account_number_masked text, add column account_number_hmac text, add column key_version int not null default 1, add column notes text check (length(notes)<=1000);
alter table public.bank_accounts add constraint bank_accounts_no_plain_number check (account_number is null);
create unique index bank_accounts_legacy_uq on public.bank_accounts (school_id, legacy_fin_pay_index) where legacy_fin_pay_index is not null;
create index bank_accounts_number_hmac_idx on public.bank_accounts (account_number_hmac);
alter table public.bank_transactions add column payer_account_enc bytea, add column key_version int not null default 1;
create index bank_txn_payer_hmac_idx on public.bank_transactions (payer_account_hash);
alter table public.bank_transfer_claims add column payer_account_enc bytea, add column payer_account_hash text;
alter table public.verified_payer_accounts add column payer_account_enc bytea;
alter table public.banks drop constraint banks_code_key;
alter table public.banks add column org_id uuid references public.organizations(id), add column supported_integrations text[] not null default '{}', add column notes text check (length(notes)<=500);
create unique index banks_code_scope_uq on public.banks (coalesce(org_id,'00000000-0000-0000-0000-000000000000'::uuid), code);
create index banks_org_idx on public.banks (org_id);
alter table public.banks add constraint banks_integrations_chk check (supported_integrations <@ array['api','file','webhook','sftp']::text[]);
delete from public.banks where code='MOCK' and not exists (select 1 from public.bank_accounts a where a.bank_id=banks.id);
alter table public.bank_connections drop constraint bank_connections_status_check;
alter table public.bank_connections add constraint bank_connections_status_check check (status in ('awaiting_bank','disabled','configured','active','error'));
alter table public.bank_connections alter column status set default 'awaiting_bank';
alter table public.bank_connections add column name text check (length(name) between 2 and 120), add column api_url text check (api_url ~ '^https://'), add column notify_url text check (notify_url ~ '^https://'),
  add column client_id_ref text check (client_id_ref ~ '^[A-Z0-9_]{3,64}$'), add column client_secret_ref text check (client_secret_ref ~ '^[A-Z0-9_]{3,64}$'), add column cert_ref text check (cert_ref ~ '^[A-Z0-9_]{3,64}$'),
  add column cert_expires_at date, add column mtls_status text not null default 'awaiting_bank' check (mtls_status in ('awaiting_bank','configured','not_required')),
  add column ip_allowlist_status text not null default 'awaiting_bank' check (ip_allowlist_status in ('awaiting_bank','requested','approved','not_required'));

create or replace function public._bank_account_secure_trg() returns trigger language plpgsql security definer set search_path=public as $$ begin
  if new.account_number is not null then
    if public._bank_norm(new.account_number) !~ '^[0-9A-Z]{4,34}$' then raise exception 'bank: invalid account number' using errcode='22023'; end if;
    new.account_number_hmac := public._bank_hmac(new.account_number); new.account_number_enc := public._bank_enc(new.account_number, new.key_version);
    new.account_number_masked := public._bank_mask(public._bank_norm(new.account_number)); new.account_number := null;
  end if;
  if tg_op='UPDATE' and (new.school_id is distinct from old.school_id or new.bank_id is distinct from old.bank_id or new.org_id is distinct from old.org_id) then
    raise exception 'bank: school/bank of an account cannot change' using errcode='42501'; end if;
  if tg_op='UPDATE' and new.iban is distinct from old.iban and (exists (select 1 from bank_transactions t where t.account_id=new.id) or exists (select 1 from bank_transfer_claims c where c.account_id=new.id)) then
    raise exception 'bank: IBAN of a used account cannot change' using errcode='42501'; end if;
  return new; end $$;
create trigger bank_accounts_secure before insert or update on public.bank_accounts for each row execute function public._bank_account_secure_trg();
create or replace function public._bank_connection_lock_trg() returns trigger language plpgsql set search_path=public as $$ begin
  if new.enabled then raise exception 'bank: connection activation is disabled in this phase' using errcode='42501'; end if;
  if new.environment='production' then raise exception 'bank: production connections cannot be configured from the test environment' using errcode='42501'; end if;
  if new.status in ('active','configured') then raise exception 'bank: connection cannot be marked active before bank onboarding' using errcode='42501'; end if;
  if tg_op='UPDATE' then new.updated_at := now(); end if; return new; end $$;
create trigger bank_connections_lock before insert or update on public.bank_connections for each row execute function public._bank_connection_lock_trg();

create or replace function public._bank_events_ro_trg() returns trigger language plpgsql set search_path=public as $$ begin raise exception 'bank: audit log is append-only' using errcode='42501'; end $$;
create or replace function public._bank_nodelete_trg() returns trigger language plpgsql set search_path=public as $$ begin raise exception 'bank: % rows are append-only', tg_table_name using errcode='42501'; end $$;
create or replace function public._bank_audit_clean(_j jsonb) returns jsonb language sql immutable set search_path=public as $$
 select case when _j is null then null else (_j - array['account_number','account_number_enc','account_number_hmac','payer_account_enc','payer_account_hash','payer_name','payer_account_masked','raw','bank_ref','bank_txn_id','extra_refs','description','claimed_ref','created_at','updated_at','key_version'])
   || case when _j ? 'iban' then jsonb_build_object('iban', public._bank_mask(_j->>'iban')) else '{}'::jsonb end end $$;
create or replace function public._bank_audit_trg() returns trigger language plpgsql security definer set search_path=public as $$
declare o jsonb := public._bank_audit_clean(case when tg_op<>'INSERT' then to_jsonb(old) end); n jsonb := public._bank_audit_clean(case when tg_op<>'DELETE' then to_jsonb(new) end); r jsonb := coalesce(n,o);
  b jsonb; a jsonb; k text; act text := nullif(current_setting('rikaz.bank_action',true),''); begin
  if tg_op='UPDATE' then
    b := '{}'; a := '{}';
    for k in select jsonb_object_keys(n) loop if (o->k) is distinct from (n->k) then b := b || jsonb_build_object(k,o->k); a := a || jsonb_build_object(k,n->k); end if; end loop;
    if a = '{}'::jsonb then return new; end if;
  else b := null; a := n; end if;
  insert into bank_events(org_id,school_id,entity,entity_id,action,before_data,after_data)
  values (nullif(r->>'org_id','')::uuid, nullif(r->>'school_id','')::uuid, tg_table_name, (r->>'id')::uuid, coalesce(act, lower(tg_op)), b, a);
  return coalesce(new,old); end $$;
create trigger banks_audit after insert or update on public.banks for each row execute function public._bank_audit_trg();
revoke all on function public._bank_account_secure_trg(), public._bank_connection_lock_trg(), public._bank_audit_clean(jsonb) from public, anon, authenticated;

create or replace function public._bank_txn_ingest(_account uuid, _p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_src text := _p->>'source'; v_key text := coalesce(_p->>'source_key', _p->>'bank_txn_id', _p->>'bank_ref'); v_dir text := coalesce(_p->>'direction','in'); dup boolean := false;
  v_pacc text := coalesce(_p->>'payer_account', _p->>'payer_iban'); v_raw jsonb := coalesce(_p->'raw','{}') - array['payer_account','payer_iban','payer_account_number','account_number','iban']; begin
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
    insert into bank_transactions(account_id,bank_txn_id,bank_ref,extra_refs,direction,amount,currency,occurred_at,booking_date,value_date,payer_name,payer_account_masked,payer_account_hash,payer_account_enc,description,source,import_id,reversal_of,raw,needs_review,status)
    values (_account,_p->>'bank_txn_id',_p->>'bank_ref',coalesce(_p->'extra_refs','[]'),v_dir,(_p->>'amount')::numeric,coalesce(_p->>'currency','SAR'),(_p->>'occurred_at')::timestamptz,(_p->>'booking_date')::date,(_p->>'value_date')::date,
      _p->>'payer_name',public._bank_mask(public._bank_norm(v_pacc)),public._bank_hmac(v_pacc),public._bank_enc(v_pacc),_p->>'description',v_src,(_p->>'import_id')::uuid,(_p->>'reversal_of')::uuid,v_raw,
      (_p->>'bank_txn_id' is null and _p->>'bank_ref' is null), case when _p->>'bank_txn_id' is null and _p->>'bank_ref' is null then 'verifying' else 'received' end)
    returning id into v_id;
  end if;
  if v_key is not null then insert into bank_transaction_sources(transaction_id,account_id,source,source_key,import_id) values (v_id,_account,v_src,v_key,(_p->>'import_id')::uuid) on conflict do nothing; end if;
  return jsonb_build_object('id',v_id,'duplicate',dup);
end $$;
revoke all on function public._bank_txn_ingest(uuid,jsonb) from public, anon, authenticated; grant execute on function public._bank_txn_ingest(uuid,jsonb) to service_role;
create or replace function public._bank_verified_payer(_org uuid, _account text) returns uuid language sql stable security definer set search_path=public as $$
 select guardian_id from verified_payer_accounts where org_id=_org and revoked_at is null and payer_account_hash=public._bank_hmac(_account) $$;
revoke all on function public._bank_verified_payer(uuid,text) from public, anon, authenticated; grant execute on function public._bank_verified_payer(uuid,text) to service_role;

create or replace function public._bank_owner_guard(_org uuid) returns void language plpgsql stable security definer set search_path=public as $$ begin
  if _org is null or not public.is_org_owner(_org) then raise exception 'not allowed' using errcode='42501'; end if; end $$;
revoke all on function public._bank_owner_guard(uuid) from public, anon; grant execute on function public._bank_owner_guard(uuid) to authenticated, service_role;

create or replace function public.bank_banks_list(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'code',b.code,'name_ar',b.name_ar,'name_en',b.name_en,'logo_path',b.logo_path,'active',b.is_active,'integrations',b.supported_integrations,'notes',b.notes,
    'scope',case when b.org_id is null then 'global' else 'org' end,'editable',(b.org_id=_org) or public.is_platform_admin(),
    'accounts',(select count(*) from bank_accounts a where a.bank_id=b.id and a.org_id=_org)) order by b.org_id nulls first, b.code)
    from banks b where b.org_id is null or b.org_id=_org),'[]'); end $$;
create or replace function public.bank_bank_save(_org uuid, _p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid := (_p->>'id')::uuid; b record; begin
  perform public._bank_owner_guard(_org);
  if coalesce(trim(_p->>'name_ar'),'')='' or coalesce(trim(_p->>'name_en'),'')='' then raise exception 'bank: names required' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','bank_save',true);
  if v_id is null then
    insert into banks(org_id,code,name_ar,name_en,is_active,supported_integrations,notes,logo_path)
    values (_org,upper(trim(_p->>'code')),trim(_p->>'name_ar'),trim(_p->>'name_en'),coalesce((_p->>'active')::boolean,true),coalesce(array(select jsonb_array_elements_text(_p->'integrations')),'{}'),_p->>'notes',_p->>'logo_path') returning id into v_id;
  else
    select * into b from banks where id=v_id;
    if b is null or not ((b.org_id=_org) or (b.org_id is null and public.is_platform_admin())) then raise exception 'not allowed' using errcode='42501'; end if;
    update banks set name_ar=trim(_p->>'name_ar'), name_en=trim(_p->>'name_en'), is_active=coalesce((_p->>'active')::boolean,is_active),
      supported_integrations=coalesce(array(select jsonb_array_elements_text(_p->'integrations')),supported_integrations), notes=_p->>'notes', logo_path=coalesce(_p->>'logo_path',logo_path), updated_at=now() where id=v_id;
  end if; return v_id; end $$;
create or replace function public.bank_bank_delete(_org uuid, _id uuid) returns void language plpgsql security definer set search_path=public as $$
declare b record; begin
  perform public._bank_owner_guard(_org); select * into b from banks where id=_id;
  if b is null or not ((b.org_id=_org) or (b.org_id is null and public.is_platform_admin())) then raise exception 'not allowed' using errcode='42501'; end if;
  if exists (select 1 from bank_accounts where bank_id=_id) or exists (select 1 from bank_connections where bank_id=_id) then raise exception 'bank: bank has linked accounts or connections' using errcode='23503'; end if;
  insert into bank_events(org_id,entity,entity_id,action,before_data) values (_org,'banks',_id,'bank_delete',jsonb_build_object('code',b.code,'name_ar',b.name_ar));
  delete from banks where id=_id; end $$;

create or replace function public.bank_admin_accounts(_org uuid, _f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return coalesce((select jsonb_agg(x order by x->>'school_name', x->>'bank_code') from (
    select jsonb_build_object('id',a.id,'school_id',a.school_id,'school_name',s.name,'bank_id',a.bank_id,'bank_code',b.code,'bank_name',b.name_ar,'beneficiary',a.beneficiary_name,'account_name',a.account_name,
      'account_number',a.account_number_masked,'iban',a.iban,'currency',a.currency,'active',a.is_active,'connection',a.connection_status,'visible_to_guardian',a.visible_to_guardian,'notes',a.notes,
      'legacy',a.legacy_fin_pay_index is not null,'used',exists (select 1 from bank_transactions t where t.account_id=a.id) or exists (select 1 from bank_transfer_claims c where c.account_id=a.id),
      'created_at',a.created_at,'updated_at',a.updated_at) x
    from bank_accounts a join schools s on s.id=a.school_id join banks b on b.id=a.bank_id
    where a.org_id=_org and (_f->>'school' is null or a.school_id=(_f->>'school')::uuid) and (_f->>'bank' is null or a.bank_id=(_f->>'bank')::uuid)
      and (_f->>'status' is null or (_f->>'status'='active' and a.is_active) or (_f->>'status'='inactive' and not a.is_active))
      and (coalesce(_f->>'q','')='' or s.name ilike '%'||(_f->>'q')||'%' or a.beneficiary_name ilike '%'||(_f->>'q')||'%' or coalesce(a.account_name,'') ilike '%'||(_f->>'q')||'%' or a.iban ilike '%'||upper(replace(_f->>'q',' ',''))||'%')) t),'[]'); end $$;
create or replace function public.bank_account_save(_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_school uuid := (_p->>'school_id')::uuid; v_org uuid := public.school_org(v_school); v_id uuid := (_p->>'id')::uuid; v_bank uuid; begin
  if v_org is null or not public.is_org_owner(v_org) then raise exception 'not allowed' using errcode='42501'; end if;
  if coalesce(trim(_p->>'beneficiary'),'')='' then raise exception 'bank: beneficiary required' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','account_save',true);
  if v_id is null then
    if not public._bank_iban_ok(_p->>'iban') then raise exception 'bank: invalid IBAN' using errcode='22023'; end if;
    select id into v_bank from banks where (id::text=_p->>'bank' or (code=_p->>'bank' and org_id is null)) and is_active and (org_id is null or org_id=v_org) limit 1;
    if v_bank is null then raise exception 'bank: bank not available' using errcode='22023'; end if;
    insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,account_name,account_number,iban,currency,is_active,visible_to_guardian,notes,created_by)
    values (v_bank,v_org,v_school,trim(_p->>'beneficiary'),nullif(trim(_p->>'account_name'),''),nullif(_p->>'account_number',''),_p->>'iban',coalesce(nullif(_p->>'currency',''),'SAR'),coalesce((_p->>'active')::boolean,true),coalesce((_p->>'visible_to_guardian')::boolean,false),nullif(_p->>'notes',''),auth.uid())
    returning id into v_id;
  else
    if _p ? 'iban' and not public._bank_iban_ok(_p->>'iban') then raise exception 'bank: invalid IBAN' using errcode='22023'; end if;
    update bank_accounts set beneficiary_name=trim(_p->>'beneficiary'), account_name=nullif(trim(_p->>'account_name'),''), iban=coalesce(_p->>'iban',iban),
      account_number=nullif(_p->>'account_number',''), currency=coalesce(nullif(_p->>'currency',''),currency), is_active=coalesce((_p->>'active')::boolean,is_active),
      visible_to_guardian=coalesce((_p->>'visible_to_guardian')::boolean,visible_to_guardian), notes=nullif(_p->>'notes',''), updated_at=now()
    where id=v_id and org_id=v_org and school_id=v_school; if not found then raise exception 'bank: account not found in this school' using errcode='42501'; end if;
  end if; return v_id; end $$;
create or replace function public.bank_account_set_active(_id uuid, _active boolean) returns void language plpgsql security definer set search_path=public as $$
declare v_org uuid := (select org_id from bank_accounts where id=_id); begin
  perform public._bank_owner_guard(v_org); perform set_config('rikaz.bank_action', case when _active then 'account_activate' else 'account_deactivate' end, true);
  update bank_accounts set is_active=_active, updated_at=now() where id=_id; end $$;
create or replace function public.bank_account_delete(_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare a record; begin
  select * into a from bank_accounts where id=_id; perform public._bank_owner_guard(a.org_id);
  if exists (select 1 from bank_transactions where account_id=_id) or exists (select 1 from bank_transfer_claims where account_id=_id) or exists (select 1 from bank_import_batches where account_id=_id)
     or exists (select 1 from bank_reconciliations where account_id=_id) or exists (select 1 from bank_connection_accounts where account_id=_id) then raise exception 'bank: account has linked records' using errcode='23503'; end if;
  insert into bank_events(org_id,school_id,entity,entity_id,action,before_data) values (a.org_id,a.school_id,'bank_accounts',_id,'account_delete',jsonb_build_object('iban',public._bank_mask(a.iban),'beneficiary_name',a.beneficiary_name));
  delete from bank_accounts where id=_id; end $$;

create or replace function public.bank_connections_list(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'bank_id',c.bank_id,'bank_name',b.name_ar,'name',c.name,'kind',c.kind,'environment',c.environment,'status',c.status,'enabled',c.enabled,
    'api_url',c.api_url,'notify_url',c.notify_url,'client_id_set',c.client_id_ref is not null and public._bank_secret(c.client_id_ref) is not null,'client_secret_set',c.client_secret_ref is not null and public._bank_secret(c.client_secret_ref) is not null,
    'cert_set',c.cert_ref is not null and public._bank_secret(c.cert_ref) is not null,'cert_expires_at',c.cert_expires_at,'mtls_status',c.mtls_status,'ip_allowlist_status',c.ip_allowlist_status,
    'last_attempt_at',c.last_attempt_at,'last_success_at',c.last_success_at,'last_error_code',c.last_error_code,
    'accounts',(select coalesce(jsonb_agg(ca.account_id),'[]') from bank_connection_accounts ca where ca.connection_id=c.id)) order by b.code, c.created_at)
    from bank_connections c join banks b on b.id=c.bank_id where c.org_id=_org),'[]'); end $$;
create or replace function public.bank_connection_save(_org uuid, _p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid := (_p->>'id')::uuid; v_bank uuid := (_p->>'bank_id')::uuid; acc uuid; begin
  perform public._bank_owner_guard(_org);
  if not exists (select 1 from banks where id=v_bank and (org_id is null or org_id=_org)) then raise exception 'bank: bank not available' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','connection_save',true);
  if v_id is null then
    insert into bank_connections(bank_id,org_id,name,kind,environment,api_url,notify_url,client_id_ref,client_secret_ref,cert_ref,cert_expires_at,mtls_status,ip_allowlist_status)
    values (v_bank,_org,trim(_p->>'name'),coalesce(_p->>'kind','api'),coalesce(_p->>'environment','test'),nullif(_p->>'api_url',''),nullif(_p->>'notify_url',''),nullif(_p->>'client_id_ref',''),nullif(_p->>'client_secret_ref',''),nullif(_p->>'cert_ref',''),
      nullif(_p->>'cert_expires_at','')::date,coalesce(_p->>'mtls_status','awaiting_bank'),coalesce(_p->>'ip_allowlist_status','awaiting_bank')) returning id into v_id;
  else
    update bank_connections set name=trim(_p->>'name'), kind=coalesce(_p->>'kind',kind), environment=coalesce(_p->>'environment',environment), api_url=nullif(_p->>'api_url',''), notify_url=nullif(_p->>'notify_url',''),
      client_id_ref=nullif(_p->>'client_id_ref',''), client_secret_ref=nullif(_p->>'client_secret_ref',''), cert_ref=nullif(_p->>'cert_ref',''), cert_expires_at=nullif(_p->>'cert_expires_at','')::date,
      mtls_status=coalesce(_p->>'mtls_status',mtls_status), ip_allowlist_status=coalesce(_p->>'ip_allowlist_status',ip_allowlist_status) where id=v_id and org_id=_org and bank_id=v_bank;
    if not found then raise exception 'bank: connection not found' using errcode='42501'; end if;
    delete from bank_connection_accounts where connection_id=v_id;
  end if;
  for acc in select (jsonb_array_elements_text(coalesce(_p->'accounts','[]')))::uuid loop
    if not exists (select 1 from bank_accounts where id=acc and org_id=_org and bank_id=v_bank) then raise exception 'bank: account belongs to another bank or group' using errcode='42501'; end if;
    insert into bank_connection_accounts(connection_id,account_id) values (v_id,acc);
  end loop; return v_id; end $$;

create or replace function public.bank_overview(_org uuid, _f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$
declare r jsonb; begin
  perform public._bank_owner_guard(_org);
  with a as (select * from bank_accounts where org_id=_org and (_f->>'school' is null or school_id=(_f->>'school')::uuid) and (_f->>'bank' is null or bank_id=(_f->>'bank')::uuid)
              and (_f->>'status' is null or (_f->>'status'='active' and is_active) or (_f->>'status'='inactive' and not is_active))),
       c as (select * from bank_connections where org_id=_org and (_f->>'bank' is null or bank_id=(_f->>'bank')::uuid))
  select jsonb_build_object('banks',(select count(*) from banks where (org_id is null or org_id=_org) and is_active),'accounts',(select count(*) from a),'schools',(select count(distinct school_id) from a),
    'active',(select count(*) from a where is_active),'inactive',(select count(*) from a where not is_active),'connected',(select count(*) from a where connection_status='connected'),
    'pending',(select count(*) from a where connection_status in ('not_connected','pending')),'conn_ok',(select count(*) from c where status='active'),'conn_stopped',(select count(*) from c where status<>'active'),
    'last_sync',(select max(last_success_at) from c),'errors',(select count(*) from c where status='error' or last_error_code is not null),
    'schools_without_accounts',(select count(*) from schools s where s.org_id=_org and s.is_active and s.kind='school' and not exists (select 1 from bank_accounts x where x.school_id=s.id))) into r;
  return r; end $$;
create or replace function public.bank_sync_log(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'bank',b.name_ar,'account',public._bank_mask(a.iban),'kind','import','source',i.source,'at',i.imported_at,'received',i.rows_total,'new',i.rows_new,'duplicate',i.rows_duplicate,
    'errors',i.rows_rejected,'status',i.status,'error',i.error_summary) order by i.imported_at desc)
    from bank_import_batches i join bank_accounts a on a.id=i.account_id join banks b on b.id=a.bank_id where i.org_id=_org),'[]'); end $$;
create or replace function public.bank_audit_list(_org uuid, _f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return coalesce((select jsonb_agg(x order by (x->>'at') desc) from (select jsonb_build_object('id',e.id,'at',e.created_at,'actor',p.full_name,'actor_id',e.actor,'entity',e.entity,'action',e.action,
      'school',s.name,'before',e.before_data,'after',e.after_data,'error',e.error_code) x
    from bank_events e left join profiles p on p.id=e.actor left join schools s on s.id=e.school_id
    where e.org_id=_org and (_f->>'action' is null or e.action=_f->>'action' or e.entity=_f->>'action') and (_f->>'actor' is null or e.actor=(_f->>'actor')::uuid)
      and (_f->>'from' is null or e.created_at>=(_f->>'from')::date) and (_f->>'to' is null or e.created_at<(_f->>'to')::date+1)
      and (coalesce(_f->>'q','')='' or coalesce(p.full_name,'') ilike '%'||(_f->>'q')||'%' or e.action ilike '%'||(_f->>'q')||'%' or coalesce(s.name,'') ilike '%'||(_f->>'q')||'%')
    order by e.created_at desc limit 500) t),'[]'); end $$;

create or replace function public.bank_legacy_preview(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return coalesce((select jsonb_agg(x order by x->>'school_name', (x->>'index')::int) from (
    select jsonb_build_object('school_id',s.id,'school_name',s.name,'index',e.i-1,'bank_text',e.v->>'bank','holder',e.v->>'holder','iban',upper(replace(coalesce(e.v->>'iban',''),' ','')),
      'bank_guess',(select id from banks where org_id is null and code = case when (e.v->>'bank') ~ 'راجح' then 'RJHI' when (e.v->>'bank') ~ 'أهلي|الأهلي|اهلي|SNB|NCB' then 'SNB' end),
      'status',case when exists (select 1 from bank_accounts a where a.school_id=s.id and a.legacy_fin_pay_index=e.i-1) then 'migrated'
        when coalesce(e.v->>'iban','')='' or coalesce(e.v->>'holder','')='' then 'incomplete'
        when not public._bank_iban_ok(e.v->>'iban') then 'invalid'
        when exists (select 1 from bank_accounts a where upper(a.iban)=upper(replace(e.v->>'iban',' ',''))) then 'duplicate'
        when (e.v->>'bank') !~ 'راجح|أهلي|الأهلي|اهلي|SNB|NCB' then 'unknown_bank' else 'ready' end) x
    from fin_branch_pay f join schools s on s.id=f.school_id cross join lateral jsonb_array_elements(f.banks) with ordinality e(v,i) where s.org_id=_org) t),'[]'); end $$;
create or replace function public.bank_legacy_migrate(_org uuid, _items jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare it jsonb; v jsonb; done int := 0; skipped int := 0; v_bank uuid; begin
  perform public._bank_owner_guard(_org);
  perform set_config('rikaz.bank_action','legacy_migrate',true);
  for it in select * from jsonb_array_elements(_items) loop
    select f.banks->((it->>'index')::int) into v from fin_branch_pay f join schools s on s.id=f.school_id where f.school_id=(it->>'school_id')::uuid and s.org_id=_org;
    v_bank := (it->>'bank_id')::uuid;
    if v is null or not public._bank_iban_ok(v->>'iban') or coalesce(v->>'holder','')='' or not exists (select 1 from banks where id=v_bank and is_active and (org_id is null or org_id=_org))
       or exists (select 1 from bank_accounts a where a.school_id=(it->>'school_id')::uuid and a.legacy_fin_pay_index=(it->>'index')::int)
       or exists (select 1 from bank_accounts a where upper(a.iban)=upper(replace(v->>'iban',' ',''))) then skipped := skipped+1; continue; end if;
    insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,is_active,visible_to_guardian,legacy_fin_pay_index,notes,created_by)
    values (v_bank,_org,(it->>'school_id')::uuid,v->>'holder',v->>'iban',true,false,(it->>'index')::int,'منقول من البيانات النصية السابقة',auth.uid());
    done := done+1;
  end loop;
  insert into bank_events(org_id,entity,action,after_data) values (_org,'legacy','legacy_migrate_result',jsonb_build_object('migrated',done,'skipped',skipped));
  return jsonb_build_object('migrated',done,'skipped',skipped); end $$;

do $$ declare f text; begin foreach f in array array['bank_banks_list(uuid)','bank_bank_save(uuid,jsonb)','bank_bank_delete(uuid,uuid)','bank_admin_accounts(uuid,jsonb)','bank_account_save(jsonb)','bank_account_set_active(uuid,boolean)','bank_account_delete(uuid)',
  'bank_connections_list(uuid)','bank_connection_save(uuid,jsonb)','bank_overview(uuid,jsonb)','bank_sync_log(uuid)','bank_audit_list(uuid,jsonb)','bank_legacy_preview(uuid)','bank_legacy_migrate(uuid,jsonb)'] loop
  execute 'revoke all on function public.'||f||' from public, anon'; execute 'grant execute on function public.'||f||' to authenticated, service_role'; end loop; end $$;