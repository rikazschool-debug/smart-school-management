create table public.promo_items (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  from_year_id uuid not null references public.academic_years(id) on delete restrict,
  to_year_id uuid not null references public.academic_years(id) on delete restrict,
  from_enrollment_id uuid references public.enrollments(id) on delete restrict,
  action text not null,
  to_grade_id uuid references public.grades(id) on delete restrict,
  to_section_id uuid references public.sections(id) on delete restrict,
  to_enrollment_id uuid references public.enrollments(id) on delete restrict,
  decided_by uuid not null,
  created_at timestamptz not null default now(),
  unique (student_id, to_year_id)
);
create index promo_items_school_idx on public.promo_items(school_id, to_year_id);
create index promo_items_from_year_idx on public.promo_items(from_year_id);
create index promo_items_to_year_idx on public.promo_items(to_year_id);
create index promo_items_from_enr_idx on public.promo_items(from_enrollment_id);
create index promo_items_to_enr_idx on public.promo_items(to_enrollment_id);
create index promo_items_grade_idx on public.promo_items(to_grade_id);
create index promo_items_section_idx on public.promo_items(to_section_id);
grant select on public.promo_items to authenticated;
grant all on public.promo_items to service_role;
alter table public.promo_items enable row level security;
create policy "Student managers read promotion decisions" on public.promo_items for select to authenticated using (public.can_manage_students(school_id));

create or replace function public._promo_next_grade(_school uuid, _grade uuid) returns uuid language sql stable security definer set search_path=public as $$
  with g as (select gr.id, row_number() over (order by st.sort_order nulls last, st.name, gr.sort_order nulls last, gr.name) n
    from grades gr join stages st on st.id=gr.stage_id where gr.school_id=_school and gr.available and st.available)
  select g2.id from g g1 join g g2 on g2.n=g1.n+1 where g1.id=_grade
$$;
revoke all on function public._promo_next_grade(uuid,uuid) from public, anon, authenticated;

create or replace function public.promo_preview(_school uuid, _from_year uuid, _to_year uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if not can_place_students(_school) then raise exception 'ليست لديك صلاحية الت��كي��' using errcode='42501'; end if;
  if not exists(select 1 from academic_years where id=_from_year and school_id=_school) or not exists(select 1 from academic_years where id=_to_year and school_id=_school and status<>'closed') or _from_year=_to_year then raise exception 'اختر عامًا مصدرًا وعامًا جديدًا صحيحين'; end if;
  return coalesce((select jsonb_agg(r order by r->>'grade_order', r->>'name') from (
    select jsonb_build_object('student', s.id, 'name', s.full_name, 'national_id', s.national_id, 'enrollment', e.id,
      'grade_id', sec.grade_id, 'grade', gr.name, 'section', sec.name, 'grade_order', lpad(coalesce(gr.sort_order,0)::text,4,'0'),
      'next_grade_id', ng.id, 'next_grade', ng.name,
      'done', pi.action, 'done_section', ps.name) r
    from enrollments e join students s on s.id=e.student_id join sections sec on sec.id=e.section_id join grades gr on gr.id=sec.grade_id
    left join lateral (select g.id, g.name from grades g where g.id=_promo_next_grade(_school, sec.grade_id)) ng on true
    left join promo_items pi on pi.student_id=s.id and pi.to_year_id=_to_year
    left join sections ps on ps.id=pi.to_section_id
    where e.school_id=_school and e.year_id=_from_year
      and e.id = (select e2.id from enrollments e2 where e2.student_id=s.id and e2.year_id=_from_year order by (e2.status='active') desc, e2.start_date desc, e2.created_at desc limit 1)
      and not exists(select 1 from student_withdrawals w where w.enrollment_id=e.id)
      and s.status not in ('withdrawn','graduated','transferred')) q), '[]'::jsonb);
end $$;
revoke all on function public.promo_preview(uuid,uuid,uuid) from public, anon;
grant execute on function public.promo_preview(uuid,uuid,uuid) to authenticated, service_role;

create or replace function public.promo_apply(_school uuid, _from_year uuid, _to_year uuid, _items jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare it jsonb; s students; e enrollments; act text; sec sections; nxt uuid; target uuid; new_e uuid; fy academic_years;
  n_done int := 0; n_skip int := 0; skipped jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not can_place_students(_school) then raise exception 'ليست لديك صلاحية التسكين' using errcode='42501'; end if;
  select * into fy from academic_years where id=_from_year and school_id=_school;
  if fy.id is null or not exists(select 1 from academic_years where id=_to_year and school_id=_school and status<>'closed') or _from_year=_to_year then raise exception 'اختر عامًا مصدرًا وعامًا جديدًا صحيحين'; end if;
  if jsonb_typeof(_items) <> 'array' then raise exception 'قائمة الطلاب غير صالحة'; end if;
  for it in select * from jsonb_array_elements(_items) loop
    act := it->>'action';
    if act not in ('promote','repeat','graduate','exclude') then raise exception 'إجراء غير صالح'; end if;
    select * into s from students where id=(it->>'student')::uuid and school_id=_school for update;
    if s.id is null then raise exception 'طالب غير موجود في المدرسة'; end if;
    select * into e from enrollments where student_id=s.id and year_id=_from_year order by (status='active') desc, start_date desc, created_at desc limit 1 for update;
    if e.id is null then raise exception 'لا يوجد قيد للطالب % في العام المصدر', s.full_name; end if;
    -- re-check at approval: withdrawn after the preview, or already decided for this year
    if s.status in ('withdrawn','graduated','transferred') or exists(select 1 from student_withdrawals w where w.enrollment_id=e.id) then
      n_skip := n_skip + 1; skipped := skipped || jsonb_build_object('student', s.id, 'name', s.full_name, 'reason', 'withdrawn'); continue; end if;
    if exists(select 1 from promo_items where student_id=s.id and to_year_id=_to_year) or exists(select 1 from enrollments where student_id=s.id and year_id=_to_year) then
      n_skip := n_skip + 1; skipped := skipped || jsonb_build_object('student', s.id, 'name', s.full_name, 'reason', 'done'); continue; end if;
    new_e := null; sec := null; target := null;
    if act in ('promote','repeat') then
      target := case when act='repeat' then (select grade_id from sections where id=e.section_id) else _promo_next_grade(_school, (select grade_id from sections where id=e.section_id)) end;
      if target is null then raise exception 'الصف التالي غير متاح في المدرسة للطالب %', s.full_name; end if;
      select * into sec from sections where id=nullif(it->>'section','')::uuid;
      if sec.id is null or sec.year_id<>_to_year or sec.school_id<>_school then raise exception 'اختر شعبة من العام الجديد للطالب %', s.full_name; end if;
      if sec.grade_id<>target then raise exception 'الشعبة لا تطابق صف الطالب %', s.full_name; end if;
      insert into enrollments(school_id, student_id, section_id, year_id, start_date, status)
        values (_school, s.id, sec.id, _to_year, greatest(school_today(), (select start_date from academic_years where id=_to_year)), 'active') returning id into new_e;
    elsif act='graduate' then
      update students set status='graduated' where id=s.id;
    end if;
    if act <> 'exclude' and e.status='active' then update enrollments set status='ended', end_date=least(coalesce(fy.end_date, school_today()), greatest(e.start_date, school_today())) where id=e.id; end if;
    insert into promo_items(school_id, student_id, from_year_id, to_year_id, from_enrollment_id, action, to_grade_id, to_section_id, to_enrollment_id, decided_by)
      values (_school, s.id, _from_year, _to_year, e.id, act, target, sec.id, new_e, auth.uid());
    n_done := n_done + 1;
  end loop;
  perform _access_audit(school_org(_school), _school, 'promo_apply', null, null, null, null, jsonb_build_object('from', _from_year, 'to', _to_year, 'done', n_done, 'skipped', n_skip), null);
  return jsonb_build_object('done', n_done, 'skipped', skipped);
end $$;
revoke all on function public.promo_apply(uuid,uuid,uuid,jsonb) from public, anon;
grant execute on function public.promo_apply(uuid,uuid,uuid,jsonb) to authenticated, service_role;