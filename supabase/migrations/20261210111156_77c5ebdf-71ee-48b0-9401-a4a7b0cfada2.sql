
-- 8.5 general bank connection infrastructure (test environment)
create table public.bank_runtime(key text primary key check (key in ('production_connections','connections_halted')), value jsonb not null, updated_at timestamptz not null default now(), updated_by uuid);
grant all on public.bank_runtime to service_role;
alter table public.bank_runtime enable row level security;

create or replace function public._bank_production_allowed() returns boolean language sql stable security definer set search_path=public as
$$ select coalesce((select value = 'true'::jsonb from bank_runtime where key='production_connections'), false) $$;
create or replace function public._bank_halted() returns boolean language sql stable security definer set search_path=public as
$$ select coalesce((select value = 'true'::jsonb from bank_runtime where key='connections_halted'), false) $$;

alter table public.bank_connections drop constraint bank_connections_check;
alter table public.bank_connections drop constraint bank_connections_status_check;
alter table public.bank_connections
  add column auth_method text not null default 'oauth2_client_credentials' check (auth_method in ('oauth2_client_credentials','api_key','hmac_signature','basic','sftp_key','file_only')),
  add column mtls_required boolean not null default false,
  add column token_url text check (token_url ~ '^https://' and length(token_url) <= 500),
  add column sftp_host text check (sftp_host ~ '^[A-Za-z0-9.-]{3,253}$'),
  add column sftp_port int check (sftp_port between 1 and 65535),
  add column sftp_path text check (length(sftp_path) <= 255),
  add column scopes text check (length(scopes) <= 500),
  add column notify_enabled boolean not null default false,
  add column notify_token uuid unique,
  add column notify_key_source text check (notify_key_source in ('generated','bank_issued')),
  add column cert_subject text check (length(cert_subject) <= 500),
  add column cert_issuer text check (length(cert_issuer) <= 500),
  add column cert_serial text check (length(cert_serial) <= 128),
  add column cert_fingerprint text check (cert_fingerprint ~ '^[0-9A-F:]{95}$'),
  add column cert_not_before timestamptz,
  add column config_revision int not null default 1,
  add column tested_revision int,
  add column last_test_at timestamptz,
  add column last_test_ok boolean,
  add column last_test_code text check (length(last_test_code) <= 80),
  add column suspended_at timestamptz,
  add column suspended_reason text check (length(suspended_reason) <= 300);
update public.bank_connections set auth_method = case kind when 'sftp' then 'sftp_key' when 'file' then 'file_only' else auth_method end;
alter table public.bank_connections
  add constraint bank_connections_status_check check (status in ('awaiting_bank','configured','verified','active','error','suspended','disabled')),
  add constraint bank_connections_auth_kind_check check (((kind = 'sftp') = (auth_method = 'sftp_key')) and ((kind = 'file') = (auth_method = 'file_only'))),
  add constraint bank_connections_enabled_check check (not enabled or status = 'active');
create unique index bank_connections_name_env_uq on public.bank_connections(org_id, bank_id, environment, lower(name));

create table public.bank_connection_secrets(
  connection_id uuid not null references public.bank_connections(id),
  kind text not null check (kind in ('client_id','client_secret','api_key','hmac_key','basic_password','sftp_key','certificate','private_key','ca_bundle','notify_key')),
  vault_id uuid not null unique, version int not null default 1, set_by uuid, set_at timestamptz not null default now(),
  primary key (connection_id, kind));
grant all on public.bank_connection_secrets to service_role;
alter table public.bank_connection_secrets enable row level security;

create table public.bank_connection_ips(
  id uuid primary key default gen_random_uuid(), connection_id uuid not null references public.bank_connections(id),
  direction text not null check (direction in ('outbound','inbound')), cidr cidr not null, label text check (length(label) <= 80),
  created_at timestamptz not null default now(), unique (connection_id, direction, cidr));
grant all on public.bank_connection_ips to service_role;
alter table public.bank_connection_ips enable row level security;

create table public.bank_secret_tickets(
  id uuid primary key default gen_random_uuid(), connection_id uuid not null references public.bank_connections(id),
  purpose text not null check (purpose in ('secret','test')), kind text, actor uuid not null, revision int not null,
  expires_at timestamptz not null default now() + interval '2 minutes', used_at timestamptz, created_at timestamptz not null default now());
grant all on public.bank_secret_tickets to service_role;
alter table public.bank_secret_tickets enable row level security;

create table public.bank_notification_deliveries(
  id bigint generated always as identity primary key, connection_id uuid not null references public.bank_connections(id),
  delivery_id text not null check (length(delivery_id) between 1 and 128), received_at timestamptz not null default now(),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'), body_bytes int not null, source_ip inet, txn_count int not null default 0,
  unique (connection_id, delivery_id));
grant all on public.bank_notification_deliveries to service_role;
alter table public.bank_notification_deliveries enable row level security;
create trigger bank_notification_deliveries_ro before update or delete on public.bank_notification_deliveries for each row execute function public._bank_nodelete_trg();

-- requirements are the single authority for "complete"
create or replace function public._bank_conn_required(c public.bank_connections) returns text[] language sql stable set search_path=public as $$
 select array_remove(array[
   case when c.kind in ('api','mock') then 'api_url' end,
   case when c.kind in ('api','mock') and c.auth_method='oauth2_client_credentials' then 'token_url' end,
   case when (c.kind in ('api','mock') and c.auth_method in ('oauth2_client_credentials','hmac_signature','basic')) or c.kind='sftp' then 'secret:client_id' end,
   case when c.kind in ('api','mock') and c.auth_method='oauth2_client_credentials' then 'secret:client_secret' end,
   case when c.kind in ('api','mock') and c.auth_method='api_key' then 'secret:api_key' end,
   case when c.kind in ('api','mock') and c.auth_method='hmac_signature' then 'secret:hmac_key' end,
   case when c.kind in ('api','mock') and c.auth_method='basic' then 'secret:basic_password' end,
   case when c.kind='sftp' then 'sftp_host' end,
   case when c.kind='sftp' then 'secret:sftp_key' end,
   case when c.mtls_required then 'secret:certificate' end,
   case when c.mtls_required then 'secret:private_key' end,
   case when c.notify_enabled then 'secret:notify_key' end], null) $$;

create or replace function public._bank_conn_missing(c public.bank_connections) returns text[] language sql stable security definer set search_path=public as $$
 select coalesce((select array_agg(r) from unnest(public._bank_conn_required(c)) r where not (case
     when r='api_url' then c.api_url is not null
     when r='token_url' then c.token_url is not null
     when r='sftp_host' then c.sftp_host is not null
     else exists (select 1 from bank_connection_secrets s where s.connection_id=c.id and s.kind=substr(r,8)) end)), '{}'::text[])
  || case when c.mtls_required and c.cert_expires_at is not null and c.cert_expires_at < current_date then array['certificate_expired'] else '{}'::text[] end $$;

create or replace function public._bank_connection_lock_trg() returns trigger language plpgsql security definer set search_path=public as $$
declare v_code text; v_missing text[]; begin
  select code into v_code from banks where id=new.bank_id;
  if new.environment='production' and not public._bank_production_allowed() then
    raise exception 'bank: production connections are configured only on the production server' using errcode='42501'; end if;
  if tg_op='UPDATE' then
    if (old.bank_id, old.org_id, old.environment) is distinct from (new.bank_id, new.org_id, new.environment) then
      raise exception 'bank: a connection keeps its bank, group and environment' using errcode='42501'; end if;
    if row(old.kind, old.auth_method, old.mtls_required, old.api_url, old.token_url, old.sftp_host, old.sftp_port, old.sftp_path, old.scopes, old.notify_enabled)
       is distinct from row(new.kind, new.auth_method, new.mtls_required, new.api_url, new.token_url, new.sftp_host, new.sftp_port, new.sftp_path, new.scopes, new.notify_enabled)
       or coalesce(current_setting('rikaz.bank_conn_bump', true), '') = '1' then
      new.config_revision := old.config_revision + 1; new.enabled := false; end if;
    new.updated_at := now();
  else
    new.config_revision := 1; new.tested_revision := null; new.last_test_ok := null; new.enabled := false;
  end if;
  if public._bank_halted() then new.enabled := false; end if;
  v_missing := public._bank_conn_missing(new);
  new.status := case
    when new.suspended_at is not null then 'suspended'
    when cardinality(v_missing) > 0 then 'awaiting_bank'
    when new.tested_revision = new.config_revision and new.last_test_ok then case when new.enabled then 'active' else 'verified' end
    when new.tested_revision = new.config_revision and not new.last_test_ok then 'error'
    else 'configured' end;
  if new.enabled and new.status <> 'active' then
    raise exception 'bank: a connection is enabled only after a passed test of its current settings' using errcode='42501'; end if;
  if new.enabled and coalesce(v_code, '') <> 'MOCK' then
    raise exception 'bank: activation needs the official bank adapter' using errcode='42501'; end if;
  return new; end $$;

-- refresh existing rows through the new trigger
update public.bank_connections set updated_at = now();

create or replace function public._bank_conn_bump(_conn uuid) returns void language plpgsql security definer set search_path=public as $$ begin
  perform set_config('rikaz.bank_conn_bump', '1', true);
  update bank_connections set updated_at = now() where id = _conn;
  perform set_config('rikaz.bank_conn_bump', '', true); end $$;

create or replace function public._bank_conn_org(_conn uuid) returns uuid language sql stable security definer set search_path=public as
$$ select org_id from bank_connections where id=_conn $$;

create or replace function public._bank_ip_ok(_c cidr) returns boolean language sql immutable as $$
 select case when family(_c)=4 then masklen(_c) >= 16 and not (_c <<= '10.0.0.0/8' or _c <<= '172.16.0.0/12' or _c <<= '192.168.0.0/16' or _c <<= '127.0.0.0/8'
          or _c <<= '0.0.0.0/8' or _c <<= '169.254.0.0/16' or _c <<= '100.64.0.0/10' or _c <<= '224.0.0.0/3')
        else masklen(_c) >= 32 and not (_c <<= '::1/128' or _c <<= 'fc00::/7' or _c <<= 'fe80::/10' or _c <<= 'ff00::/8' or _c <<= '::/128') end $$;

create or replace function public.bank_connection_save(_org uuid, _p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid := (_p->>'id')::uuid; v_bank uuid := (_p->>'bank_id')::uuid; acc uuid; ip jsonb; v_c cidr; v_kind text := coalesce(_p->>'kind','api');
  v_auth text := coalesce(_p->>'auth_method', case v_kind when 'sftp' then 'sftp_key' when 'file' then 'file_only' else 'oauth2_client_credentials' end); begin
  perform public._bank_owner_guard(_org);
  if not exists (select 1 from banks where id=v_bank and (org_id is null or org_id=_org)) then raise exception 'bank: bank not available' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','connection_save',true);
  if v_id is null then
    insert into bank_connections(bank_id,org_id,name,kind,environment,auth_method,mtls_required,api_url,token_url,sftp_host,sftp_port,sftp_path,scopes,notify_enabled,mtls_status,ip_allowlist_status)
    values (v_bank,_org,trim(_p->>'name'),v_kind,coalesce(_p->>'environment','test'),v_auth,coalesce((_p->>'mtls_required')::boolean,false),
      nullif(_p->>'api_url',''),nullif(_p->>'token_url',''),nullif(_p->>'sftp_host',''),nullif(_p->>'sftp_port','')::int,nullif(_p->>'sftp_path',''),nullif(_p->>'scopes',''),
      coalesce((_p->>'notify_enabled')::boolean,false),coalesce(_p->>'mtls_status','awaiting_bank'),coalesce(_p->>'ip_allowlist_status','awaiting_bank')) returning id into v_id;
  else
    update bank_connections set name=trim(_p->>'name'), kind=v_kind, auth_method=v_auth, mtls_required=coalesce((_p->>'mtls_required')::boolean,mtls_required),
      api_url=nullif(_p->>'api_url',''), token_url=nullif(_p->>'token_url',''), sftp_host=nullif(_p->>'sftp_host',''), sftp_port=nullif(_p->>'sftp_port','')::int,
      sftp_path=nullif(_p->>'sftp_path',''), scopes=nullif(_p->>'scopes',''), notify_enabled=coalesce((_p->>'notify_enabled')::boolean,notify_enabled),
      mtls_status=coalesce(_p->>'mtls_status',mtls_status), ip_allowlist_status=coalesce(_p->>'ip_allowlist_status',ip_allowlist_status)
      where id=v_id and org_id=_org and bank_id=v_bank;
    if not found then raise exception 'bank: connection not found' using errcode='42501'; end if;
    delete from bank_connection_accounts where connection_id=v_id;
  end if;
  for acc in select (jsonb_array_elements_text(coalesce(_p->'accounts','[]')))::uuid loop
    if not exists (select 1 from bank_accounts where id=acc and org_id=_org and bank_id=v_bank) then raise exception 'bank: account belongs to another bank or group' using errcode='42501'; end if;
    insert into bank_connection_accounts(connection_id,account_id) values (v_id,acc);
  end loop;
  if _p ? 'ips' then
    if jsonb_array_length(_p->'ips') > 40 then raise exception 'bank: too many IP entries' using errcode='22023'; end if;
    delete from bank_connection_ips where connection_id=v_id;
    for ip in select * from jsonb_array_elements(_p->'ips') loop
      begin v_c := (ip->>'cidr')::cidr; exception when others then raise exception 'bank: invalid IP address %', left(ip->>'cidr',60) using errcode='22023'; end;
      if not public._bank_ip_ok(v_c) then raise exception 'bank: IP range % is private or too broad', v_c using errcode='22023'; end if;
      if coalesce(ip->>'direction','') not in ('outbound','inbound') then raise exception 'bank: invalid IP direction' using errcode='22023'; end if;
      insert into bank_connection_ips(connection_id,direction,cidr,label) values (v_id, ip->>'direction', v_c, nullif(left(ip->>'label',80),''))
        on conflict (connection_id,direction,cidr) do nothing;
    end loop;
    insert into bank_events(org_id,entity,entity_id,action,after_data) values (_org,'bank_connection_ips',v_id,'ips_save',
      jsonb_build_object('outbound',(select count(*) from bank_connection_ips where connection_id=v_id and direction='outbound'),'inbound',(select count(*) from bank_connection_ips where connection_id=v_id and direction='inbound')));
  end if;
  return v_id; end $$;

create or replace function public.bank_connections_list(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return jsonb_build_object('production_allowed', public._bank_production_allowed(), 'halted', public._bank_halted(), 'can_halt', public.is_platform_admin(),
   'connections', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'bank_id',c.bank_id,'bank_name',b.name_ar,'bank_code',b.code,'name',c.name,'kind',c.kind,'environment',c.environment,
    'status',c.status,'enabled',c.enabled,'auth_method',c.auth_method,'mtls_required',c.mtls_required,'api_url',c.api_url,'token_url',c.token_url,'sftp_host',c.sftp_host,'sftp_port',c.sftp_port,
    'sftp_path',c.sftp_path,'scopes',c.scopes,'notify_enabled',c.notify_enabled,'notify_token',c.notify_token,'notify_key_source',c.notify_key_source,
    'cert_subject',c.cert_subject,'cert_issuer',c.cert_issuer,'cert_serial',c.cert_serial,'cert_fingerprint',c.cert_fingerprint,'cert_not_before',c.cert_not_before,'cert_expires_at',c.cert_expires_at,
    'mtls_status',c.mtls_status,'ip_allowlist_status',c.ip_allowlist_status,'config_revision',c.config_revision,'tested_revision',c.tested_revision,
    'last_test_at',c.last_test_at,'last_test_ok',c.last_test_ok,'last_test_code',c.last_test_code,'last_attempt_at',c.last_attempt_at,'last_success_at',c.last_success_at,'last_error_code',c.last_error_code,
    'suspended_at',c.suspended_at,'suspended_reason',c.suspended_reason,
    'required',to_jsonb(public._bank_conn_required(c)),'missing',to_jsonb(public._bank_conn_missing(c)),
    'secrets',(select coalesce(jsonb_agg(jsonb_build_object('kind',s.kind,'version',s.version,'set_at',s.set_at) order by s.kind),'[]') from bank_connection_secrets s where s.connection_id=c.id),
    'ips',(select coalesce(jsonb_agg(jsonb_build_object('direction',i.direction,'cidr',i.cidr::text,'label',i.label) order by i.direction,i.cidr),'[]') from bank_connection_ips i where i.connection_id=c.id),
    'deliveries',(select count(*) from bank_notification_deliveries d where d.connection_id=c.id),
    'accounts',(select coalesce(jsonb_agg(ca.account_id),'[]') from bank_connection_accounts ca where ca.connection_id=c.id)) order by c.environment, b.code, c.created_at)
    from bank_connections c join banks b on b.id=c.bank_id where c.org_id=_org),'[]'::jsonb)); end $$;

-- owner: one-time ticket for the server to store a secret or run a test
create or replace function public.bank_connection_ticket(_conn uuid, _purpose text, _kind text default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare c bank_connections; t uuid; v_code text; begin
  select * into c from bank_connections where id=_conn;
  if c.id is null then raise exception 'not allowed' using errcode='42501'; end if;
  perform public._bank_owner_guard(c.org_id);
  if _purpose not in ('secret','test') then raise exception 'bank: invalid ticket purpose' using errcode='22023'; end if;
  if _purpose='secret' and coalesce(_kind,'') not in ('client_id','client_secret','api_key','hmac_key','basic_password','sftp_key','certificate','private_key','ca_bundle','notify_key') then
    raise exception 'bank: invalid secret kind' using errcode='22023'; end if;
  if _purpose='test' and (public._bank_halted() or c.suspended_at is not null) then raise exception 'bank: connections are halted' using errcode='42501'; end if;
  select code into v_code from banks where id=c.bank_id;
  insert into bank_secret_tickets(connection_id,purpose,kind,actor,revision) values (_conn,_purpose,_kind,auth.uid(),c.config_revision) returning id into t;
  return jsonb_build_object('ticket',t,'revision',c.config_revision,'environment',c.environment,'bank_code',v_code); end $$;

create or replace function public._bank_ticket_take(_ticket uuid, _purpose text) returns public.bank_secret_tickets language plpgsql security definer set search_path=public as $$
declare t bank_secret_tickets; begin
  update bank_secret_tickets set used_at=now() where id=_ticket and purpose=_purpose and used_at is null and expires_at > now() returning * into t;
  if t.id is null then raise exception 'bank: ticket invalid or expired' using errcode='42501'; end if;
  if not exists (select 1 from memberships m where m.org_id=(select org_id from bank_connections where id=t.connection_id) and m.user_id=t.actor and m.role='org_owner' and m.is_active)
     and not exists (select 1 from platform_admins p where p.user_id=t.actor) then raise exception 'not allowed' using errcode='42501'; end if;
  return t; end $$;

create or replace function public._bank_conn_secret_put(_ticket uuid, _value text, _meta jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare t bank_secret_tickets; v_vid uuid; v_ver int; v_org uuid; begin
  t := public._bank_ticket_take(_ticket,'secret');
  if _value is null or length(_value) < 1 or length(_value) > 20000 then raise exception 'bank: secret length is invalid' using errcode='22023'; end if;
  if _value ~ '[\x00-\x08\x0b\x0c\x0e-\x1f]' then raise exception 'bank: secret has control characters' using errcode='22023'; end if;
  v_org := public._bank_conn_org(t.connection_id);
  select vault_id into v_vid from bank_connection_secrets where connection_id=t.connection_id and kind=t.kind;
  if v_vid is null then
    v_vid := vault.create_secret(_value, format('bank_conn_%s_%s', replace(t.connection_id::text,'-',''), t.kind), 'Rikaz bank connection secret');
    insert into bank_connection_secrets(connection_id,kind,vault_id,set_by) values (t.connection_id,t.kind,v_vid,t.actor) returning version into v_ver;
  else
    perform vault.update_secret(v_vid, _value);
    update bank_connection_secrets set version=version+1, set_by=t.actor, set_at=now() where connection_id=t.connection_id and kind=t.kind returning version into v_ver;
  end if;
  if t.kind='certificate' then
    update bank_connections set cert_subject=left(_meta->>'subject',500), cert_issuer=left(_meta->>'issuer',500), cert_serial=left(_meta->>'serial',128),
      cert_fingerprint=_meta->>'fingerprint', cert_not_before=(_meta->>'not_before')::timestamptz, cert_expires_at=(_meta->>'not_after')::timestamptz::date where id=t.connection_id;
  elsif t.kind='notify_key' then
    update bank_connections set notify_key_source=coalesce(_meta->>'source','bank_issued'), notify_token=coalesce(notify_token, gen_random_uuid()) where id=t.connection_id;
  end if;
  insert into bank_events(org_id,entity,entity_id,action,after_data,actor) values (v_org,'bank_connection_secrets',t.connection_id,'secret_set',jsonb_build_object('kind',t.kind,'version',v_ver),t.actor);
  perform public._bank_conn_bump(t.connection_id);
  return jsonb_build_object('kind',t.kind,'version',v_ver); end $$;

create or replace function public.bank_connection_secret_clear(_conn uuid, _kind text) returns void language plpgsql security definer set search_path=public as $$
declare v_org uuid := public._bank_conn_org(_conn); v_vid uuid; begin
  perform public._bank_owner_guard(v_org);
  delete from bank_connection_secrets where connection_id=_conn and kind=_kind returning vault_id into v_vid;
  if v_vid is null then return; end if;
  delete from vault.secrets where id=v_vid;
  if _kind='certificate' then update bank_connections set cert_subject=null,cert_issuer=null,cert_serial=null,cert_fingerprint=null,cert_not_before=null,cert_expires_at=null where id=_conn; end if;
  if _kind='notify_key' then update bank_connections set notify_key_source=null where id=_conn; end if;
  insert into bank_events(org_id,entity,entity_id,action,after_data) values (v_org,'bank_connection_secrets',_conn,'secret_clear',jsonb_build_object('kind',_kind));
  perform public._bank_conn_bump(_conn); end $$;

create or replace function public._bank_conn_runtime(_ticket uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare t bank_secret_tickets; c bank_connections; v_code text; begin
  t := public._bank_ticket_take(_ticket,'test');
  if public._bank_halted() then raise exception 'bank: connections are halted' using errcode='42501'; end if;
  select * into c from bank_connections where id=t.connection_id;
  select code into v_code from banks where id=c.bank_id;
  return jsonb_build_object('connection_id',c.id,'org_id',c.org_id,'bank_code',v_code,'kind',c.kind,'environment',c.environment,'auth_method',c.auth_method,'mtls_required',c.mtls_required,
    'api_url',c.api_url,'token_url',c.token_url,'sftp_host',c.sftp_host,'sftp_port',c.sftp_port,'sftp_path',c.sftp_path,'scopes',c.scopes,'cert_expires_at',c.cert_expires_at,
    'revision',c.config_revision,'ticket_revision',t.revision,'actor',t.actor,'missing',to_jsonb(public._bank_conn_missing(c)),
    'secrets',(select coalesce(jsonb_object_agg(s.kind, d.decrypted_secret),'{}') from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id)); end $$;

create or replace function public._bank_conn_test_record(_conn uuid, _revision int, _ok boolean, _code text, _actor uuid) returns boolean language plpgsql security definer set search_path=public as $$
declare v_org uuid := public._bank_conn_org(_conn); begin
  perform set_config('rikaz.bank_action','connection_test',true);
  update bank_connections set tested_revision=_revision, last_test_ok=_ok, last_test_code=left(_code,80), last_test_at=now(), last_attempt_at=now(),
    last_success_at=case when _ok then now() else last_success_at end, last_error_code=case when _ok then null else left(_code,80) end
    where id=_conn and config_revision=_revision;
  if not found then return false; end if;
  insert into bank_events(org_id,entity,entity_id,action,after_data,actor,error_code) values (v_org,'bank_connections',_conn,'connection_test',jsonb_build_object('ok',_ok,'revision',_revision),_actor,case when _ok then null else left(_code,80) end);
  return true; end $$;

create or replace function public.bank_connection_set_enabled(_conn uuid, _on boolean) returns void language plpgsql security definer set search_path=public as $$
begin perform public._bank_owner_guard(public._bank_conn_org(_conn));
  perform set_config('rikaz.bank_action', case when _on then 'connection_enable' else 'connection_disable' end, true);
  update bank_connections set enabled=_on where id=_conn; end $$;

create or replace function public.bank_connection_suspend(_conn uuid, _on boolean, _reason text default null) returns void language plpgsql security definer set search_path=public as $$
begin perform public._bank_owner_guard(public._bank_conn_org(_conn));
  if _on and length(trim(coalesce(_reason,''))) < 3 then raise exception 'bank: a suspension reason is required' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action', case when _on then 'connection_suspend' else 'connection_resume' end, true);
  update bank_connections set suspended_at=case when _on then now() end, suspended_reason=case when _on then left(trim(_reason),300) end, enabled=false where id=_conn; end $$;

create or replace function public.bank_platform_halt(_on boolean) returns void language plpgsql security definer set search_path=public as $$
begin if not public.is_platform_admin() then raise exception 'not allowed' using errcode='42501'; end if;
  insert into bank_runtime(key,value,updated_by) values ('connections_halted', to_jsonb(_on), auth.uid())
    on conflict (key) do update set value=excluded.value, updated_at=now(), updated_by=excluded.updated_by;
  if _on then perform set_config('rikaz.bank_action','platform_halt',true); update bank_connections set enabled=false where enabled; end if;
  insert into bank_events(entity,action,after_data) values ('bank_runtime', case when _on then 'platform_halt' else 'platform_resume' end, jsonb_build_object('halted',_on)); end $$;

create or replace function public._bank_notify_lookup(_token uuid) returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('connection_id',c.id,'org_id',c.org_id,'bank_code',b.code,'environment',c.environment,
   'inbound',(select coalesce(jsonb_agg(i.cidr::text),'[]') from bank_connection_ips i where i.connection_id=c.id and i.direction='inbound'),
   'key',(select d.decrypted_secret from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id and s.kind='notify_key'))
 from bank_connections c join banks b on b.id=c.bank_id join organizations o on o.id=c.org_id and o.is_active
 where c.notify_token=_token and c.notify_enabled and c.suspended_at is null and not public._bank_halted() $$;

create or replace function public._bank_notify_record(_conn uuid, _delivery text, _sha text, _bytes int, _ip inet, _txns int) returns text language plpgsql security definer set search_path=public as $$
declare v_id bigint; begin
  insert into bank_notification_deliveries(connection_id,delivery_id,payload_sha256,body_bytes,source_ip,txn_count) values (_conn,_delivery,_sha,_bytes,_ip,coalesce(_txns,0))
    on conflict (connection_id,delivery_id) do nothing returning id into v_id;
  if v_id is null then return 'duplicate'; end if;
  insert into bank_events(org_id,entity,entity_id,action,after_data) values (public._bank_conn_org(_conn),'bank_notification_deliveries',_conn,'notification_received',jsonb_build_object('delivery',v_id,'txns',coalesce(_txns,0)));
  return 'accepted'; end $$;

revoke all on function public._bank_production_allowed(), public._bank_halted(), public._bank_conn_required(public.bank_connections), public._bank_conn_missing(public.bank_connections),
  public._bank_conn_bump(uuid), public._bank_conn_org(uuid), public._bank_ip_ok(cidr), public._bank_ticket_take(uuid,text), public._bank_conn_secret_put(uuid,text,jsonb),
  public._bank_conn_runtime(uuid), public._bank_conn_test_record(uuid,int,boolean,text,uuid), public._bank_notify_lookup(uuid), public._bank_notify_record(uuid,text,text,int,inet,int) from public, anon, authenticated;
grant execute on function public._bank_conn_secret_put(uuid,text,jsonb), public._bank_conn_runtime(uuid), public._bank_conn_test_record(uuid,int,boolean,text,uuid),
  public._bank_notify_lookup(uuid), public._bank_notify_record(uuid,text,text,int,inet,int), public._bank_production_allowed(), public._bank_halted() to service_role;
revoke all on function public.bank_connection_ticket(uuid,text,text), public.bank_connection_secret_clear(uuid,text), public.bank_connection_set_enabled(uuid,boolean),
  public.bank_connection_suspend(uuid,boolean,text), public.bank_platform_halt(boolean) from public, anon;
grant execute on function public.bank_connection_ticket(uuid,text,text), public.bank_connection_secret_clear(uuid,text), public.bank_connection_set_enabled(uuid,boolean),
  public.bank_connection_suspend(uuid,boolean,text), public.bank_platform_halt(boolean) to authenticated;
