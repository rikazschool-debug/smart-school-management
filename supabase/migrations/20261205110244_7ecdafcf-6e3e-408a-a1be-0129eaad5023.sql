create or replace function public.ad_transfer_create_options(_student uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare st students; o uuid;
begin
  select * into st from students where id=_student;
  o:=school_org(st.school_id);
  if st.id is null or not can_place_students(st.school_id) or not section_enabled(o,'admissions') then
    raise exception 'الطالب غير موجود أو خارج نطاقك' using errcode='42501';
  end if;
  return jsonb_build_object(
    'student',jsonb_build_object('id',st.id,'name',st.full_name,'school',st.school_id,'school_name',(select name from schools where id=st.school_id),
      'has_active_enrollment',exists(select 1 from enrollments where student_id=st.id and status='active')),
    'schools',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name),'[]'::jsonb)
      from schools s where s.org_id=o and s.id<>st.school_id and s.is_active and s.kind='school'));
end $$;

create or replace function public.ad_transfer_create(_student uuid, _to_school uuid, _effective date, _reason text, _key text)
returns uuid language plpgsql security definer set search_path=public as $$
declare st students; en enrollments; t ad_transfers; existing uuid; n int; y int := extract(year from now() at time zone 'Asia/Riyadh'); o uuid;
begin
  select * into st from students where id=_student for update;
  o:=school_org(st.school_id);
  if st.id is null or not can_place_students(st.school_id) or not section_enabled(o,'admissions') then
    raise exception 'الطالب غير موجود أو خارج نطاقك' using errcode='42501';
  end if;
  if length(coalesce(_key,''))<8 then raise exception 'مفتاح الطلب مطلوب'; end if;
  select id into existing from ad_transfers where client_key=_key and org_id=o;
  if existing is not null then return existing; end if;
  if st.status<>'active' then raise exception 'لا يمكن نقل طالب غير موجود'; end if;
  select * into en from enrollments where student_id=st.id and status='active' order by created_at desc limit 1;
  if en.id is null then raise exception 'لا يوجد قيد نشط للطالب'; end if;
  if exists(select 1 from student_withdrawals where enrollment_id=en.id) then raise exception 'الطالب لديه انسحاب مسجل'; end if;
  if _to_school is null or _to_school=st.school_id or school_org(_to_school) is distinct from o
     or not exists(select 1 from schools where id=_to_school and is_active and kind='school') then
    raise exception 'اختر مدرسة أخرى نشطة من المجموعة نفسها';
  end if;
  if _effective is null or _effective<school_today() then raise exception 'تاريخ السريان لا يمكن أن يكون في الماضي'; end if;
  if length(trim(coalesce(_reason,'')))<3 then raise exception 'سبب النقل مطلوب'; end if;
  if exists(select 1 from ad_transfers where student_id=st.id and status in ('pending','accepted')) then
    raise exception 'يوجد طلب نقل مفتوح لهذا الطالب';
  end if;
  insert into ad_counters(org_id,yr,n) values(o,y,1)
    on conflict(org_id,yr) do update set n=ad_counters.n+1 returning ad_counters.n into n;
  insert into ad_transfers(org_id,ref,student_id,from_school_id,to_school_id,from_enrollment_id,from_year_id,effective_date,reason,requested_by,client_key)
    values(o,'TRF-'||y||'-'||lpad(n::text,5,'0'),st.id,st.school_id,_to_school,en.id,en.year_id,_effective,left(trim(_reason),2000),auth.uid(),_key)
    returning * into t;
  perform _ad_transfer_event(t.id,'create',t.reason,null,jsonb_build_object('status',t.status,'to_school',_to_school,'effective_date',_effective),_key);
  perform _access_audit(t.org_id,t.from_school_id,'student_transfer_request',st.user_id,null,null,jsonb_build_object('school',t.from_school_id),jsonb_build_object('transfer',t.id,'school',t.to_school_id,'effective_date',t.effective_date),t.reason);
  return t.id;
end $$;
revoke all on function public.ad_transfer_create_options(uuid),public.ad_transfer_create(uuid,uuid,date,text,text) from public,anon;
grant execute on function public.ad_transfer_create_options(uuid),public.ad_transfer_create(uuid,uuid,date,text,text) to authenticated;
