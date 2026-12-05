create table public.ad_transfers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  ref text not null unique,
  student_id uuid not null references public.students(id) on delete restrict,
  from_school_id uuid not null references public.schools(id) on delete restrict,
  to_school_id uuid not null references public.schools(id) on delete restrict,
  from_enrollment_id uuid not null references public.enrollments(id) on delete restrict,
  from_year_id uuid not null references public.academic_years(id) on delete restrict,
  to_year_id uuid references public.academic_years(id) on delete restrict,
  to_section_id uuid references public.sections(id) on delete restrict,
  to_enrollment_id uuid references public.enrollments(id) on delete restrict,
  effective_date date not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled','completed')),
  requested_by uuid not null,
  decided_by uuid,
  decided_at timestamptz,
  decision_note text,
  completed_at timestamptz,
  rev int not null default 1,
  client_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ad_transfers_org_schools_idx on public.ad_transfers(org_id, from_school_id, to_school_id, status);
create index ad_transfers_student_idx on public.ad_transfers(student_id, created_at desc);
create unique index ad_transfers_one_open_idx on public.ad_transfers(student_id) where status in ('pending','accepted');
grant all on public.ad_transfers to service_role;
revoke all on public.ad_transfers from public, anon, authenticated;
alter table public.ad_transfers enable row level security;

create table public.ad_transfer_events (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.ad_transfers(id) on delete cascade,
  actor uuid,
  action text not null,
  body text,
  before jsonb,
  after jsonb,
  client_key text,
  created_at timestamptz not null default now(),
  unique(transfer_id, client_key)
);
create index ad_transfer_events_transfer_idx on public.ad_transfer_events(transfer_id, created_at desc);
grant all on public.ad_transfer_events to service_role;
revoke all on public.ad_transfer_events from public, anon, authenticated;
alter table public.ad_transfer_events enable row level security;

create or replace function public._ad_transfer_read(t public.ad_transfers, _uid uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select _uid is not null and section_enabled(t.org_id,'admissions')
    and (can_place_students(t.from_school_id) or can_place_students(t.to_school_id))
$$;

create or replace function public._ad_transfer_event(_transfer uuid, _action text, _body text, _before jsonb, _after jsonb, _key text default null)
returns void language sql security definer set search_path=public as $$
  insert into public.ad_transfer_events(transfer_id,actor,action,body,before,after,client_key)
  values(_transfer,auth.uid(),_action,left(_body,2000),_before,_after,nullif(_key,''))
$$;

create or replace function public._ad_transfer_row(t public.ad_transfers)
returns jsonb language sql stable security definer set search_path=public as $$
  select to_jsonb(t) || jsonb_build_object(
    'student_name',(select full_name from students where id=t.student_id),
    'from_school_name',(select name from schools where id=t.from_school_id),
    'to_school_name',(select name from schools where id=t.to_school_id),
    'from_year_name',(select name from academic_years where id=t.from_year_id),
    'to_year_name',(select name from academic_years where id=t.to_year_id),
    'from_grade_name',(select g.name from enrollments e join sections s on s.id=e.section_id join grades g on g.id=s.grade_id where e.id=t.from_enrollment_id),
    'from_section_name',(select s.name from enrollments e join sections s on s.id=e.section_id where e.id=t.from_enrollment_id),
    'to_grade_name',(select g.name from sections s join grades g on g.id=s.grade_id where s.id=t.to_section_id),
    'to_section_name',(select name from sections where id=t.to_section_id),
    'requested_by_name',_adm_name(t.requested_by),
    'decided_by_name',_adm_name(t.decided_by))
$$;

create or replace function public.ad_transfer_create_options(_student uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare st students;
begin
  select * into st from students where id=_student;
  if st.id is null or not can_place_students(st.school_id) or not section_enabled(st.school_id,'admissions') then
    raise exception 'الطالب غير موجود أو خارج نطاقك' using errcode='42501';
  end if;
  return jsonb_build_object(
    'student',jsonb_build_object('id',st.id,'name',st.full_name,'school',st.school_id,'school_name',(select name from schools where id=st.school_id),
      'has_active_enrollment',exists(select 1 from enrollments where student_id=st.id and status='active')),
    'schools',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name),'[]'::jsonb)
      from schools s where s.org_id=st.school_id and s.id<>st.school_id and s.is_active and s.kind='school'));
end $$;

create or replace function public.ad_transfer_create(_student uuid, _to_school uuid, _effective date, _reason text, _key text)
returns uuid language plpgsql security definer set search_path=public as $$
declare st students; en enrollments; t ad_transfers; existing uuid; n int; y int := extract(year from now() at time zone 'Asia/Riyadh');
begin
  select * into st from students where id=_student for update;
  if st.id is null or not can_place_students(st.school_id) or not section_enabled(st.school_id,'admissions') then
    raise exception 'الطالب غير موجود أو خارج نطاقك' using errcode='42501';
  end if;
  if length(coalesce(_key,''))<8 then raise exception 'مفتاح الطلب مطلوب'; end if;
  select id into existing from ad_transfers where client_key=_key and org_id=st.school_id;
  if existing is not null then return existing; end if;
  if st.status<>'active' then raise exception 'لا يمكن نقل طالب غير موجود'; end if;
  select * into en from enrollments where student_id=st.id and status='active' order by created_at desc limit 1;
  if en.id is null then raise exception 'لا يوجد قيد نشط للطالب'; end if;
  if exists(select 1 from student_withdrawals where enrollment_id=en.id) then raise exception 'الطالب لديه انسحاب مسجل'; end if;
  if _to_school is null or _to_school=st.school_id or school_org(_to_school) is distinct from st.school_id
     or not exists(select 1 from schools where id=_to_school and is_active and kind='school') then
    raise exception 'اختر مدرسة أخرى نشطة من المجموعة نفسها';
  end if;
  if _effective is null or _effective<school_today() then raise exception 'تاريخ السريان لا يمكن أن يكون في الماضي'; end if;
  if length(trim(coalesce(_reason,'')))<3 then raise exception 'سبب النقل مطلوب'; end if;
  if exists(select 1 from ad_transfers where student_id=st.id and status in ('pending','accepted')) then
    raise exception 'يوجد طلب نقل مفتوح لهذا الطالب';
  end if;
  insert into ad_counters(org_id,yr,n) values(st.school_id,y,1)
    on conflict(org_id,yr) do update set n=ad_counters.n+1 returning ad_counters.n into n;
  insert into ad_transfers(org_id,ref,student_id,from_school_id,to_school_id,from_enrollment_id,from_year_id,effective_date,reason,requested_by,client_key)
    values(st.school_id,'TRF-'||y||'-'||lpad(n::text,5,'0'),st.id,st.school_id,_to_school,en.id,en.year_id,_effective,left(trim(_reason),2000),auth.uid(),_key)
    returning * into t;
  perform _ad_transfer_event(t.id,'create',t.reason,null,jsonb_build_object('status',t.status,'to_school',_to_school,'effective_date',_effective),_key);
  perform _access_audit(t.org_id,t.from_school_id,'student_transfer_request',st.user_id,null,null,jsonb_build_object('school',t.from_school_id),jsonb_build_object('transfer',t.id,'school',t.to_school_id,'effective_date',t.effective_date),t.reason);
  return t.id;
end $$;

create or replace function public.ad_transfer_options(_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare t ad_transfers; y academic_years; grades jsonb;
begin
  select * into t from ad_transfers where id=_id;
  if t.id is null or not _ad_transfer_read(t,auth.uid()) or not can_place_students(t.to_school_id) then
    raise exception 'الطلب غير موجود أو خارج نطاقك' using errcode='42501';
  end if;
  select * into y from academic_years where school_id=t.to_school_id and is_current and status='current' order by start_date desc limit 1;
  if y.id is null then raise exception 'لا يوجد عام حالي معتمد في المدرسة المستقبلة'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',st.name||' / '||g.name,
      'sections',(select coalesce(jsonb_agg(jsonb_build_object('id',se.id,'name',se.name,'capacity',se.capacity,
        'count',(select count(*) from enrollments en where en.section_id=se.id and en.status='active')) order by se.name),'[]'::jsonb)
        from sections se where se.year_id=y.id and se.grade_id=g.id)) order by st.sort_order,g.sort_order),'[]'::jsonb)
    into grades
    from school_year_grades syg join grades g on g.id=syg.grade_id join stages st on st.id=g.stage_id
    where syg.year_id=y.id and syg.school_id=t.to_school_id and g.available and st.available;
  return jsonb_build_object('year',jsonb_build_object('id',y.id,'name',y.name),'grades',grades);
end $$;

create or replace function public._ad_transfer_finalize(_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare t ad_transfers; st students; en enrollments; sec sections; y academic_years; new_en uuid; n int;
begin
  select * into t from ad_transfers where id=_id for update;
  if t.id is null or t.status<>'accepted' or t.effective_date>school_today() then return; end if;
  select * into st from students where id=t.student_id for update;
  select * into en from enrollments where id=t.from_enrollment_id for update;
  select * into sec from sections where id=t.to_section_id for update;
  select * into y from academic_years where id=t.to_year_id;
  if st.id is null or st.school_id<>t.from_school_id or st.status<>'active' or en.id is null or en.status<>'active' then
    raise exception 'تغيّر قيد الطالب؛ راجع طلب النقل قبل تنفيذه';
  end if;
  if sec.id is null or sec.school_id<>t.to_school_id or sec.year_id<>t.to_year_id or y.id is null or y.status='closed'
     or school_org(t.to_school_id) is distinct from t.org_id
     or not exists(select 1 from schools where id=t.to_school_id and is_active and kind='school')
     or not _grade_offered(y.id,sec.grade_id) then
    raise exception 'المدرسة أو الشعبة المستقبلة لم تعد متاحة';
  end if;
  if sec.capacity is not null then
    select count(*) into n from enrollments where section_id=sec.id and status='active';
    if n>=sec.capacity then raise exception 'اكتملت سعة الشعبة المستقبلة'; end if;
  end if;
  update enrollments set status='ended',end_date=greatest(start_date,t.effective_date) where id=en.id;
  update students set school_id=t.to_school_id,status='active' where id=st.id;
  insert into enrollments(school_id,student_id,section_id,year_id,status,start_date)
    values(t.to_school_id,st.id,sec.id,y.id,'active',greatest(t.effective_date,y.start_date)) returning id into new_en;
  update ad_transfers set status='completed',to_enrollment_id=new_en,completed_at=now(),rev=rev+1,updated_at=now() where id=t.id;
  perform _ad_transfer_event(t.id,'complete','تم تنفيذ النقل بالمعرّف نفسه',jsonb_build_object('school',t.from_school_id,'enrollment',en.id),jsonb_build_object('school',t.to_school_id,'enrollment',new_en,'student',st.id),null);
  perform _access_audit(t.org_id,t.to_school_id,'student_transfer_complete',st.user_id,null,null,jsonb_build_object('school',t.from_school_id,'enrollment',en.id),jsonb_build_object('transfer',t.id,'student',st.id,'school',t.to_school_id,'enrollment',new_en),'تنفيذ النقل الداخلي');
end $$;

create or replace function public.ad_transfer_act(_id uuid, _rev int, _action text, _p jsonb, _key text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare t ad_transfers; sec sections; y academic_years; note text:=nullif(trim(coalesce(_p->>'note',_p->>'reason','')),''); n int;
begin
  select * into t from ad_transfers where id=_id for update;
  if t.id is null or not _ad_transfer_read(t,auth.uid()) then raise exception 'الطلب غير موجود أو خارج نطاقك' using errcode='42501'; end if;
  if _key is not null and exists(select 1 from ad_transfer_events where transfer_id=_id and client_key=_key) then return ad_transfer_get(_id); end if;
  if _rev is distinct from t.rev then raise exception 'تغيّر الطلب من شخص آخر — حدّث الصفحة ثم أعد المحاولة' using errcode='40001'; end if;
  if _action='accept' then
    if t.status<>'pending' then raise exception 'الطلب ليس بانتظار القبول'; end if;
    if not can_place_students(t.to_school_id) then raise exception 'القبول من صلاحية المدرسة المستقبلة' using errcode='42501'; end if;
    select * into y from academic_years where school_id=t.to_school_id and is_current and status='current' order by start_date desc limit        1;
    if y.id is null or not year_writable(y.id) then raise exception 'لا يوجد عام حالي قابل للتسكين في المدرسة المستقبلة'; end if;
    select * into sec from sections where id=nullif(_p->>'section','')::uuid and school_id=t.to_school_id and year_id=y.id for update;
    if sec.id is null or not _grade_offered(y.id,sec.grade_id) then raise exception 'اختر الصف والشعبة من هيكل المدرسة المستقبلة'; end if;
    if sec.capacity is not null then
      select count(*) into n from enrollments where section_id=sec.id and status='active';
      if n>=sec.capacity then raise exception 'اكتملت سعة الشعبة المستقبلة'; end if;
    end if;
    update ad_transfers set status='accepted',to_year_id=y.id,to_section_id=sec.id,decided_by=auth.uid(),decided_at=now(),decision_note=note,rev=rev+1,updated_at=now() where id=t.id;
    perform _ad_transfer_event(t.id,'accept',note,jsonb_build_object('status',t.status),jsonb_build_object('status','accepted','year',y.id,'section',sec.id),_key);
    perform _access_audit(t.org_id,t.to_school_id,'student_transfer_accept',null,null,null,jsonb_build_object('status',t.status),jsonb_build_object('transfer',t.id,'section',sec.id,'effective_date',t.effective_date),note);
    if t.effective_date<=school_today() then perform _ad_transfer_finalize(t.id); end if;
  elsif _action='reject' then
    if t.status<>'pending' then raise exception 'الطلب ليس بانتظار القرار'; end if;
    if not can_place_students(t.to_school_id) then raise exception 'الرفض من صلاحية المدرسة المستقبلة' using errcode='42501'; end if;
    if note is null then raise exception 'سبب الرفض مطلوب'; end if;
    update ad_transfers set status='rejected',decided_by=auth.uid(),decided_at=now(),decision_note=note,rev=rev+1,updated_at=now() where id=t.id;
    perform _ad_transfer_event(t.id,'reject',note,jsonb_build_object('status',t.status),jsonb_build_object('status','rejected'),_key);
    perform _access_audit(t.org_id,t.to_school_id,'student_transfer_reject',null,null,null,jsonb_build_object('status',t.status),jsonb_build_object('transfer',t.id,'status','rejected'),note);
  elsif _action='cancel' then
    if t.status not in ('pending','accepted') then raise exception 'لا يمكن إلغاء هذا الطلب'; end if;
    if not can_place_students(t.from_school_id) then raise exception 'الإلغاء من صلاحية المدرسة المرسلة' using errcode='42501'; end if;
    if note is null then raise exception 'سبب الإلغاء مطلوب'; end if;
    update ad_transfers set status='cancelled',decision_note=note,rev=rev+1,updated_at=now() where id=t.id;
    perform _ad_transfer_event(t.id,'cancel',note,jsonb_build_object('status',t.status),jsonb_build_object('status','cancelled'),_key);
    perform _access_audit(t.org_id,t.from_school_id,'student_transfer_cancel',null,null,null,jsonb_build_object('status',t.status),jsonb_build_object('transfer',t.id,'status','cancelled'),note);
  else
    raise exception 'إجراء غير معروف';
  end if;
  return ad_transfer_get(_id);
end $$;

create or replace function public.ad_transfer_get(_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare t ad_transfers;
begin
  select * into t from ad_transfers where id=_id;
  if t.id is null or not _ad_transfer_read(t,auth.uid()) then raise exception 'الطلب غير موجود أو خارج نطاقك' using errcode='42501'; end if;
  if t.status='accepted' and t.effective_date<=school_today() and can_place_students(t.to_school_id) then
    perform _ad_transfer_finalize(t.id);
    select * into t from ad_transfers where id=_id;
  end if;
  return jsonb_build_object('transfer',_ad_transfer_row(t),
    'caps',jsonb_build_object('accept',t.status='pending' and can_place_students(t.to_school_id),'reject',t.status='pending' and can_place_students(t.to_school_id),'cancel',t.status in ('pending','accepted') and can_place_students(t.from_school_id)),
    'options',case when t.status='pending' and can_place_students(t.to_school_id) then ad_transfer_options(t.id) else null end,
    'events',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'action',e.action,'body',e.body,'before',e.before,'after',e.after,'actor',_adm_name(e.actor),'at',e.created_at) order by e.created_at desc),'[]'::jsonb) from ad_transfer_events e where e.transfer_id=t.id));
end $$;

create or replace function public.ad_transfer_list(_org uuid, _direction text, _status text default null, _q text default null, _limit int default 25, _offset int default 0)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare tot int; rows jsonb; q text:=nullif(trim(coalesce(_q,'')),'');
begin
  if not section_enabled(_org,'admissions') then raise exception 'القسم معلّق لمؤسستك' using errcode='42501'; end if;
  if _direction not in ('outgoing','incoming') then raise exception 'اتجاه غير صالح'; end if;
  _limit:=least(greatest(_limit,1),200);
  with v as (
    select t.* from ad_transfers t where t.org_id=_org and _ad_transfer_read(t,auth.uid())
      and ((_direction='outgoing' and can_place_students(t.from_school_id)) or (_direction='incoming' and can_place_students(t.to_school_id)))
      and (_status is null or t.status=_status)
      and (q is null or t.ref ilike '%'||q||'%' or exists(select 1 from students s where s.id=t.student_id and s.full_name ilike '%'||q||'%')))
  select count(*)::int,coalesce((select jsonb_agg(_ad_transfer_row(x) order by x.created_at desc) from (select * from v order by created_at desc limit _limit offset _offset) x),'[]'::jsonb)
    into tot,rows from v;
  return jsonb_build_object('total',tot,'rows',rows);
end $$;

create or replace function public.ad_transfer_tick()
returns int language plpgsql security definer set search_path=public as $$
declare t ad_transfers; n int:=0;
begin
  for t in select * from ad_transfers where status='accepted' and effective_date<=school_today() order by created_at loop
    perform _ad_transfer_finalize(t.id); n:=n+1;
  end loop;
  return n;
end $$;

revoke all on function public._ad_transfer_read(ad_transfers,uuid),public._ad_transfer_event(uuid,text,text,jsonb,jsonb,text),public._ad_transfer_row(ad_transfers),public._ad_transfer_finalize(uuid),public.ad_transfer_tick() from public,anon,authenticated;
revoke all on function public.ad_transfer_create_options(uuid),public.ad_transfer_create(uuid,uuid,date,text,text),public.ad_transfer_options(uuid),public.ad_transfer_act(uuid,int,text,jsonb,text),public.ad_transfer_get(uuid),public.ad_transfer_list(uuid,text,text,text,int,int) from public,anon;
grant execute on function public.ad_transfer_create_options(uuid),public.ad_transfer_create(uuid,uuid,date,text,text),public.ad_transfer_options(uuid),public.ad_transfer_act(uuid,int,text,jsonb,text),public.ad_transfer_get(uuid),public.ad_transfer_list(uuid,text,text,text,int,int) to authenticated;
grant execute on function public.ad_transfer_tick() to service_role;
select cron.schedule('rikaz-ad-transfer-due','5 21 * * *',$$select public.ad_transfer_tick()$$);
