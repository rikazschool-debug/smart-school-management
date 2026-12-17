alter table public.students
  add column if not exists name_en text,
  add column if not exists nationality text,
  add column if not exists addr_street text,
  add column if not exists addr_district text,
  add column if not exists addr_city text,
  add column if not exists addr_country text,
  add column if not exists addr_short text;
alter table public.guardians add column if not exists nationality text;

create table public.student_intake_challenges (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  created_by uuid not null,
  phone text not null,
  code_hash text not null,
  payload jsonb not null,
  attempts integer not null default 0,
  send_status text not null default 'requested',
  expires_at timestamptz not null,
  verified_at timestamptz,
  used_at timestamptz,
  student_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant all on public.student_intake_challenges to service_role;
alter table public.student_intake_challenges enable row level security;
create index student_intake_challenges_actor on public.student_intake_challenges(created_by, created_at desc);

create or replace function public.student_intake_verify(_challenge uuid, _code text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare c student_intake_challenges;
begin
  if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
  select * into c from student_intake_challenges where id=_challenge for update;
  if c.id is null or c.created_by<>auth.uid() or not can_edit_students(c.school_id) then raise exception 'غير مصرح' using errcode='42501'; end if;
  if c.used_at is not null then return jsonb_build_object('error','used'); end if;
  if c.verified_at is not null then return jsonb_build_object('ok',true); end if;
  if c.send_status<>'accepted' then return jsonb_build_object('error','not_sent'); end if;
  if c.attempts>=5 then return jsonb_build_object('error','locked'); end if;
  if c.expires_at<now() then return jsonb_build_object('error','expired'); end if;
  if c.code_hash = encode(sha256(convert_to(c.id::text||':'||coalesce(_code,''),'UTF8')),'hex') then
    update student_intake_challenges set verified_at=now(), updated_at=now() where id=c.id;
    return jsonb_build_object('ok',true);
  end if;
  update student_intake_challenges set attempts=attempts+1, updated_at=now() where id=c.id;
  return jsonb_build_object('error', case when c.attempts+1>=5 then 'locked' else 'wrong' end, 'left', greatest(0, 4-c.attempts));
end $$;

create or replace function public.student_intake_save(_challenge uuid, _year uuid, _section uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare c student_intake_challenges; s jsonb; g jsonb; a jsonb; sid uuid; gid uuid; no text;
begin
  if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
  select * into c from student_intake_challenges where id=_challenge for update;
  if c.id is null or c.created_by<>auth.uid() or not can_edit_students(c.school_id) then raise exception 'غير مصرح' using errcode='42501'; end if;
  if c.used_at is not null then raise exception 'تم حفظ هذا الطلب من قبل'; end if;
  if c.verified_at is null then raise exception 'لم يؤكد ولي الأمر البيانات بعد'; end if;
  if c.verified_at < now() - interval '2 hours' then raise exception 'انتهت مدة التأكيد، أعد إرسال الرمز لولي الأمر'; end if;
  s := c.payload->'student'; g := c.payload->'guardian'; a := c.payload->'address';
  insert into students(school_id, full_name, display_name, national_id, birth_date, gender, status, name_en, nationality, addr_street, addr_district, addr_city, addr_country, addr_short)
  values (c.school_id, btrim(s->>'full_name'), nullif(btrim(coalesce(s->>'display_name','')),''), s->>'national_id', (s->>'birth_date')::date, s->>'gender', 'active',
    nullif(btrim(coalesce(s->>'name_en','')),''), s->>'nationality',
    nullif(btrim(coalesce(a->>'street','')),''), nullif(btrim(coalesce(a->>'district','')),''), nullif(btrim(coalesce(a->>'city','')),''), nullif(btrim(coalesce(a->>'country','')),''), nullif(btrim(coalesce(a->>'short','')),''))
  returning id into sid;
  select u.guardian_id into gid from upsert_student_guardian(sid, g->>'full_name', c.phone, g->>'national_id', g->>'relationship') u;
  update guardians set nationality=g->>'nationality' where id=gid and nationality is null;
  if _section is not null then perform student_place_year(sid, _section, _year); end if;
  update student_intake_challenges set used_at=now(), student_id=sid, updated_at=now() where id=c.id;
  select student_no into no from students where id=sid;
  return jsonb_build_object('student_id', sid, 'student_no', no, 'guardian_id', gid);
end $$;

create or replace function public.student_intake_due(_school uuid, _year uuid, _grade uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare r record;
begin
  if auth.uid() is null or not can_edit_students(_school) then raise exception 'غير مصرح' using errcode='42501'; end if;
  select p.due1, p.due2 into r from sf_prices p where p.school_id=_school and p.year_id=_year and p.grade_id=_grade and p.kind='tuition' order by p.updated_at desc limit 1;
  if not found then return jsonb_build_object('priced', false); end if;
  return jsonb_build_object('priced', true, 'due1', r.due1, 'due2', r.due2);
end $$;

revoke all on function public.student_intake_verify(uuid,text) from public, anon;
revoke all on function public.student_intake_save(uuid,uuid,uuid) from public, anon;
revoke all on function public.student_intake_due(uuid,uuid,uuid) from public, anon;
grant execute on function public.student_intake_verify(uuid,text) to authenticated;
grant execute on function public.student_intake_save(uuid,uuid,uuid) to authenticated;
grant execute on function public.student_intake_due(uuid,uuid,uuid) to authenticated;