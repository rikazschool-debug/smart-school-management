create or replace function public.uniform_family(_student uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  st public.students%rowtype;
  sc public.schools%rowtype;
  e record;
  result jsonb;
begin
  if not public.is_guardian_of(_student) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into st from public.students where id = _student and coalesce(status, 'active') = 'active';
  if st.id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into sc from public.schools where id = st.school_id and is_active;
  if sc.id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select en.year_id, se.grade_id, g.stage_id, se.name as section_name, g.name as grade_name
  into e from public.enrollments en
  join public.sections se on se.id = en.section_id and se.school_id = st.school_id
  join public.grades g on g.id = se.grade_id
  where en.student_id = st.id and en.status = 'active' and en.school_id = st.school_id
  order by en.start_date desc nulls last limit 1;
  select jsonb_build_object(
    'student', jsonb_build_object('id', st.id, 'name', st.full_name, 'school_id', sc.id, 'school', sc.name,
      'year_id', e.year_id, 'stage_id', e.stage_id, 'grade_id', e.grade_id, 'grade', e.grade_name, 'section', e.section_name),
    'uniforms', case when e.year_id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'name', u.name, 'description', u.description, 'supplier_name', u.supplier_name,
        'supplier_address', u.supplier_address, 'map_url', u.map_url,
        'images', coalesce((select jsonb_agg(jsonb_build_object('file_id', f.id, 'path', f.storage_path, 'name', f.name,
            'mime_type', f.mime_type, 'position', ui.position, 'is_primary', ui.is_primary) order by ui.position, ui.created_at)
          from public.school_uniform_images ui join public.files f on f.id = ui.file_id where ui.uniform_id = u.id), '[]'::jsonb)
      ) order by u.name)
      from public.school_uniforms u
      where u.school_id = sc.id and u.year_id = e.year_id and u.stage_id = e.stage_id and u.status = 'published'
        and exists(select 1 from public.school_uniform_grades ug where ug.uniform_id = u.id and ug.grade_id = e.ssgrade_id)
    ), '[]'::jsonb) end
  ) into result;
  return result;
end
$$;
revoke all on function public.uniform_family(uuid) from public, anon;
grant execute on function public.uniform_family(uuid) to authenticated, service_role;

create or replace function public.uniform_family_get(_student uuid, _uniform uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare result jsonb;
begin
  select value into result from jsonb_array_elements(coalesce(public.uniform_family(_student)->'uniforms', '[]'::jsonb))
  where value->>'id' = _uniform::text limit 1;
  if result is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  return result;
end
$$;
revoke all on function public.uniform_family_get(uuid, uuid) from public, anon;
grant execute on function public.uniform_family_get(uuid, uuid) to authenticated, service_role;