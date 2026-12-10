create or replace function public._bank_connection_lock_trg() returns trigger language plpgsql security definer set search_path=public as $$
declare v_code text; v_missing text[]; v_turning_on boolean; begin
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
    v_turning_on := new.enabled and not old.enabled;
  else
    new.config_revision := 1; new.tested_revision := null; new.last_test_ok := null;
    v_turning_on := new.enabled;
  end if;
  if public._bank_halted() then new.enabled := false; v_turning_on := false; end if;
  v_missing := public._bank_conn_missing(new);
  if new.enabled and not v_turning_on and not (cardinality(v_missing) = 0 and new.suspended_at is null and new.tested_revision = new.config_revision and new.last_test_ok) then
    new.enabled := false; end if;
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