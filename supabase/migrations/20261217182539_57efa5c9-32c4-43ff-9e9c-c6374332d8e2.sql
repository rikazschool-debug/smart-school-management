drop function if exists public.student_intake_save(uuid,uuid,uuid);

create or replace function public.student_intake_save(_challenge uuid, _year uuid, _section uuid, _terms integer[], _due1 date, _due2 date) returns jsonb
language plpgsql security definer set search_path=public as $$
declare c student_intake_challenges; s jsonb; g jsonb; a jsonb; sid uuid; gid uuid; no text; b record; nd date; fees integer := 0; skipped integer := 0;
begin
  if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
  select * into c from student_intake_challenges where id=_challenge for update;
  if c.id is null or c.created_by<>auth.uid() or not can_edit_students(c.school_id) then raise exception 'غير مصرح' using errcode='42501'; end if;
  if c.used_at is not null then raise exception 'تم حفظ هذا الطلب من قبل'; end if;
  if c.verified_at is null then raise exception 'لم يؤكد ولي الأمر البيانات بعد'; end if;
  if c.verified_at < now() - interval '2 hours' then raise exception 'انتهت مدة التأكيد، أعد إرسال الرمز لولي الأمر'; end if;
  if _terms is null or cardinality(_terms)=0 or not _terms <@ array[1,2] then raise exception 'حدّد الفصول الدراسية'; end if;
  s := c.payload->'student'; g := c.payload->'guardian'; a := c.payload->'address';
  insert into students(school_id, full_name, display_name, national_id, birth_date, gender, status, name_en, nationality, addr_street, addr_district, addr_city, addr_country, addr_short)
  values (c.school_id, btrim(s->>'full_name'), nullif(btrim(coalesce(s->>'display_name','')),''), s->>'national_id', (s->>'birth_date')::date, s->>'gender', 'active',
    nullif(btrim(coalesce(s->>'name_en','')),''), s->>'nationality',
    nullif(btrim(coalesce(a->>'street','')),''), nullif(btrim(coalesce(a->>'district','')),''), nullif(btrim(coalesce(a->>'city','')),''), nullif(btrim(coalesce(a->>'country','')),''), nullif(btrim(coalesce(a->>'short','')),''))
  returning id into sid;
  select u.guardian_id into gid from upsert_student_guardian(sid, g->>'full_name', c.phone, g->>'national_id', g->>'relationship') u;
  update guardians set nationality=g->>'nationality' where id=gid and nationality is null;
  if _section is not null then
    perform student_place_year(sid, _section, _year);
    -- tuition created by the placement: keep the chosen terms, stop the others, and store this student's own due dates
    for b in select * from sf_obligations where student_id=sid and year_id=_year and kind='tuition' and status='pending' order by term for update loop
      if not b.term = any(_terms) then
        update sf_obligations set status='void', amount=0, manual_override=true, updated_at=now() where id=b.id;
        perform _sf_event(b.school_id, sid, 'intake_term_skip', b.id, jsonb_build_object('status',b.status,'amount',b.amount), jsonb_build_object('status','void','amount',0,'term',b.term), 'الطالب مسجل لفصل واحد عند التسجيل');
        skipped := skipped + 1;
      else
        fees := fees + 1;
        nd := case when b.term=1 then _due1 else _due2 end;
        if nd is not null and nd is distinct from b.due_date then
          update sf_obligations set due_date=nd, updated_at=now() where id=b.id;
          perform _sf_event(b.school_id, sid, 'due_apply', b.id, jsonb_build_object('due_date',b.due_date), jsonb_build_object('due_date',nd), 'تاريخ الاستحقاق المحدد عند تسجيل الطالب');
        end if;
      end if;
    end loop;
  end if;
  update student_intake_challenges set used_at=now(), student_id=sid, updated_at=now() where id=c.id;
  select student_no into no from students where id=sid;
  return jsonb_build_object('student_id', sid, 'student_no', no, 'guardian_id', gid, 'fees', fees, 'skipped', skipped);
end $$;

revoke all on function public.student_intake_save(uuid,uuid,uuid,integer[],date,date) from public, anon;
grant execute on function public.student_intake_save(uuid,uuid,uuid,integer[],date,date) to authenticated;
create index if not exists student_intake_challenges_school on public.student_intake_challenges(school_id);