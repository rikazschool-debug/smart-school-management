-- SNB ISD 7269 test configuration and staged certificate lifecycle.
-- No data rewrite, bank endpoint, real activation flag, worker role grant or financial gate change.
ALTER TABLE public.bank_connections ADD COLUMN protocol_config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(protocol_config)='object' AND octet_length(protocol_config::text)<=12000);
ALTER TABLE public.bank_connections DROP CONSTRAINT bank_connections_auth_method_check;
ALTER TABLE public.bank_connections ADD CONSTRAINT bank_connections_auth_method_check CHECK(auth_method IN ('oauth2_client_credentials','api_key','hmac_signature','basic','sftp_key','file_only','snb_rsa_mtls'));
ALTER TABLE public.bank_connection_secrets ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.bank_connection_secrets DROP CONSTRAINT bank_connection_secrets_kind_check;
ALTER TABLE public.bank_connection_secrets ADD CONSTRAINT bank_connection_secrets_kind_check CHECK(kind IN ('client_id','client_secret','api_key','hmac_key','basic_password','sftp_key','certificate','private_key','ca_bundle','notify_key','signing_certificate','signing_private_key','bank_client_certificate','transport_key'));

CREATE TABLE public.bank_certificate_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), connection_id uuid NOT NULL REFERENCES public.bank_connections(id),
 purpose text NOT NULL CHECK(purpose IN ('mtls','signing')), vault_id uuid NOT NULL UNIQUE,
 csr text NOT NULL CHECK(length(csr) BETWEEN 100 AND 10000), subject jsonb NOT NULL, created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), installed_at timestamptz, cancelled_at timestamptz,
 CHECK(NOT(installed_at IS NOT NULL AND cancelled_at IS NOT NULL)));
CREATE UNIQUE INDEX bank_certificate_request_pending ON public.bank_certificate_requests(connection_id,purpose) WHERE installed_at IS NULL AND cancelled_at IS NULL;
ALTER TABLE public.bank_certificate_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bank_certificate_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.bank_certificate_requests TO service_role;

CREATE FUNCTION public._bank_prepare_transport(_conn uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v uuid; BEGIN
 PERFORM 1 FROM bank_connections WHERE id=_conn AND environment='test' AND protocol_config<>'{}'::jsonb FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM bank_connection_secrets WHERE connection_id=_conn AND kind='transport_key') THEN RETURN; END IF;
 v:=vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'bank_transport_'||replace(_conn::text,'-',''),'Internal bank transport authentication');
 INSERT INTO bank_connection_secrets(connection_id,kind,vault_id) VALUES(_conn,'transport_key',v);
END $$;
REVOKE ALL ON FUNCTION public._bank_prepare_transport(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public._bank_snb_profile_valid(p jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE k text; d integer;
BEGIN
 IF p='{}'::jsonb THEN RETURN true; END IF;
 IF jsonb_typeof(p)<>'object' OR p->>'profile'<>'snb-isd-7269' OR p->>'transport' NOT IN ('simulator','bank-uat') THEN RETURN false; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p))<>24 THEN RETURN false; END IF;
 FOR k IN SELECT jsonb_object_keys(p) LOOP
  IF k NOT IN ('profile','transport','corporateId','service','identifier','schema','signingPart','padding','pssSaltLength','maxDays','probeFrom','probeTo','sender','receiver','ackSender','ackReceiver','notificationIdentity','statementIdentity','statementReversalOriginal','reversalField','specificationConfirmed','signingVectorConfirmed','identityConfirmed','notificationMtlsConfirmed') THEN RETURN false; END IF;
 END LOOP;
 FOR k IN SELECT unnest(ARRAY['corporateId','sender','receiver','ackSender','ackReceiver']) LOOP
  IF jsonb_typeof(p->k)<>'string' OR length(p->>k) NOT BETWEEN 0 AND (CASE WHEN k='corporateId' THEN 14 ELSE 128 END) OR (p->>k)~'[\x00-\x1f]' THEN RETURN false; END IF;
 END LOOP;
 IF p->>'service' NOT IN ('MT940','MT942') OR p->>'schema' NOT IN ('isd-table','isd-mt942-sample') OR p->>'signingPart' NOT IN ('root-value','root-member') OR p->>'padding' NOT IN ('RSASSA-PKCS1-v1_5','RSA-PSS') THEN RETURN false; END IF;
 IF jsonb_typeof(p->'identifier')<>'string' OR length(p->>'identifier')>20 OR (p->>'schema'='isd-mt942-sample' AND p->>'service'<>'MT942') THEN RETURN false; END IF;
 IF p->>'notificationIdentity' NOT IN ('TransactionReference','UTIReferenceNo','CorpRefNumber','UniqueRefNo') OR p->>'reversalField' NOT IN ('TransactionReference','UTIReferenceNo','CorpRefNumber','UniqueRefNo') OR p->>'statementIdentity' NOT IN ('bankReference','customerReference') OR p->>'statementReversalOriginal' NOT IN ('bankReference','customerReference') OR p->>'statementReversalOriginal'=p->>'statementIdentity' THEN RETURN false; END IF;
 FOR k IN SELECT unnest(ARRAY['specificationConfirmed','signingVectorConfirmed','identityConfirmed','notificationMtlsConfirmed']) LOOP IF jsonb_typeof(p->k)<>'boolean' THEN RETURN false; END IF; END LOOP;
 IF (p->>'maxDays')!~'^[0-9]+$' OR (p->>'maxDays')::integer NOT BETWEEN 1 AND 93 OR (p->>'pssSaltLength')!~'^[0-9]+$' OR (p->>'pssSaltLength')::integer NOT BETWEEN 0 AND 64 THEN RETURN false; END IF;
 IF (p->>'probeFrom')!~'^\d{4}-\d{2}-\d{2}$' OR (p->>'probeTo')!~'^\d{4}-\d{2}-\d{2}$' THEN RETURN false; END IF;
 d:=(p->>'probeTo')::date-(p->>'probeFrom')::date+1; RETURN d BETWEEN 1 AND (p->>'maxDays')::integer;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION public._bank_snb_profile_valid(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._bank_snb_profile_valid(jsonb) TO service_role;


create or replace function public.bank_connection_save(_org uuid, _p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid := (_p->>'id')::uuid; v_bank uuid := (_p->>'bank_id')::uuid; acc uuid; ip jsonb; v_c cidr; v_previous_revision integer; v_kind text := coalesce(_p->>'kind','api');
  v_auth text := coalesce(_p->>'auth_method', case v_kind when 'sftp' then 'sftp_key' when 'file' then 'file_only' else 'oauth2_client_credentials' end); begin
  perform public._bank_owner_guard(_org); SELECT config_revision INTO v_previous_revision FROM bank_connections WHERE id=v_id AND org_id=_org FOR UPDATE;
  if not exists (select 1 from banks where id=v_bank and (org_id is null or org_id=_org)) then raise exception 'bank: bank not available' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','connection_save',true);
  if v_id is null then
    insert into bank_connections(bank_id,org_id,name,kind,environment,auth_method,mtls_required,api_url,token_url,sftp_host,sftp_port,sftp_path,scopes,notify_enabled,mtls_status,ip_allowlist_status)
    values (v_bank,_org,trim(_p->>'name'),v_kind,coalesce(_p->>'environment','test'),v_auth,coalesce((_p->>'mtls_required')::boolean,false),
      nullif(_p->>'api_url',''),nullif(_p->>'token_url',''),nullif(_p->>'sftp_host',''),nullif(_p->>'sftp_port','')::int,nullif(_p->>'sftp_path',''),nullif(_p->>'scopes',''),
      coalesce((_p->>'notify_enabled')::boolean,false),coalesce(_p->>'mtls_status','awaiting_bank'),coalesce(_p->>'ip_allowlist_status','awaiting_bank')) returning id into v_id;
  else
    if _p ? 'environment' and exists (select 1 from bank_connections where id=v_id and org_id=_org and environment is distinct from _p->>'environment') then
      raise exception 'bank: a connection keeps its bank, group and environment' using errcode='42501'; end if;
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

  IF _p ? 'protocol_config' THEN
    IF NOT public._bank_snb_profile_valid(_p->'protocol_config') THEN RAISE EXCEPTION 'bank: invalid SNB profile' USING errcode='22023'; END IF;
    IF _p->'protocol_config'<>'{}'::jsonb AND NOT EXISTS(SELECT 1 FROM banks WHERE id=v_bank AND code IN ('SNB','MOCK')) THEN RAISE EXCEPTION 'bank: profile bank mismatch' USING errcode='42501'; END IF;
    UPDATE bank_connections SET protocol_config=_p->'protocol_config',notify_token=CASE WHEN _p->'protocol_config'<>'{}'::jsonb THEN coalesce(notify_token,gen_random_uuid()) ELSE notify_token END WHERE id=v_id;
  END IF;
  PERFORM _bank_prepare_transport(v_id);
  IF v_previous_revision IS NOT NULL AND EXISTS(SELECT 1 FROM bank_connections WHERE id=v_id AND config_revision=v_previous_revision) THEN PERFORM _bank_conn_bump(v_id); END IF;
  return v_id; end $$;

create or replace function public._bank_conn_required(c public.bank_connections) returns text[] language sql stable set search_path=public as $$
 select CASE WHEN c.auth_method='snb_rsa_mtls' THEN ARRAY['api_url','secret:client_id','secret:client_secret','secret:certificate','secret:private_key','secret:ca_bundle','secret:signing_certificate','secret:signing_private_key','secret:transport_key'] || CASE WHEN c.notify_enabled THEN ARRAY['secret:bank_client_certificate'] ELSE '{}'::text[] END ELSE array_remove(array[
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
   case when c.notify_enabled then 'secret:notify_key' end], null) END $$;

create or replace function public._bank_conn_missing(c public.bank_connections) returns text[] language sql stable security definer set search_path=public as $$
 select coalesce((select array_agg(r) from unnest(public._bank_conn_required(c)) r where not (case
     when r='api_url' then c.api_url is not null
     when r='token_url' then c.token_url is not null
     when r='sftp_host' then c.sftp_host is not null
     else exists (select 1 from bank_connection_secrets s where s.connection_id=c.id and s.kind=substr(r,8)) end)), '{}'::text[])
  || case when c.mtls_required and c.cert_expires_at is not null and c.cert_expires_at < current_date then array['certificate_expired'] else '{}'::text[] end
 || CASE WHEN c.auth_method='snb_rsa_mtls' AND (NOT _bank_snb_profile_valid(c.protocol_config) OR c.protocol_config='{}'::jsonb) THEN ARRAY['snb_profile'] ELSE '{}'::text[] END
 || CASE WHEN c.auth_method='snb_rsa_mtls' AND (EXISTS(SELECT 1 FROM unnest(ARRAY['specificationConfirmed','signingVectorConfirmed','identityConfirmed','notificationMtlsConfirmed'])k WHERE c.protocol_config->>k IS DISTINCT FROM 'true') OR EXISTS(SELECT 1 FROM unnest(ARRAY['corporateId','sender','receiver','ackSender','ackReceiver'])k WHERE coalesce(btrim(c.protocol_config->>k),'')='') OR (c.protocol_config->>'service'='MT940' AND coalesce(btrim(c.protocol_config->>'identifier'),'')='')) THEN ARRAY['snb_evidence'] ELSE '{}'::text[] END
 || CASE WHEN c.auth_method='snb_rsa_mtls' AND NOT EXISTS(SELECT 1 FROM bank_connection_accounts a WHERE a.connection_id=c.id) THEN ARRAY['snb_accounts'] ELSE '{}'::text[] END
 || CASE WHEN c.auth_method='snb_rsa_mtls' AND c.notify_enabled AND NOT EXISTS(SELECT 1 FROM bank_connection_ips i WHERE i.connection_id=c.id AND i.direction='inbound') THEN ARRAY['snb_inbound_ips'] ELSE '{}'::text[] END $$;

create or replace function public._bank_connection_lock_trg() returns trigger language plpgsql security definer set search_path=public as $$
declare v_code text; v_missing text[]; begin
  select code into v_code from banks where id=new.bank_id;
  if new.environment='production' and not public._bank_production_allowed() then
    raise exception 'bank: production connections are configured only on the production server' using errcode='42501'; end if;
  if tg_op='UPDATE' then
    if (old.bank_id, old.org_id, old.environment) is distinct from (new.bank_id, new.org_id, new.environment) then
      raise exception 'bank: a connection keeps its bank, group and environment' using errcode='42501'; end if;
    if row(old.kind, old.auth_method, old.mtls_required, old.api_url, old.token_url, old.sftp_host, old.sftp_port, old.sftp_path, old.scopes, old.notify_enabled,old.protocol_config)
       is distinct from row(new.kind, new.auth_method, new.mtls_required, new.api_url, new.token_url, new.sftp_host, new.sftp_port, new.sftp_path, new.scopes, new.notify_enabled,new.protocol_config)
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
  IF new.protocol_config<>'{}'::jsonb AND (new.environment<>'test' OR new.kind<>'api' OR new.auth_method<>'snb_rsa_mtls' OR NOT new.mtls_required OR NOT public._bank_snb_profile_valid(new.protocol_config) OR v_code NOT IN ('SNB','MOCK') OR (v_code='MOCK' AND new.protocol_config->>'transport'<>'simulator')) THEN RAISE EXCEPTION 'bank: invalid SNB test connection' USING errcode='42501'; END IF;
  if new.enabled and coalesce(v_code, '') <> 'MOCK' AND NOT(v_code='SNB' AND new.environment='test' AND new.protocol_config->>'transport'='bank-uat' AND new.last_test_code='snb_uat_ok') then
    raise exception 'bank: activation needs the official bank adapter' using errcode='42501'; end if;
  return new; end $$;

create or replace function public._bank_conn_runtime(_ticket uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare t bank_secret_tickets; c bank_connections; v_code text; begin
  t := public._bank_ticket_take(_ticket,'test');
  if public._bank_halted() then raise exception 'bank: connections are halted' using errcode='42501'; end if;
  select * into c from bank_connections where id=t.connection_id; IF c.suspended_at IS NOT NULL OR c.config_revision<>t.revision THEN RAISE EXCEPTION 'bank: connection changed or suspended' USING errcode='42501'; END IF;
  select code into v_code from banks where id=c.bank_id;
  return jsonb_build_object('connection_id',c.id,'org_id',c.org_id,'bank_code',v_code,'kind',c.kind,'environment',c.environment,'auth_method',c.auth_method,'mtls_required',c.mtls_required,
    'api_url',c.api_url,'token_url',c.token_url,'sftp_host',c.sftp_host,'sftp_port',c.sftp_port,'sftp_path',c.sftp_path,'scopes',c.scopes,'cert_expires_at',c.cert_expires_at,
    'notify_token',c.notify_token,'protocol_config',c.protocol_config,'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('accountNumber',public._bank_dec(ba.account_number_enc,ba.key_version),'iban',ba.iban,'currency',ba.currency)),'[]'::jsonb) FROM bank_connection_accounts ca JOIN bank_accounts ba ON ba.id=ca.account_id WHERE ca.connection_id=c.id AND ba.is_active AND ba.org_id=c.org_id AND ba.bank_id=c.bank_id),'revision',c.config_revision,'ticket_revision',t.revision,'actor',t.actor,'missing',to_jsonb(public._bank_conn_missing(c)),
    'secrets',(select coalesce(jsonb_object_agg(s.kind, d.decrypted_secret),'{}') from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id)); end $$;

create or replace function public._bank_sync_runtime(_job uuid,_lease uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; c bank_connections; a bank_accounts; code text; begin
 select * into j from bank_sync_jobs where id=_job and lease_token=_lease and state='running' and lease_until>now();
 if j.id is null then raise exception 'bank_sync:lease_lost' using errcode='55000'; end if;
 select * into c from bank_connections where id=j.connection_id; select * into a from bank_accounts where id=j.account_id;
 if not _bank_sync_allowed(c.id,a.id,j.environment) or c.config_revision<>j.config_revision then raise exception 'bank_sync:paused' using errcode='55000'; end if;
 select b.code into code from banks b where b.id=c.bank_id;
 return jsonb_build_object('job',to_jsonb(j),'iban',a.iban,'bank_code',code,'currency',a.currency,
 'runtime',jsonb_build_object('connectionId',c.id,'bankCode',code,'kind',c.kind,'environment',c.environment,'authMethod',c.auth_method,'mtlsRequired',c.mtls_required,
 'protocolConfig',c.protocol_config,'configRevision',c.config_revision,'notifyToken',c.notify_token,'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('accountNumber',public._bank_dec(ba.account_number_enc,ba.key_version),'iban',ba.iban,'currency',ba.currency)),'[]'::jsonb) FROM bank_connection_accounts ca JOIN bank_accounts ba ON ba.id=ca.account_id WHERE ca.connection_id=c.id AND ba.is_active AND ba.org_id=c.org_id AND ba.bank_id=c.bank_id),'apiUrl',c.api_url,'tokenUrl',c.token_url,'sftpHost',c.sftp_host,'sftpPort',c.sftp_port,'scopes',c.scopes,'certExpiresAt',c.cert_expires_at,'missing',to_jsonb(_bank_conn_missing(c)),
 'secrets',(select coalesce(jsonb_object_agg(s.kind,d.decrypted_secret),'{}') from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id)),
 'fixture',case when code='MOCK' and j.environment='test' and a.is_synthetic then (select to_jsonb(f)-'connection_id'-'account_id' from bank_sync_mock_fixtures f where f.connection_id=c.id and f.account_id=a.id) end);
end $$;

create or replace function public._bank_notify_lookup(_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
 select jsonb_build_object('connection_id',c.id,'bank_code',b.code,'environment',c.environment,
   'notificationEnabled',c.notify_enabled,'controlPaused',c.suspended_at IS NOT NULL OR public._bank_halted(),'paused', c.suspended_at is not null or public._bank_halted() or (c.protocol_config<>'{}'::jsonb and not c.enabled), 'runtime', CASE WHEN c.protocol_config<>'{}'::jsonb THEN jsonb_build_object('connectionId',c.id,'bankCode',b.code,'kind',c.kind,'environment',c.environment,'authMethod',c.auth_method,'mtlsRequired',c.mtls_required,'apiUrl',c.api_url,'tokenUrl',c.token_url,'sftpHost',c.sftp_host,'sftpPort',c.sftp_port,'scopes',c.scopes,'certExpiresAt',c.cert_expires_at,'missing',to_jsonb(_bank_conn_missing(c)),'protocolConfig',c.protocol_config,'configRevision',c.config_revision,'notifyToken',c.notify_token,'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('accountNumber',public._bank_dec(ba.account_number_enc,ba.key_version),'iban',ba.iban,'currency',ba.currency)),'[]'::jsonb) FROM bank_connection_accounts ca JOIN bank_accounts ba ON ba.id=ca.account_id WHERE ca.connection_id=c.id AND ba.is_active AND ba.org_id=c.org_id AND ba.bank_id=c.bank_id),'secrets',(select coalesce(jsonb_object_agg(s.kind,d.decrypted_secret),'{}') from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id)) END,
   'inbound',(select coalesce(jsonb_agg(i.cidr::text),'[]') from bank_connection_ips i where i.connection_id=c.id and i.direction='inbound'),
   'key',CASE WHEN c.protocol_config<>'{}'::jsonb THEN 'mtls' ELSE (select d.decrypted_secret from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id and s.kind='notify_key') END)
 from bank_connections c join banks b on b.id=c.bank_id join organizations o on o.id=c.org_id and o.is_active
 where c.notify_token=_token and (c.notify_enabled OR c.protocol_config<>'{}'::jsonb) $$;

create or replace function public._bank_notify_ingest(_conn uuid, _delivery text, _sha text, _bytes integer, _ip inet, _txns jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c bank_connections; d bank_notification_deliveries; t jsonb; acc bank_accounts; n int; v_code text; v_iban text; v_num text; v_dir text; v_rev uuid; p jsonb; j jsonb;
  n_new int:=0; n_dup int:=0; n_review int:=0; n_rev int:=0; ids jsonb:='[]'; res jsonb; v_id bigint; begin
  if _txns is null or jsonb_typeof(_txns)<>'array' or jsonb_array_length(_txns)>500 then raise exception 'bank_notify:invalid_payload' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('bank-notify:'||_conn||':'||_delivery,0));
  select * into c from bank_connections where id=_conn for share;
  if c.id is null or not c.notify_enabled or not exists(select 1 from organizations o where o.id=c.org_id and o.is_active) then raise exception 'bank_notify:connection_refused' using errcode='42501'; end if;
  if c.suspended_at is not null or public._bank_halted() or (c.protocol_config<>'{}'::jsonb and not c.enabled) then raise exception 'bank_notify:paused' using errcode='55000'; end if;
  select * into d from bank_notification_deliveries where connection_id=_conn and delivery_id=_delivery;
  if d.id is not null then
    if d.payload_sha256<>_sha then raise exception 'bank_notify:delivery_conflict' using errcode='22023'; end if;
    return d.result||jsonb_build_object('status','duplicate','delivery',d.id);
  end if;
  select code into v_code from banks where id=c.bank_id;
  for t in select value from jsonb_array_elements(_txns) loop
    IF c.protocol_config<>'{}'::jsonb AND coalesce(t->>'_connection_revision','')<>c.config_revision::text THEN RAISE EXCEPTION 'bank_notify:paused' USING errcode='55000'; END IF;
    if jsonb_typeof(t)<>'object' then raise exception 'bank_notify:invalid_payload' using errcode='22023'; end if;
    v_iban:=public._bank_norm(t#>>'{account,iban}'); v_num:=nullif(btrim(coalesce(t#>>'{account,account_number}','')),'');
    if v_iban is null and v_num is null then raise exception 'bank_notify:account_missing' using errcode='22023'; end if;
    select count(*) into n from bank_accounts a where a.org_id=c.org_id and a.bank_id=c.bank_id and a.is_active AND (c.protocol_config='{}'::jsonb OR EXISTS(SELECT 1 FROM bank_connection_accounts ca WHERE ca.connection_id=c.id AND ca.account_id=a.id)) and (v_code<>'MOCK' or a.is_synthetic)
      and ((v_iban is not null and a.iban=v_iban) or (v_num is not null and a.account_number_hmac=public._bank_hmac(v_num)));
    if n<>1 then raise exception 'bank_notify:account_unknown' using errcode='42501'; end if;
    select a.* into acc from bank_accounts a where a.org_id=c.org_id and a.bank_id=c.bank_id and a.is_active AND (c.protocol_config='{}'::jsonb OR EXISTS(SELECT 1 FROM bank_connection_accounts ca WHERE ca.connection_id=c.id AND ca.account_id=a.id)) and (v_code<>'MOCK' or a.is_synthetic)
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
    p:=(t-'_connection_revision'-'account'-'reversal_of_bank_txn_id'-'source'-'source_key'-'import_id'-'needs_review'-'raw'-'payer_account'-'payer_iban')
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

create or replace function public._bank_sync_allowed(_conn uuid,_account uuid,_environment text) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from bank_connections c join bank_connection_accounts ca on ca.connection_id=c.id join bank_accounts a on a.id=ca.account_id
 join organizations o on o.id=c.org_id join schools s on s.id=a.school_id join banks b on b.id=c.bank_id
 where c.id=_conn and a.id=_account and c.environment=_environment and c.org_id=a.org_id and c.bank_id=a.bank_id
 and c.enabled and c.suspended_at is null and c.status='active' and c.tested_revision=c.config_revision and c.last_test_ok
 and cardinality(_bank_conn_missing(c))=0 and a.is_active and o.is_active and s.is_active
 and (_environment<>'test' or ((b.code='MOCK' and a.is_synthetic) OR (b.code='SNB' AND c.protocol_config->>'transport'='bank-uat' AND c.last_test_code='snb_uat_ok'))) and not _bank_halted())
$$;

create or replace function public.bank_connection_ticket(_conn uuid, _purpose text, _kind text default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare c bank_connections; t uuid; v_code text; begin
  select * into c from bank_connections where id=_conn;
  if c.id is null then raise exception 'not allowed' using errcode='42501'; end if;
  perform public._bank_owner_guard(c.org_id);
  if _purpose not in ('secret','test') then raise exception 'bank: invalid ticket purpose' using errcode='22023'; end if;
  if _purpose='secret' and coalesce(_kind,'') not in ('client_id','client_secret','api_key','hmac_key','basic_password','sftp_key','certificate','private_key','ca_bundle','notify_key','signing_certificate','signing_private_key','bank_client_certificate') then
    raise exception 'bank: invalid secret kind' using errcode='22023'; end if;
  if _purpose='test' and (public._bank_halted() or c.suspended_at is not null) then raise exception 'bank: connections are halted' using errcode='42501'; end if;
  select code into v_code from banks where id=c.bank_id;
  IF _purpose='secret' AND _kind IN ('private_key','signing_private_key') AND (SELECT count(*) FROM bank_secret_tickets WHERE connection_id=_conn AND purpose='secret' AND kind IN ('private_key','signing_private_key') AND created_at>now()-interval '1 hour')>=12 THEN RAISE EXCEPTION 'bank: CSR rate limited' USING errcode='53400'; END IF;
  insert into bank_secret_tickets(connection_id,purpose,kind,actor,revision) values (_conn,_purpose,_kind,auth.uid(),c.config_revision) returning id into t;
  return jsonb_build_object('ticket',t,'revision',c.config_revision,'environment',c.environment,'bank_code',v_code); end $$;

create or replace function public.bank_connections_list(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return jsonb_build_object('production_allowed', public._bank_production_allowed(), 'halted', public._bank_halted(), 'can_halt', public.is_platform_admin(),
   'connections', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'bank_id',c.bank_id,'bank_name',b.name_ar,'bank_code',b.code,'name',c.name,'kind',c.kind,'environment',c.environment,
    'status',c.status,'enabled',c.enabled,'auth_method',c.auth_method,'mtls_required',c.mtls_required,'api_url',c.api_url,'token_url',c.token_url,'sftp_host',c.sftp_host,'sftp_port',c.sftp_port,
    'protocol_config',c.protocol_config,'sftp_path',c.sftp_path,'scopes',c.scopes,'notify_enabled',c.notify_enabled,'notify_token',c.notify_token,'notify_key_source',c.notify_key_source,
    'cert_subject',c.cert_subject,'cert_issuer',c.cert_issuer,'cert_serial',c.cert_serial,'cert_fingerprint',c.cert_fingerprint,'cert_not_before',c.cert_not_before,'cert_expires_at',c.cert_expires_at,
    'mtls_status',c.mtls_status,'ip_allowlist_status',c.ip_allowlist_status,'config_revision',c.config_revision,'tested_revision',c.tested_revision,
    'last_test_at',c.last_test_at,'last_test_ok',c.last_test_ok,'last_test_code',c.last_test_code,'last_attempt_at',c.last_attempt_at,'last_success_at',c.last_success_at,'last_error_code',c.last_error_code,
    'suspended_at',c.suspended_at,'suspended_reason',c.suspended_reason,
    'required',to_jsonb(public._bank_conn_required(c)),'missing',to_jsonb(public._bank_conn_missing(c)),
    'secrets',(select coalesce(jsonb_agg(jsonb_build_object('kind',s.kind,'version',s.version,'set_at',s.set_at,'metadata',s.metadata) order by s.kind),'[]') from bank_connection_secrets s where s.connection_id=c.id),
    'ips',(select coalesce(jsonb_agg(jsonb_build_object('direction',i.direction,'cidr',i.cidr::text,'label',i.label) order by i.direction,i.cidr),'[]') from bank_connection_ips i where i.connection_id=c.id),
    'deliveries',(select count(*) from bank_notification_deliveries d where d.connection_id=c.id),
    'accounts',(select coalesce(jsonb_agg(ca.account_id),'[]') from bank_connection_accounts ca where ca.connection_id=c.id)) order by c.environment, b.code, c.created_at)
    from bank_connections c join banks b on b.id=c.bank_id where c.org_id=_org),'[]'::jsonb)); end $$;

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
  UPDATE bank_connection_secrets SET metadata=_meta WHERE connection_id=t.connection_id AND kind=t.kind;
  if t.kind='certificate' then
    update bank_connections set cert_subject=left(_meta->>'subject',500), cert_issuer=left(_meta->>'issuer',500), cert_serial=left(_meta->>'serial',128),
      cert_fingerprint=_meta->>'fingerprint', cert_not_before=(_meta->>'not_before')::timestamptz, cert_expires_at=(_meta->>'not_after')::timestamptz::date where id=t.connection_id;
  elsif t.kind='notify_key' then
    update bank_connections set notify_key_source=coalesce(_meta->>'source','bank_issued'), notify_token=coalesce(notify_token, gen_random_uuid()) where id=t.connection_id;
  end if;
  insert into bank_events(org_id,entity,entity_id,action,after_data,actor) values (v_org,'bank_connection_secrets',t.connection_id,'secret_set',jsonb_build_object('kind',t.kind,'version',v_ver),t.actor);
  perform public._bank_conn_bump(t.connection_id);
  return jsonb_build_object('kind',t.kind,'version',v_ver); end $$;


CREATE FUNCTION public.bank_certificate_requests_list(_conn uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM _bank_owner_guard(_bank_conn_org(_conn));
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'purpose',purpose,'csr',csr,'subject',subject,'created_at',created_at,'installed_at',installed_at,'cancelled_at',cancelled_at) ORDER BY created_at DESC),'[]') FROM bank_certificate_requests WHERE connection_id=_conn); END $$;

CREATE FUNCTION public._bank_conn_csr_store(_ticket uuid,_purpose text,_key text,_csr text,_subject jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t bank_secret_tickets; v uuid; id_new uuid; r bank_certificate_requests; c bank_connections;
BEGIN
 t:=_bank_ticket_take(_ticket,'secret');
 SELECT * INTO c FROM bank_connections WHERE id=t.connection_id FOR UPDATE;
 IF c.config_revision<>t.revision OR c.environment<>'test' OR _purpose NOT IN ('mtls','signing') OR t.kind IS DISTINCT FROM (CASE WHEN _purpose='mtls' THEN 'private_key' ELSE 'signing_private_key' END) OR length(_key) NOT BETWEEN 100 AND 20000 OR length(_csr) NOT BETWEEN 100 AND 10000 THEN RAISE EXCEPTION 'bank: CSR request refused' USING errcode='42501'; END IF;
 FOR r IN SELECT * FROM bank_certificate_requests WHERE connection_id=c.id AND purpose=_purpose AND installed_at IS NULL AND cancelled_at IS NULL FOR UPDATE LOOP
  DELETE FROM vault.secrets WHERE id=r.vault_id; UPDATE bank_certificate_requests SET cancelled_at=now() WHERE id=r.id;
 END LOOP;
 v:=vault.create_secret(_key,'bank_csr_'||replace(gen_random_uuid()::text,'-',''),'Pending bank CSR key');
 INSERT INTO bank_certificate_requests(connection_id,purpose,vault_id,csr,subject,created_by) VALUES(c.id,_purpose,v,_csr,_subject,t.actor) RETURNING id INTO id_new;
 INSERT INTO bank_events(org_id,entity,entity_id,action,actor,after_data) VALUES(c.org_id,'bank_connections',c.id,'csr_created',t.actor,jsonb_build_object('purpose',_purpose,'request',id_new));
 RETURN id_new;
END $$;

CREATE FUNCTION public._bank_conn_csr_pending(_ticket uuid,_request uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE t bank_secret_tickets; v text;
BEGIN
 SELECT * INTO t FROM bank_secret_tickets WHERE id=_ticket AND purpose='secret' AND used_at IS NULL AND expires_at>now();
 IF t.id IS NULL OR NOT EXISTS(SELECT 1 FROM bank_connections c WHERE c.id=t.connection_id AND c.config_revision=t.revision AND (EXISTS(SELECT 1 FROM memberships m WHERE m.org_id=c.org_id AND m.user_id=t.actor AND m.role='org_owner' AND m.is_active) OR EXISTS(SELECT 1 FROM platform_admins p WHERE p.user_id=t.actor))) THEN RAISE EXCEPTION 'bank: ticket invalid or expired' USING errcode='42501'; END IF;
 SELECT d.decrypted_secret INTO v FROM bank_certificate_requests r JOIN vault.decrypted_secrets d ON d.id=r.vault_id WHERE r.id=_request AND r.connection_id=t.connection_id AND r.installed_at IS NULL AND r.cancelled_at IS NULL AND t.kind=CASE WHEN r.purpose='mtls' THEN 'certificate' ELSE 'signing_certificate' END;
 IF v IS NULL THEN RAISE EXCEPTION 'bank: pending CSR not found' USING errcode='42501'; END IF; RETURN v;
END $$;

CREATE FUNCTION public._bank_conn_pair_install(_ticket uuid,_purpose text,_request uuid,_certificate text,_key text,_meta jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t bank_secret_tickets; c bank_connections; r bank_certificate_requests; k text; value_new text; v uuid;
BEGIN
 t:=_bank_ticket_take(_ticket,'secret'); SELECT * INTO c FROM bank_connections WHERE id=t.connection_id FOR UPDATE;
 IF c.config_revision<>t.revision OR c.environment<>'test' OR _purpose NOT IN ('mtls','signing') OR t.kind IS DISTINCT FROM (CASE WHEN _purpose='mtls' THEN 'certificate' ELSE 'signing_certificate' END) OR length(_certificate) NOT BETWEEN 100 AND 20000 OR length(_key) NOT BETWEEN 100 AND 20000 OR (_meta->>'not_after')::timestamptz<=now() THEN RAISE EXCEPTION 'bank: certificate install refused' USING errcode='42501'; END IF;
 IF _request IS NOT NULL THEN
  SELECT * INTO r FROM bank_certificate_requests WHERE id=_request AND connection_id=c.id AND purpose=_purpose AND installed_at IS NULL AND cancelled_at IS NULL FOR UPDATE;
  IF r.id IS NULL OR NOT EXISTS(SELECT 1 FROM vault.decrypted_secrets d WHERE d.id=r.vault_id AND d.decrypted_secret=_key) THEN RAISE EXCEPTION 'bank: pending CSR changed' USING errcode='42501'; END IF;
 END IF;
 FOREACH k IN ARRAY (CASE WHEN _purpose='mtls' THEN ARRAY['certificate','private_key'] ELSE ARRAY['signing_certificate','signing_private_key'] END) LOOP
  value_new:=CASE WHEN k IN ('certificate','signing_certificate') THEN _certificate ELSE _key END;
  SELECT vault_id INTO v FROM bank_connection_secrets WHERE connection_id=c.id AND kind=k;
  IF v IS NULL THEN v:=vault.create_secret(value_new,'bank_conn_'||replace(c.id::text,'-','')||'_'||k,'Bank connection secret'); INSERT INTO bank_connection_secrets(connection_id,kind,vault_id,set_by) VALUES(c.id,k,v,t.actor);
  ELSE PERFORM vault.update_secret(v,value_new); UPDATE bank_connection_secrets SET version=version+1,set_by=t.actor,set_at=now() WHERE connection_id=c.id AND kind=k; END IF;
  UPDATE bank_connection_secrets SET metadata=CASE WHEN k IN ('certificate','signing_certificate') THEN _meta ELSE '{}'::jsonb END WHERE connection_id=c.id AND kind=k;
 END LOOP;
 IF _purpose='mtls' THEN UPDATE bank_connections SET cert_subject=left(_meta->>'subject',500),cert_issuer=left(_meta->>'issuer',500),cert_serial=left(_meta->>'serial',128),cert_fingerprint=_meta->>'fingerprint',cert_not_before=(_meta->>'not_before')::timestamptz,cert_expires_at=(_meta->>'not_after')::timestamptz::date WHERE id=c.id; END IF;
 IF _request IS NOT NULL THEN UPDATE bank_certificate_requests SET installed_at=now() WHERE id=r.id; DELETE FROM vault.secrets WHERE id=r.vault_id; END IF;
 PERFORM _bank_conn_bump(c.id);
 INSERT INTO bank_events(org_id,entity,entity_id,action,actor,after_data) VALUES(c.org_id,'bank_connections',c.id,'certificate_installed',t.actor,jsonb_build_object('purpose',_purpose,'fingerprint',_meta->>'fingerprint','not_after',_meta->>'not_after'));
END $$;

REVOKE ALL ON FUNCTION public.bank_certificate_requests_list(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bank_certificate_requests_list(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public._bank_conn_csr_store(uuid,text,text,text,jsonb),public._bank_conn_csr_pending(uuid,uuid),public._bank_conn_pair_install(uuid,text,uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._bank_conn_csr_store(uuid,text,text,text,jsonb),public._bank_conn_csr_pending(uuid,uuid),public._bank_conn_pair_install(uuid,text,uuid,text,text,jsonb) TO service_role;


create or replace function public.bank_sync_request(_conn uuid,_account uuid,_from date,_to date) returns uuid language plpgsql security definer set search_path=public as $$
declare c bank_connections; j uuid; begin
 perform _bank_owner_guard(_bank_conn_org(_conn)); select * into c from bank_connections where id=_conn for share;
 if _from is null or _to is null or _to<_from or _to-_from>93 OR (c.protocol_config->>'profile'='snb-isd-7269' AND _to-_from+1>(c.protocol_config->>'maxDays')::integer) then raise exception 'bank_sync:invalid_window' using errcode='22023'; end if;
 if not _bank_sync_allowed(_conn,_account,c.environment) then raise exception 'bank_sync:connection_refused' using errcode='42501'; end if;
 insert into bank_sync_jobs(connection_id,account_id,org_id,environment,origin,actor,config_revision,from_date,to_date)
 values(_conn,_account,c.org_id,c.environment,'manual',auth.uid(),c.config_revision,_from,_to) on conflict do nothing returning id into j;
 if j is null then raise exception 'bank_sync:already_running' using errcode='55000'; end if;
 insert into bank_sync_events(job_id,org_id,action) values(j,c.org_id,'requested'); return j;
end $$;


CREATE FUNCTION public._bank_is_limited_worker() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname='rikaz_bank_worker' AND pg_has_role(session_user,r.oid,'MEMBER')) $$;
CREATE FUNCTION public._bank_worker_scope(_conn uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT NOT _bank_is_limited_worker() OR EXISTS(SELECT 1 FROM bank_connections c JOIN banks b ON b.id=c.bank_id WHERE c.id=_conn AND c.environment='test' AND b.code='SNB' AND c.protocol_config->>'profile'='snb-isd-7269' AND c.protocol_config->>'transport'='bank-uat') $$;
REVOKE ALL ON FUNCTION public._bank_is_limited_worker(),public._bank_worker_scope(uuid) FROM PUBLIC,anon,authenticated;


create or replace function public._bank_sync_claim(_environment text,_job uuid default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; token uuid:=gen_random_uuid(); begin
 if _environment<>'test' then return null; end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('bank-sync-global-stop',0));
 if _bank_halted() then return null; end if;
 select * into j from bank_sync_jobs where environment=_environment and (_job is null or id=_job) AND _bank_worker_scope(connection_id) AND (NOT _bank_is_limited_worker() OR EXISTS(SELECT 1 FROM bank_connections c WHERE c.id=connection_id AND c.config_revision=bank_sync_jobs.config_revision AND bank_sync_jobs.created_at>=c.last_test_at))
 and ((state in ('queued','retry') and next_attempt_at<=now()) or (state='running' and lease_until<=now()))
 order by created_at limit 1 for update skip locked;
 if j.id is null then return null; end if;
 if not _bank_sync_allowed(j.connection_id,j.account_id,j.environment) or exists(select 1 from bank_connections where id=j.connection_id and config_revision<>j.config_revision) then
 update bank_sync_jobs set state='paused',error_code='connection_paused',lease_token=null,lease_until=null where id=j.id;
 insert into bank_sync_events(job_id,org_id,action,code) values(j.id,j.org_id,'paused','connection_paused'); return null; end if;
 if j.attempt>=5 then
 update bank_sync_jobs set state='failed',error_code='attempts_exhausted',lease_token=null,lease_until=null where id=j.id;
 insert into bank_sync_events(job_id,org_id,action,code) values(j.id,j.org_id,'failed','attempts_exhausted');
 insert into bank_sync_alerts(connection_id,org_id,kind,code,dedupe_key) values(j.connection_id,j.org_id,'failure','attempts_exhausted',j.id||':exhausted') on conflict do nothing; return null; end if;
 update bank_sync_jobs set state='running',lease_token=token,lease_until=now()+interval '30 seconds',attempt=attempt+1,updated_at=now() where id=j.id returning * into j;
 insert into bank_sync_events(job_id,org_id,action,counts) values(j.id,j.org_id,'claimed',jsonb_build_object('attempt',j.attempt,'page',j.page_no));
 return to_jsonb(j);
end $$;

create or replace function public._bank_sync_commit(_job uuid,_lease uuid,_page integer,_txns jsonb,_next text) returns jsonb language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; c bank_connections; a bank_accounts; t jsonb; p jsonb; res jsonb; rev uuid; nn integer:=0; nd integer:=0; nr integer:=0; begin
 perform pg_advisory_xact_lock_shared(hashtextextended('bank-sync-global-stop',0));
 select * into j from bank_sync_jobs where id=_job;
 select * into c from bank_connections where id=j.connection_id for update;
 select * into j from bank_sync_jobs where id=_job for update;
 if j.state<>'running' or j.lease_token is distinct from _lease or j.lease_until<=now() or j.page_no<>_page then raise exception 'bank_sync:lease_lost' using errcode='55000'; end if;
 select * into a from bank_accounts where id=j.account_id for share;
 if not _bank_sync_allowed(c.id,a.id,j.environment) or c.config_revision<>j.config_revision then raise exception 'bank_sync:paused' using errcode='55000'; end if;
 if jsonb_typeof(_txns)<>'array' or jsonb_array_length(_txns)>500 or length(coalesce(_next,''))>4096 or (_next is not null and _next is not distinct from j.cursor) then raise exception 'bank_sync:invalid_payload' using errcode='22023'; end if;
 for t in select value from jsonb_array_elements(_txns) loop
 if jsonb_typeof(t)<>'object' or t#>>'{account,iban}' is distinct from a.iban or t->>'currency' is distinct from a.currency
 or coalesce(t->>'direction','') not in ('in','out','reversal','return') or coalesce(t->>'amount','')!~'^[0-9]{1,12}(\.[0-9]{1,2})?$' or (t->>'amount')::numeric<=0 then raise exception 'bank_sync:invalid_payload' using errcode='22023'; end if;
 rev:=null; if t->>'direction' in ('reversal','return') then select id into rev from bank_transactions where account_id=a.id and bank_txn_id=t->>'reversal_of_bank_txn_id' and direction in ('in','out');
 if rev is null then raise exception 'bank_sync:reversal_unknown' using errcode='22023'; end if; end if;
 p:=(t-'account'-'raw'-'source'-'source_key'-'reversal_of_bank_txn_id')||jsonb_build_object('source',case when EXISTS(SELECT 1 FROM banks b WHERE b.id=c.bank_id AND b.code='MOCK') then 'mock' else 'api' end,
 'source_key','sync:'||j.id||':'||j.page_no||':'||(nn+nd),'reversal_of',rev,'raw',jsonb_build_object('channel','sync','connection',c.id,'job',j.id,'page',j.page_no));
 res:=_bank_txn_ingest(a.id,p); if coalesce((res->>'duplicate')::boolean,false) then nd:=nd+1; else nn:=nn+1; end if;
 if coalesce((res->>'review')::boolean,false) or exists(select 1 from bank_transactions x where x.id=(res->>'id')::uuid and x.needs_review) then nr:=nr+1; end if;
 end loop;
 update bank_sync_jobs set cursor=_next,page_no=page_no+1,state=case when _next is null then 'completed' else 'queued' end,attempt=0,error_code=null,
 received=received+jsonb_array_length(_txns),created_count=created_count+nn,duplicate_count=duplicate_count+nd,review_count=review_count+nr,
 lease_token=null,lease_until=null,next_attempt_at=now(),updated_at=now() where id=j.id;
 insert into bank_sync_events(job_id,org_id,action,counts) values(j.id,j.org_id,case when _next is null then 'completed' else 'page_saved' end,jsonb_build_object('received',jsonb_array_length(_txns),'created',nn,'duplicates',nd,'review',nr,'page',j.page_no));
 perform set_config('rikaz.bank_action','sync_commit',true);
 update bank_connections set last_attempt_at=now(),last_success_at=case when _next is null then now() else last_success_at end,last_error_code=null where id=c.id;
 return jsonb_build_object('job',j.id,'state',case when _next is null then 'completed' else 'queued' end,'received',jsonb_array_length(_txns),'created',nn,'duplicates',nd,'review',nr);
end $$;

create or replace function public._bank_sync_tick(_environment text) returns integer language plpgsql security definer set search_path=public as $$
declare s record; a record; j uuid; n integer:=0; lo date; hi date; checkpoint date; previous_from date; max_days integer; today date:=(now() at time zone 'Asia/Riyadh')::date; begin
 if _environment not in ('test','production') then raise exception 'bank_sync:environment_refused'; end if;
 -- No production scheduler is activated by this task. Production remains fail-closed.
 if _environment='production' or _bank_halted() then return 0; end if;
 for s in select sc.*,c.org_id,c.environment,c.config_revision,c.protocol_config from bank_sync_schedules sc join bank_connections c on c.id=sc.connection_id
 where sc.enabled and sc.next_run_at<=now() and c.environment=_environment AND _bank_worker_scope(c.id) order by sc.next_run_at limit 100 for update of sc skip locked loop
 for a in select ca.account_id from bank_connection_accounts ca where ca.connection_id=s.connection_id loop
 if _bank_sync_allowed(s.connection_id,a.account_id,_environment) then
 select greatest(s.coverage_start,coalesce(max(to_date)-1,s.coverage_start)) into lo from bank_sync_jobs where connection_id=s.connection_id and account_id=a.account_id and environment=_environment and origin='scheduled' and state='completed' and config_revision=s.config_revision;
 
 IF s.protocol_config->>'profile'='snb-isd-7269' THEN
  max_days:=(s.protocol_config->>'maxDays')::integer;
  SELECT max(to_date) INTO checkpoint FROM bank_sync_jobs WHERE connection_id=s.connection_id AND account_id=a.account_id AND environment=_environment AND origin='scheduled' AND state='completed' AND config_revision=s.config_revision;
  IF checkpoint IS NULL THEN lo:=s.coverage_start;
  ELSIF checkpoint<today THEN lo:=greatest(s.coverage_start,checkpoint+CASE WHEN max_days=1 THEN 1 WHEN max_days=2 THEN 0 ELSE -1 END);
  ELSIF max_days=1 THEN
   SELECT from_date INTO previous_from FROM bank_sync_jobs WHERE connection_id=s.connection_id AND account_id=a.account_id AND environment=_environment AND origin='scheduled' AND state='completed' AND config_revision=s.config_revision ORDER BY updated_at DESC,id DESC LIMIT 1;
   lo:=greatest(s.coverage_start,CASE WHEN previous_from=today THEN today-1 ELSE today END);
  ELSE lo:=greatest(s.coverage_start,today-least(max_days-1,1)); END IF;
  lo:=least(today,lo); hi:=least(today,lo+max_days-1);
 ELSE hi:=least(today,lo+93); END IF;

 j:=null; insert into bank_sync_jobs(connection_id,account_id,org_id,environment,origin,config_revision,from_date,to_date)
 values(s.connection_id,a.account_id,s.org_id,_environment,'scheduled',s.config_revision,lo,hi) on conflict do nothing returning id into j;
 if j is not null then n:=n+1; insert into bank_sync_events(job_id,org_id,action) values(j,s.org_id,'scheduled'); end if;
 end if; end loop;
 update bank_sync_schedules set next_run_at=now()+make_interval(mins=>s.interval_minutes) where connection_id=s.connection_id;
 end loop;
 insert into bank_sync_alerts(connection_id,org_id,kind,code,dedupe_key)
 select c.id,c.org_id,'certificate','certificate_expiring','cert:'||c.cert_fingerprint||':'||c.cert_expires_at from bank_connections c
 join organizations org on org.id=c.org_id and org.is_active
 left join bank_sync_schedules warn on warn.connection_id=c.id
 where c.environment=_environment AND _bank_worker_scope(c.id) and c.cert_expires_at is not null and c.cert_expires_at<=current_date+coalesce(warn.certificate_warning_days,30) and c.cert_fingerprint is not null
 on conflict do nothing;
 INSERT INTO bank_sync_alerts(connection_id,org_id,kind,code,dedupe_key)
 SELECT c.id,c.org_id,'certificate','certificate_expiring','signing:'||(sec.metadata->>'fingerprint')||':'||(sec.metadata->>'not_after')
 FROM bank_connections c JOIN bank_connection_secrets sec ON sec.connection_id=c.id AND sec.kind='signing_certificate'
 JOIN organizations org ON org.id=c.org_id AND org.is_active LEFT JOIN bank_sync_schedules warn ON warn.connection_id=c.id
 WHERE c.environment=_environment AND _bank_worker_scope(c.id) AND sec.metadata->>'not_after' IS NOT NULL AND (sec.metadata->>'not_after')::timestamptz<=now()+make_interval(days=>coalesce(warn.certificate_warning_days,30)) AND sec.metadata->>'fingerprint' IS NOT NULL
 ON CONFLICT DO NOTHING; return n;
end $$;
