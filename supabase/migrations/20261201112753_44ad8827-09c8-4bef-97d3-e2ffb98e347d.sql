create table public.int_service_checks (
  org_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('wati')),
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_error text,
  tested_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, provider)
);
grant all on public.int_service_checks to service_role;
alter table public.int_service_checks enable row level security;
-- no policies: read only through int_services_status, written only by service-only _int_check_put

create or replace function public._int_check_put(_org uuid, _provider text, _ok boolean, _err text, _user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into int_service_checks(org_id, provider, last_test_at, last_test_ok, last_test_error, tested_by, updated_at)
  values (_org, _provider, now(), _ok, left(_err, 300), _user, now())
  on conflict (org_id, provider) do update set last_test_at = now(), last_test_ok = excluded.last_test_ok,
    last_test_error = excluded.last_test_error, tested_by = excluded.tested_by, updated_at = now();
  insert into access_audit(org_id, actor, action, after)
  values (_org, _user, 'integration_test_' || _provider, jsonb_build_object('ok', _ok));
end $$;
revoke execute on function public._int_check_put(uuid, text, boolean, text, uuid) from public, anon, authenticated;
grant execute on function public._int_check_put(uuid, text, boolean, text, uuid) to service_role;

-- Base-address change that keeps the stored Maqsam key (the server probes the stored key at the new address first).
create or replace function public._mq_creds_base(_org uuid, _base text, _user uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare old text;
begin
  select base_url into old from mq_creds where org_id = _org for update;
  if not found then return false; end if;
  update mq_creds set base_url = _base, updated_by = _user, updated_at = now() where org_id = _org;
  update mq_link set base_url = _base, last_test_at = now(), last_test_ok = true, last_test_error = null where org_id = _org;
  insert into mq_log(org_id, user_id, action, call_id, details) values (_org, _user, 'base_changed', null, jsonb_build_object('from', old, 'to', _base));
  return true;
end $$;
revoke execute on function public._mq_creds_base(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public._mq_creds_base(uuid, text, uuid) to service_role;

create or replace function public.int_services_status(_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l mq_link; c mq_creds; w int_service_checks; bound boolean; ev wa_webhook_events; er wa_webhook_events;
begin
  if auth.uid() is null or not is_org_owner(_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into l from mq_link where org_id = _org;
  select * into c from mq_creds where org_id = _org;
  select * into w from int_service_checks where org_id = _org and provider = 'wati';
  bound := exists(select 1 from wa_connection where org_id = _org);
  if bound then
    select * into ev from wa_webhook_events order by received_at desc limit 1;
    select * into er from wa_webhook_events where processing_error is not null order by received_at desc limit 1;
  end if;
  return jsonb_build_object(
    'maqsam', jsonb_build_object(
      'linked', coalesce(l.enabled, false),
      'has_creds', c.org_id is not null,
      'key_hint', c.key_hint,
      'base_url', coalesce(c.base_url, l.base_url),
      'creds_updated_at', c.updated_at,
      'last_test_at', l.last_test_at, 'last_test_ok', l.last_test_ok, 'last_test_error', l.last_test_error,
      'last_sync_at', l.last_sync_at, 'last_sync_ok', l.last_sync_ok, 'last_sync_error', l.last_sync_error,
      'calls', (select count(*) from mq_calls where org_id = _org)),
    'wati', jsonb_build_object(
      'bound', bound,
      'last_test_at', w.last_test_at, 'last_test_ok', w.last_test_ok, 'last_test_error', w.last_test_error,
      'last_event_at', ev.received_at,
      'last_event_error', er.processing_error, 'last_event_error_at', er.received_at,
      'messages', case when bound then (select count(*) from wa_messages m join wa_conversations v on v.id = m.conversation_id where v.org_id = _org) end));
end $$;
revoke execute on function public.int_services_status(uuid) from public, anon;
grant execute on function public.int_services_status(uuid) to authenticated, service_role;