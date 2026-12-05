create or replace function public.uniform_save(_id uuid, _rev integer, _p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.school_uniforms%rowtype;
  sid uuid;
  yid uuid;
  stage uuid;
  gs uuid[];
  n integer;
  url text;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if _id is not null then
    select * into r from public.school_uniforms where id = _id for update;
    if r.id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
    if _rev is distinct from r.rev then raise exception 'تغيّر السجل؛ أعد فتحه قبل الحفظ'; end if;
    sid := r.school_id;
  else
    sid := nullif(_p->>'school_id', '')::uuid;
  end if;
  if sid is null or not public.is_school_principal(sid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  yid := coalesce(nullif(_p->>'year_id', '')::uuid, r.year_id);
  stage := coalesce(nullif(_p->>'stage_id', '')::uuid, r.stage_id);
  if _p ? 'grade_ids' then
    select coalesce(array_agg(distinct x.g), '{}'::uuid[]) into gs
    from jsonb_array_elements_text(coalesce(_p->'grade_ids', '[]'::jsonb)) as x(g);
  elsif r.id is not null then
    select coalesce(array_agg(grade_id), '{}'::uuid[]) into gs from public.school_uniform_grades where uniform_id = r.id;
  else
    gs := '{}'::uuid[];
  end if;
  if yid is null or stage is null or not exists (
    select 1 from public.academic_years y where y.id = yid and y.school_id = sid and y.available
  ) or not public.year_writable(yid) then
    raise exception 'العام الدراسي غير متاح للكتابة';
  end if;
  if not exists (
    select 1 from public.school_year_stages ys join public.stages s on s.id = ys.stage_id
    where ys.school_id = sid and ys.year_id = yid and ys.stage_id = stage and s.school_id = sid
  ) then raise exception 'المرحلة غير مفعّلة لهذه المدرسة والعام'; end if;
  select count(distinct g.id) into n
  from public.school_year_grades yg
  join public.grades g on g.id = yg.grade_id and g.school_id = sid and g.stage_id = stage
  where yg.school_id = sid and yg.year_id = yid and g.id = any(gs);
  if coalesce(array_length(gs, 1), 0) = 0 or n <> coalesce(array_length(gs, 1), 0) then
    raise exception 'الصفوف المختارة لا تتبع المرحلة والمدرسة والعام';
  end if;
  if btrim(coalesce(_p->>'name', '')) = '' then raise exception 'اسم الزي مطلوب'; end if;
  url := nullif(btrim(coalesce(_p->>'map_url', '')), '');
  if url is not null and url !~ '^https://' then raise exception 'رابط الموقع يجب أن يبدأ بـ https://'; end if;
  if r.id is null then
    insert into public.school_uniforms(school_id, year_id, stage_id, name, description, supplier_name, supplier_address, map_url)
    values (sid, yid, stage, btrim(_p->>'name'), nullif(btrim(coalesce(_p->>'description', '')), ''), nullif(btrim(coalesce(_p->>'supplier_name', '')), ''), nullif(btrim(coalesce(_p->>'supplier_address', '')), ''), url)
    returning * into r;
  else
    update public.school_uniforms set year_id = yid, stage_id = stage,
      name = btrim(_p->>'name'), description = nullif(btrim(coalesce(_p->>'description', '')), ''),
      supplier_name = nullif(btrim(coalesce(_p->>'supplier_name', '')), ''),
      supplier_address = nullif(btrim(coalesce(_p->>'supplier_address', '')), ''), map_url = url,
      rev = rev + 1, updated_at = now()
    where id = r.id returning * into r;
  end if;
  delete from public.school_uniform_grades where uniform_id = r.id;
  insert into public.school_uniform_grades(uniform_id, grade_id) select r.id, unnest(gs);
  return r.id;
end
$$;
revoke all on function public.uniform_save(uuid, integer, jsonb) from public, anon;
grant execute on function public.uniform_save(uuid, integer, jsonb) to authenticated, service_role;