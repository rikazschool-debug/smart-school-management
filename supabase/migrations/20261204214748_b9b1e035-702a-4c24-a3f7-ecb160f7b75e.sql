create or replace function private._sv5_log_guard() returns trigger language plpgsql set search_path=public as $$
declare
  _purge text := nullif(current_setting('rikaz.hr_purge', true), '');
  _row jsonb := to_jsonb(old);
  _org uuid;
begin
  -- read the row as data so a column that belongs to the other history table is simply absent,
  -- never an error: the rule itself stays the same for every real session
  if _purge is not null then
    select a.org_id into _org from public.sv5_actions a where a.id = nullif(_row->>'action_id', '')::uuid;
    if _org is null then
      select r.org_id into _org from public.sv5_resources r where r.id = nullif(_row->>'resource_id', '')::uuid;
    end if;
    if _org is not null and _org::text = _purge then return coalesce(new, old); end if;
  end if;
  raise exception 'سجل الإجراء لا يُعدّل ولا يُحذف';
end $$;