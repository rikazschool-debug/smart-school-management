alter table public.wf_connections drop constraint if exists wf_connections_financial_posting_enabled_check;
alter table public.wf_connections add column if not exists posting_year_ids uuid[] not null default '{}';

create or replace function public._wf_posting_guard()
returns trigger language plpgsql set search_path to 'public' as $$
declare eligible boolean;
begin
  if tg_op = 'INSERT' then
    if new.financial_posting_enabled or cardinality(new.posting_year_ids) > 0 then
      raise exception 'posting_owner_switch_required' using errcode = '42501';
    end if;
    return new;
  end if;
  eligible := new.environment = 'demo' and new.status = 'connected' and new.archived_at is null and new.wafeq_organization_id is not null;
  if new.financial_posting_enabled is distinct from old.financial_posting_enabled or new.posting_year_ids is distinct from old.posting_year_ids then
    if coalesce(current_setting('rikaz.wf_posting', true), '') <> '1' then
      raise exception 'posting_owner_switch_required' using errcode = '42501';
    end if;
    if new.financial_posting_enabled and (not eligible or cardinality(new.posting_year_ids) = 0) then
      raise exception 'posting_connection_not_eligible';
    end if;
    if not new.financial_posting_enabled then new.posting_year_ids := '{}'; end if;
  elsif new.financial_posting_enabled and not eligible then
    -- the connection left its approved state: sending closes itself
    new.financial_posting_enabled := false; new.posting_year_ids := '{}';
  end if;
  return new;
end $$;

drop trigger if exists wf_posting_guard on public.wf_connections;
create trigger wf_posting_guard before insert or update on public.wf_connections
for each row execute function public._wf_posting_guard();

create or replace function public.wf_posting_set(_org uuid, _connection uuid, _enable boolean, _years uuid[], _reason text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c wf_connections; u uuid := auth.uid(); yrs uuid[] := coalesce(_years, '{}');
begin
  if u is null or not public._wf_owner(_org, u) then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if coalesce(btrim(_reason), '') = '' then raise exception 'السبب مطلوب'; end if;
  select * into c from wf_connections where id = _connection and org_id = _org for update;
  if c.id is null then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if _enable then
    if not (current_database() = 'postgres' and exists(select 1 from private.bank_test_environment where id and project_ref = 'czoaudsfbinpkwqsmhrd')) then
      raise exception 'فتح الإرسال متاح في بيئة الاختبار فقط';
    end if;
    if not public.section_enabled(_org, 'wafeq') or not public.section_enabled(_org, 'finance') then raise exception 'قسم وافق أو المالية غير مفعّل'; end if;
    if c.environment <> 'demo' or c.status <> 'connected' or c.archived_at is not null or c.wafeq_organization_id is null then
      raise exception 'الاتصال ليس اتصالًا تجريبيًا متصلًا بمنشأة متحققة';
    end if;
    select coalesce(array_agg(distinct y), '{}') into yrs from unnest(yrs) y;
    if cardinality(yrs) = 0 or exists(select 1 from unnest(yrs) y where not exists(
         select 1 from academic_years a join schools s on s.id = a.school_id where a.id = y and s.org_id = _org)) then
      raise exception 'حدد عامًا دراسيًا واحدًا على الأقل من أعوام المجموعة';
    end if;
  else
    yrs := '{}';
  end if;
  perform set_config('rikaz.wf_posting', '1', true);
  update wf_connections set financial_posting_enabled = _enable, posting_year_ids = yrs, updated_at = now() where id = c.id;
  perform set_config('rikaz.wf_posting', '', true);
  perform _wf_audit(_org, _connection, u, case when _enable then 'posting.enabled' else 'posting.disabled' end,
    jsonb_build_object('enabled', c.financial_posting_enabled, 'years', to_jsonb(c.posting_year_ids)),
    jsonb_build_object('enabled', _enable, 'years', to_jsonb(yrs)), btrim(_reason));
  return jsonb_build_object('enabled', _enable, 'years', to_jsonb(yrs));
end $$;

revoke all on function public.wf_posting_set(uuid, uuid, boolean, uuid[], text) from public, anon;
grant execute on function public.wf_posting_set(uuid, uuid, boolean, uuid[], text) to authenticated, service_role;
revoke all on function public._wf_posting_guard() from public, anon, authenticated;

create or replace function public.wf_scope_status(_org uuid, _conn uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
DECLARE c wf_connections;
BEGIN
 PERFORM _wf_guard(_org, auth.uid(), 'view'); PERFORM _wf_conn_of(_org,_conn);
 SELECT * INTO c FROM wf_connections WHERE id=_conn;
 RETURN jsonb_build_object('name',c.name,'status',c.status,'auth_method',c.auth_method,'organization',c.wafeq_organization_name,
   'scopes',to_jsonb(coalesce(c.scopes,'{}')),'last_test_at',c.last_test_at,'last_test_ok',c.last_test_ok,
   'token_expires_at',c.token_expires_at,'posting_enabled',c.financial_posting_enabled,
   'environment',c.environment,'is_owner',public._wf_owner(_org,auth.uid()),
   'posting_years',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'school',s.name) order by s.name,a.name)
      from academic_years a join schools s on s.id=a.school_id where a.id=any(c.posting_year_ids)),'[]'::jsonb),
   'year_options',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'school',s.name,'status',a.status) order by s.name,a.start_date desc)
      from academic_years a join schools s on s.id=a.school_id
      join wf_school_links l on l.school_id=s.id and l.connection_id=c.id and l.approved and l.cancelled_at is null
      where s.org_id=_org and s.is_active),'[]'::jsonb));
END $function$;