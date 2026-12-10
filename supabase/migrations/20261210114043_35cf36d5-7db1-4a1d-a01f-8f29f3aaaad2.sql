alter table public.bank_notification_deliveries add column if not exists result jsonb not null default '{}'::jsonb;

create table public.bank_notification_rejections (
  id bigserial primary key,
  connection_id uuid references public.bank_connections(id),
  reason text not null check (length(reason) between 1 and 64),
  payload_sha256 text check (payload_sha256 is null or payload_sha256 ~ '^[0-9a-f]{64}$'),
  body_bytes integer,
  source_ip inet,
  received_at timestamptz not null default now()
);
grant all on public.bank_notification_rejections to service_role;
grant usage, select on sequence public.bank_notification_rejections_id_seq to service_role;
revoke all on public.bank_notification_rejections from anon, authenticated;
alter table public.bank_notification_rejections enable row level security;
create index bank_notification_rejections_conn on public.bank_notification_rejections(connection_id, received_at desc);
create trigger bank_notification_rejections_ro before update or delete on public.bank_notification_rejections for each row execute function public._bank_nodelete_trg();

create or replace function public._bank_notify_lookup(_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
 select jsonb_build_object('connection_id',c.id,'bank_code',b.code,'environment',c.environment,
   'paused', c.suspended_at is not null or public._bank_halted(),
   'inbound',(select coalesce(jsonb_agg(i.cidr::text),'[]') from bank_connection_ips i where i.connection_id=c.id and i.direction='inbound'),
   'key',(select d.decrypted_secret from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id and s.kind='notify_key'))
 from bank_connections c join banks b on b.id=c.bank_id join organizations o on o.id=c.org_id and o.is_active
 where c.notify_token=_token and c.notify_enabled $$;

drop function if exists public._bank_notify_record(uuid, text, text, integer, inet, integer);

create or replace function public._bank_notify_ingest(_conn uuid, _delivery text, _sha text, _bytes integer, _ip inet, _txns jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c bank_connections; d bank_notification_deliveries; t jsonb; acc bank_accounts; n int; v_code text; v_iban text; v_num text; v_dir text; v_rev uuid; p jsonb; j jsonb;
  n_new int:=0; n_dup int:=0; n_review int:=0; n_rev int:=0; ids jsonb:='[]'; res jsonb; v_id bigint; begin
  if _txns is null or jsonb_typeof(_txns)<>'array' or jsonb_array_length(_txns)>500 then raise exception 'bank_notify:invalid_payload' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('bank-notify:'||_conn||':'||_delivery,0));
  select * into c from bank_connections where id=_conn for share;
  if c.id is null or not c.notify_enabled or not exists(select 1 from organizations o where o.id=c.org_id and o.is_active) then raise exception 'bank_notify:connection_refused' using errcode='42501'; end if;
  if c.suspended_at is not null or public._bank_halted() then raise exception 'bank_notify:paused' using errcode='55000'; end if;
  select * into d from bank_notification_deliveries where connection_id=_conn and delivery_id=_delivery;
  if d.id is not null then
    if d.payload_sha256<>_sha then raise exception 'bank_notify:delivery_conflict' using errcode='22023'; end if;
    return d.result||jsonb_build_object('status','duplicate','delivery',d.id);
  end if;
  select code into v_code from banks where id=c.bank_id;
  for t in select value from jsonb_array_elements(_txns) loop
    if jsonb_typeof(t)<>'object' then raise exception 'bank_notify:invalid_payload' using errcode='22023'; end if;
    v_iban:=public._bank_norm(t#>>'{account,iban}'); v_num:=nullif(btrim(coalesce(t#>>'{account,account_number}','')),'');
    if v_iban is null and v_num is null then raise exception 'bank_notify:account_missing' using errcode='22023'; end if;
    select count(*) into n from bank_accounts a where a.org_id=c.org_id and a.bank_id=c.bank_id and a.is_active and (v_code<>'MOCK' or a.is_synthetic)
      and ((v_iban is not null and a.iban=v_iban) or (v_num is not null and a.account_number_hmac=public._bank_hmac(v_num)));
    if n<>1 then raise exception 'bank_notify:account_unknown' using errcode='42501'; end if;
    select a.* into acc from bank_accounts a where a.org_id=c.org_id and a.bank_id=c.bank_id and a.is_active and (v_code<>'MOCK' or a.is_synthetic)
      and ((v_iban is not null and a.iban=v_iban) or (v_num is not null and a.account_number_hmac=public._bank_hmac(v_num)));
    if (v_iban is not null and acc.iban is distinct from v_iban) or (v_num is not null and acc.account_number_hmac is not null and acc.account_number_hmac<>public._bank_hmac(v_num)) then
      raise exception 'bank_notify:account_mismatch' using errcode='22023'; end if;
    v_dir:=coalesce(t->>'direction','');
    if v_dir not in ('in','out','reversal','return') or coalesce(t->>'amount','')!~'^[0-9]{1,12}(\.[0-9]{1,2})?$' or (t->>'amount')::numeric<=0 then raise exception 'bank_notify:invalid_payload' using errcode='22023'; end if;
    if coalesce(t->>'currency','')<>acc.currency then raise exception 'bank_notify:currency_mismatch' using errcode='22023'; end if;
    v_rev:=null;
    if v_dir in ('reversal','return') then
      select id into v_rev from bank_transactions where account_id=acc.id and bank_txn_id=t->>'reversal_of_bank_txn_id' and direction in ('in','out');
      if v_rev is null then raise exception 'bank_notify:reversal_unknown' using errcode='22023'; end if;
    end if;
    p:=(t-'account'-'reversal_of_bank_txn_id'-'source'-'source_key'-'import_id'-'needs_review'-'raw'-'payer_account'-'payer_iban')
      ||jsonb_build_object('source',case when v_code='MOCK' then 'mock' else 'api' end,'reversal_of',v_rev,
        'source_key',case when nullif(t->>'bank_txn_id','') is not null then 'id:'||(t->>'bank_txn_id') when nullif(t->>'bank_ref','') is not null then v_dir||':ref:'||(t->>'bank_ref') end,
        'raw',jsonb_build_object('channel','notification','connection',_conn,'delivery',_delivery));
    j:=public._bank_txn_ingest(acc.id,p);
    ids:=ids||jsonb_build_array(j->>'id');
    if coalesce((j->>'duplicate')::boolean,false) then n_dup:=n_dup+1; else n_new:=n_new+1; end if;
    if coalesce((j->>'review')::boolean,false) or exists(select 1 from bank_transactions x where x.id=(j->>'id')::uuid and x.needs_review) then n_review:=n_review+1; end if;
    if v_rev is not null then n_rev:=n_rev+1; end if;
  end loop;
  res:=jsonb_build_object('created',n_new,'duplicates',n_dup,'review',n_review,'reversals',n_rev,'transactions',ids);
  insert into bank_notification_deliveries(connection_id,delivery_id,payload_sha256,body_bytes,source_ip,txn_count,result) values (_conn,_delivery,_sha,_bytes,_ip,jsonb_array_length(_txns),res) returning id into v_id;
  insert into bank_events(org_id,entity,entity_id,action,after_data) values (c.org_id,'bank_notification_deliveries',_conn,'notification_received',jsonb_build_object('delivery',v_id,'created',n_new,'duplicates',n_dup,'review',n_review,'reversals',n_rev));
  return res||jsonb_build_object('status','accepted','delivery',v_id);
end $$;

create or replace function public._bank_notify_reject(_conn uuid, _reason text, _sha text, _bytes integer, _ip inet) returns void
language sql security definer set search_path = public as $$
  insert into bank_notification_rejections(connection_id,reason,payload_sha256,body_bytes,source_ip) values (_conn,left(coalesce(nullif(_reason,''),'refused'),64),_sha,_bytes,_ip) $$;

create or replace function public._bank_conn_secret_peer(_ticket uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare t bank_secret_tickets; v text; begin
  select * into t from bank_secret_tickets where id=_ticket and purpose='secret' and used_at is null and expires_at>now() and kind in ('certificate','private_key');
  if t.id is null then raise exception 'bank: ticket invalid or expired' using errcode='42501'; end if;
  if not exists (select 1 from memberships m where m.org_id=(select org_id from bank_connections where id=t.connection_id) and m.user_id=t.actor and m.role='org_owner' and m.is_active)
     and not exists (select 1 from platform_admins p where p.user_id=t.actor) then raise exception 'not allowed' using errcode='42501'; end if;
  select d.decrypted_secret into v from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id
   where s.connection_id=t.connection_id and s.kind=case when t.kind='certificate' then 'private_key' else 'certificate' end;
  return v; end $$;

revoke all on function public._bank_notify_lookup(uuid) from public, anon, authenticated;
revoke all on function public._bank_notify_ingest(uuid, text, text, integer, inet, jsonb) from public, anon, authenticated;
revoke all on function public._bank_notify_reject(uuid, text, text, integer, inet) from public, anon, authenticated;
revoke all on function public._bank_conn_secret_peer(uuid) from public, anon, authenticated;
grant execute on function public._bank_notify_lookup(uuid) to service_role;
grant execute on function public._bank_notify_ingest(uuid, text, text, integer, inet, jsonb) to service_role;
grant execute on function public._bank_notify_reject(uuid, text, text, integer, inet) to service_role;
grant execute on function public._bank_conn_secret_peer(uuid) to service_role;