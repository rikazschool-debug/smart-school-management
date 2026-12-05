create or replace function public.uniform_admin_list(_school uuid, _year uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_school_principal(_school) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', u.id, 'school_id', u.school_id, 'year_id', u.year_id, 'stage_id', u.stage_id,
      'name', u.name, 'description', u.description, 'supplier_name', u.supplier_name,
      'supplier_address', u.supplier_address, 'map_url', u.map_url, 'status', u.status,
      'rev', u.rev, 'created_at', u.created_at, 'updated_at', u.updated_at,
      'grades', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.sort_order, g.name)
        from public.school_uniform_grades ug join public.grades g on g.id = ug.grade_id where ug.uniform_id = u.id), '[]'::jsonb),
      'images', coalesce((select jsonb_agg(jsonb_build_object('file_id', f.id, 'path', f.storage_path, 'name', f.name,
          'mime_type', f.mime_type, 'position', ui.position, 'is_primary', ui.is_primary) order by ui.position, ui.created_at)
        from public.school_uniform_images ui join public.files f on f.id = ui.file_id where ui.uniform_id = u.id), '[]'::jsonb)
    ) order by u.created_at desc)
    from public.school_uniforms u where u.school_id = _school and u.year_id = _year
  ), '[]'::jsonb);
end
$$;
revoke all on function public.uniform_admin_list(uuid, uuid) from public, anon;
grant execute on function public.uniform_admin_list(uuid, uuid) to authenticated, service_role;

create or replace function public.uniform_status(_id uuid, _rev integer, _status text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare r public.school_uniforms%rowtype;
begin
  select * into r from public.school_uniforms where id = _id for update;
  if r.id is null or not public.is_school_principal(r.school_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if _rev is distinct from r.rev then raise exception 'تغيّر السجل؛ أعد فتحه قبل الإجراء'; end if;
  if _status not in ('draft', 'published', 'hidden') then raise exception 'حالة غير صحيحة'; end if;
  if not public.year_writable(r.year_id) then raise exception 'العام الدراسي غير متاح للكتابة'; end if;
  update public.school_uniforms set status = _status, rev = rev + 1, updated_at = now() where id = r.id returning rev into r.rev;
  return r.rev;
end
$$;
revoke all on function public.uniform_status(uuid, integer, text) from public, anon;
grant execute on function public.uniform_status(uuid, integer, text) to authenticated, service_role;