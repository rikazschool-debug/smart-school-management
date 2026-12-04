create or replace function private._sv5_log_guard() returns trigger language plpgsql set search_path=public as $$
declare
  _purge text := nullif(current_setting('rikaz.hr_purge', true), '');
begin
  -- sanctioned test-organization purge only: the flag is set by _purge_test_org (service role) and must
  -- name the organization the row actually belongs to; every other session still cannot touch the log
  if _purge is not null and (
       (tg_table_name = 'sv5_action_log'   and exists (select 1 from public.sv5_actions   a where a.id = old.action_id   and a.org_id::text = _purge))
    or (tg_table_name = 'sv5_resource_log' and exists (select 1 from public.sv5_resources r where r.id = old.resource_id and r.org_id::text = _purge))
  ) then return coalesce(new, old); end if;
  raise exception 'سجل الإجراء لا يُعدّل ولا يُحذف';
end $$;