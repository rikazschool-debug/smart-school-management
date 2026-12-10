revoke all on public.bank_connection_secrets, public.bank_secret_tickets, public.bank_connection_ips, public.bank_notification_deliveries, public.bank_runtime from anon, authenticated;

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
  return v_id; end $$;