CREATE OR REPLACE FUNCTION public.promo_apply(_school uuid, _from_year uuid, _to_year uuid, _items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare it jsonb; s students; e enrollments; act text; sec sections; target uuid; new_e uuid; fy academic_years; ty academic_years;
  n_done int := 0; n_skip int := 0; skipped jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not can_place_students(_school) then raise exception 'ليست لديك صلاحية التسكين' using errcode='42501'; end if;
  select * into fy from academic_years where id=_from_year and school_id=_school;
  select * into ty from academic_years where id=_to_year and school_id=_school and status<>'closed';
  if fy.id is null or ty.id is null or _from_year=_to_year then raise exception 'اختر عامًا مصدرًا وعامًا جديدًا صحيحين'; end if;
  if jsonb_typeof(_items) <> 'array' then raise exception 'قائمة الطلاب غير صالحة'; end if;
  for it in select * from jsonb_array_elements(_items) loop
    act := it->>'action';
    if act not in ('promote','repeat','graduate','exclude') then raise exception 'إجراء غير صالح'; end if;
    select * into s from students where id=(it->>'student')::uuid and school_id=_school for update;
    if s.id is null then raise exception 'طالب غير موجود في المدرسة'; end if;
    select * into e from enrollments where student_id=s.id and year_id=_from_year order by (status='active') desc, start_date desc, created_at desc limit 1 for update;
    if e.id is null then raise exception 'لا يوجد قيد للطالب % في العام المصدر', s.full_name; end if;
    if s.status in ('withdrawn','graduated','transferred') or exists(select 1 from student_withdrawals w where w.enrollment_id=e.id) then
      n_skip := n_skip + 1; skipped := skipped || jsonb_build_object('student', s.id, 'name', s.full_name, 'reason', 'withdrawn'); continue; end if;
    if exists(select 1 from promo_items where student_id=s.id and to_year_id=_to_year) or exists(select 1 from enrollments where student_id=s.id and year_id=_to_year) then
      n_skip := n_skip + 1; skipped := skipped || jsonb_build_object('student', s.id, 'name', s.full_name, 'reason', 'done'); continue; end if;
    new_e := null; sec := null; target := null;
    if act in ('promote','repeat') then
      target := case when act='repeat' then (select grade_id from sections where id=e.section_id) else _promo_next_grade(_school, (select grade_id from sections where id=e.section_id)) end;
      if target is null or not _grade_offered(_to_year, target) then raise exception 'الصف المستهدف غير متاح في العام الجديد للطالب %', s.full_name; end if;
      if nullif(it->>'section','') is not null then
        select * into sec from sections where id=(it->>'section')::uuid;
        if sec.id is null or sec.year_id<>_to_year or sec.school_id<>_school then raise exception 'اختر شعبة من العام الجديد للطالب %', s.full_name; end if;
        if sec.grade_id<>target then raise exception 'الشعبة لا تطابق صف الطالب %', s.full_name; end if;
        insert into enrollments(school_id, student_id, section_id, year_id, start_date, status)
          values (_school, s.id, sec.id, _to_year, greatest(school_today(), ty.start_date), 'active') returning id into new_e;
      end if;
    end if;
    -- the source year keeps running until the new year is approved for this school
    if ty.is_current then
      if act='graduate' then update students set status='graduated' where id=s.id; end if;
      if act <> 'exclude' and e.status='active' then update enrollments set status='ended', end_date=least(coalesce(fy.end_date, school_today()), greatest(e.start_date, school_today())) where id=e.id; end if;
    end if;
    insert into promo_items(school_id, student_id, from_year_id, to_year_id, from_enrollment_id, action, to_grade_id, to_section_id, to_enrollment_id, decided_by)
      values (_school, s.id, _from_year, _to_year, e.id, act, target, sec.id, new_e, auth.uid());
    n_done := n_done + 1;
  end loop;
  perform _access_audit(school_org(_school), _school, 'promo_apply', null, null, null, null, jsonb_build_object('from', _from_year, 'to', _to_year, 'done', n_done, 'skipped', n_skip), null);
  return jsonb_build_object('done', n_done, 'skipped', skipped);
end $function$;

CREATE OR REPLACE FUNCTION public.promo_place(_item uuid, _section uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare pi promo_items; sec sections; ty academic_years; new_e uuid; s students;
begin
  select * into pi from promo_items where id=_item for update;
  if pi.id is null or auth.uid() is null or not can_place_students(pi.school_id) then raise exception 'ليست لديك صلاحية التسكين' using errcode='42501'; end if;
  if pi.action not in ('promote','repeat') then raise exception 'هذا الطالب ليس ضمن ��لم��قّين'; end if;
  if pi.to_enrollment_id is not null then raise exception 'الطالب مسكّن مسبقًا في العام الجديد'; end if;
  select * into s from students where id=pi.student_id;
  if s.status in ('withdrawn','transferred') then raise exception 'الطالب منسحب أو منقول'; end if;
  select * into ty from academic_years where id=pi.to_year_id;
  select * into sec from sections where id=_section;
  if sec.id is null or sec.year_id<>pi.to_year_id or sec.school_id<>pi.school_id then raise exception 'اختر شعبة من العام الجديد'; end if;
  if sec.grade_id<>pi.to_grade_id then raise exception 'الشعبة لا تطابق صف الطالب'; end if;
  insert into enrollments(school_id, student_id, section_id, year_id, start_date, status)
    values (pi.school_id, pi.student_id, sec.id, pi.to_year_id, greatest(school_today(), ty.start_date), 'active') returning id into new_e;
  update promo_items set to_section_id=sec.id, to_enrollment_id=new_e where id=pi.id;
  perform _access_audit(school_org(pi.school_id), pi.school_id, 'promo_place', null, null, null, null, jsonb_build_object('item', pi.id, 'section', sec.id), null);
  return new_e;
end $$;
REVOKE EXECUTE ON FUNCTION public.promo_place(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.promo_place(uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.school_year_approve(_school uuid, _year uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare o uuid := school_org(_school); y academic_years; prev uuid; pe date; n_end int := 0; n_grad int := 0;
begin
  if o is null or not is_org_owner(o) then raise exception 'اعتماد العام من صلاحية مدير النظام فقط'; end if;
  select * into y from academic_years where id=_year and school_id=_school for update;
  if y.id is null then raise exception 'العام غير موجود في هذه المدرسة'; end if;
  if y.is_current then return jsonb_build_object('ok',true,'already',true); end if;
  if y.status = 'closed' then raise exception 'لا يمكن اعتماد عام مغلق'; end if;
  select id, end_date into prev, pe from academic_years where school_id=_school and is_current for update;
  if prev is not null then
    update academic_years set is_current=false, status='closed' where id=prev;
    -- official move: the previous year's placements end now; promoted students continue in their new-year placement
    update enrollments set status='ended', end_date=least(coalesce(pe, school_today()), greatest(start_date, school_today()))
      where school_id=_school and year_id=prev and status='active'
        and student_id in (select student_id from promo_items where to_year_id=_year and action<>'exclude');
    get diagnostics n_end = row_count;
  end if;
  update students set status='graduated' where id in (select student_id from promo_items where to_year_id=_year and action='graduate') and status='active';
  get diagnostics n_grad = row_count;
  update academic_years set is_current=true, status='current', approved_at=now(), approved_by=auth.uid() where id=_year;
  perform _access_audit(o, _school, 'school_year_approve', null, null, null, jsonb_build_object('year', prev), jsonb_build_object('year', _year, 'name', y.name, 'ended', n_end, 'graduated', n_grad), null);
  return jsonb_build_object('ok',true,'previous',prev,'ended',n_end,'graduated',n_grad);
end $function$;

CREATE TABLE public.year_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  user_id uuid, role public.app_role,
  allow boolean NOT NULL,
  set_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX year_access_user_uq ON public.year_access(year_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX year_access_role_uq ON public.year_access(year_id, role) WHERE role IS NOT NULL;
CREATE INDEX year_access_school_idx ON public.year_access(school_id);
GRANT SELECT ON public.year_access TO authenticated;
GRANT ALL ON public.year_access TO service_role;
ALTER TABLE public.year_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads year access" ON public.year_access FOR SELECT TO authenticated USING (public.is_org_owner(public.school_org(school_id)));

CREATE OR REPLACE FUNCTION public._year_access_check() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
begin if (NEW.user_id is null) = (NEW.role is null) then raise exception 'حدد مستخدمًا أو دورًا واحدًا'; end if; return NEW; end $$;
CREATE TRIGGER year_access_check BEFORE INSERT OR UPDATE ON public.year_access FOR EACH ROW EXECUTE FUNCTION public._year_access_check();

-- may the caller open this year? owner always; non-closed years always; closed years only by grant (person beats role)
CREATE OR REPLACE FUNCTION public.year_allowed(_year uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  with y as (select id, school_id, status from academic_years where id=_year),
  u as (select allow from year_access a, y where a.year_id=y.id and a.user_id=auth.uid()),
  r as (select bool_and(a.allow) allow from year_access a, y where a.year_id=y.id and a.role in (select m.role from memberships m where m.user_id=auth.uid() and m.is_active and (m.school_id=y.school_id or (m.school_id is null and m.org_id=school_org(y.school_id)))))
  select case when not exists(select 1 from y) then false
    when is_org_owner(school_org((select school_id from y))) then true
    when (select status from y) <> 'closed' then true
    when exists(select 1 from u) then (select allow from u limit 1)
    else coalesce((select allow from r), false) end $$;
REVOKE EXECUTE ON FUNCTION public.year_allowed(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.year_allowed(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.year_access_set(_school uuid, _years uuid[], _user uuid, _role public.app_role, _allow boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
declare o uuid := school_org(_school); yid uuid; n int := 0;
begin
  if o is null or not is_org_owner(o) then raise exception 'هذا الإجراء لمدير النظام فقط' using errcode='42501'; end if;
  if (_user is null) = (_role is null) then raise exception 'حدد مستخدمًا أو دورًا واحدًا'; end if;
  if _user is not null and not exists(select 1 from memberships where user_id=_user and org_id=o) then raise exception 'المستخدم ليس من هذه المجموعة'; end if;
  foreach yid in array coalesce(_years,'{}') loop
    if not exists(select 1 from academic_years where id=yid and school_id=_school) then raise exception 'العام لا يتبع هذه المدرسة'; end if;
    if _allow is null then
      delete from year_access where year_id=yid and ((_user is not null and user_id=_user) or (_role is not null and role=_role));
    elsif _user is not null then
      insert into year_access(school_id,year_id,user_id,allow,set_by) values (_school,yid,_user,_allow,auth.uid())
        on conflict (year_id, user_id) where user_id is not null do update set allow=excluded.allow, set_by=excluded.set_by, updated_at=now();
    else
      insert into year_access(school_id,year_id,role,allow,set_by) values (_school,yid,_role,_allow,auth.uid())
        on conflict (year_id, role) where role is not null do update set allow=excluded.allow, set_by=excluded.set_by, updated_at=now();
    end if;
    n := n + 1;
  end loop;
  perform _access_audit(o, _school, 'year_access_set', _user, null, null, null, jsonb_build_object('years', to_jsonb(_years), 'role', _role, 'allow', _allow), null);
  return n;
end $$;
REVOKE EXECUTE ON FUNCTION public.year_access_set(uuid,uuid[],uuid,public.app_role,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.year_access_set(uuid,uuid[],uuid,public.app_role,boolean) TO authenticated, service_role;