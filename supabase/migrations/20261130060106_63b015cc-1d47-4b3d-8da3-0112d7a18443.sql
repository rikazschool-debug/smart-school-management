create table public.student_withdrawals (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null unique references public.enrollments(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  year_id uuid not null references public.academic_years(id) on delete restrict,
  section_id uuid references public.sections(id) on delete restrict,
  effective_date date not null,
  to_school_id uuid references public.schools(id) on delete restrict,
  to_school_name text,
  has_file boolean not null,
  noor_blocked boolean not null,
  has_promissory boolean not null,
  legal_action boolean not null,
  notes text,
  approved_by uuid not null,
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
grant select on public.student_withdrawals to authenticated;
grant all on public.student_withdrawals to service_role;
alter table public.student_withdrawals enable row level security;
create policy "Student managers read withdrawals" on public.student_withdrawals for select to authenticated using (public.can_manage_students(school_id));
create index student_withdrawals_school_idx on public.student_withdrawals(school_id, year_id);
create index student_withdrawals_student_idx on public.student_withdrawals(student_id);

create or replace function public.student_withdraw(_enrollment uuid, _effective date, _to_school uuid, _to_name text, _has_file boolean, _noor boolean, _promissory boolean, _legal boolean, _notes text) returns uuid
language plpgsql security definer set search_path=public as $$
declare e enrollments; wid uuid;
begin
  if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
  select * into e from enrollments where id=_enrollment for update;
  if e.id is null or not can_edit_students(e.school_id) then raise exception 'ليست لديك صلاحية اعتماد الانسحاب' using errcode='42501'; end if;
  if exists(select 1 from student_withdrawals where enrollment_id=_enrollment) then raise exception 'اعتُمد انسحاب هذا القيد مسبقًا'; end if;
  if e.status <> 'active' then raise exception 'القيد غير نشط'; end if;
  if _effective is null then raise exception 'حدد تاريخ سريان الانسحاب'; end if;
  if _effective < e.start_date then raise exception 'تاريخ السريان قبل بداية القيد'; end if;
  if _has_file is null or _noor is null or _promissory is null or _legal is null then raise exception 'أجب عن جميع أسئلة ال��نس��اب'; end if;
  if _to_school is not null and (school_org(_to_school) is distinct from school_org(e.school_id) or _to_school = e.school_id) then raise exception 'المدرسة المُرحّل إليها غير صالحة'; end if;
  insert into student_withdrawals(enrollment_id, student_id, school_id, year_id, section_id, effective_date, to_school_id, to_school_name, has_file, noor_blocked, has_promissory, legal_action, notes, approved_by)
  values (e.id, e.student_id, e.school_id, e.year_id, e.section_id, _effective, _to_school, case when _to_school is null then nullif(trim(coalesce(_to_name,'')),'') end, _has_file, _noor, _promissory, _legal, nullif(trim(coalesce(_notes,'')),''), auth.uid()) returning id into wid;
  update enrollments set status='ended', end_date=_effective where id=e.id;
  perform _access_audit(school_org(e.school_id), e.school_id, 'student_withdraw', null, null, null, jsonb_build_object('enrollment', e.id, 'status', e.status), jsonb_build_object('withdrawal', wid, 'effective', _effective), null);
  return wid;
end $$;
revoke all on function public.student_withdraw(uuid,date,uuid,text,boolean,boolean,boolean,boolean,text) from public, anon;
grant execute on function public.student_withdraw(uuid,date,uuid,text,boolean,boolean,boolean,boolean,text) to authenticated, service_role;