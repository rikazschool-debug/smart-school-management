create table public.cr_campaigns (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references organizations(id), school_id uuid not null references schools(id), source_year_id uuid not null references academic_years(id), target_year_id uuid not null references academic_years(id), grade_ids uuid[] not null, deadline timestamptz not null, opened boolean not null default false, created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(school_id,target_year_id)
);
grant all on public.cr_campaigns to service_role;
alter table public.cr_campaigns enable row level security;
create table public.cr_responses (
 id uuid primary key default gen_random_uuid(), campaign_id uuid not null references cr_campaigns(id), org_id uuid not null references organizations(id), student_id uuid not null references students(id), target_year_name text not null, choice text not null check(choice in('stay','transfer','leave')), reason text, destination_school_id uuid references schools(id), transfer_id uuid references ad_transfers(id), transport_type text not null default 'none' check(transport_type in('none','outbound','return','round_trip')), outbound_point text, return_point text, transport_school_id uuid not null references schools(id), transport_state text not null default 'pending' check(transport_state in('pending','reconfirm','confirmed','none')), price_snapshot jsonb, rev integer not null default 1, responded_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(student_id,org_id,target_year_name)
);
grant all on public.cr_responses to service_role;
alter table public.cr_responses enable row level security;
create table public.cr_events (
 id uuid primary key default gen_random_uuid(), campaign_id uuid not null references cr_campaigns(id), response_id uuid references cr_responses(id), actor uuid not null references auth.users(id), action text not null, before_data jsonb, after_data jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
grant all on public.cr_events to service_role;
alter table public.cr_events enable row level security;
create index cr_response_campaign on cr_responses(campaign_id);
create index cr_response_transport on cr_responses(transport_school_id,transport_state);
create index cr_event_campaign on cr_events(campaign_id,created_at);
create function public._cr_manage(_school uuid) returns boolean language sql stable security definer set search_path=public as $$ select _ad_ok(auth.uid(),_school,'decide') $$;
create function public._cr_read(_school uuid) returns boolean language sql stable security definer set search_path=public as $$ select can_manage_students(_school) and (_ad_ok(auth.uid(),_school,'view') or _ad_ok(auth.uid(),_school,'view_branch')) $$;
create function public._cr_eligible(_campaign uuid,_student uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from cr_campaigns c join schools sc on sc.id=c.school_id join organizations o on o.id=c.org_id join students s on s.id=_student and s.school_id=c.school_id and s.status='active' join enrollments e on e.student_id=s.id and e.school_id=c.school_id and e.year_id=c.source_year_id and e.status='active' join sections se on se.id=e.section_id where c.id=_campaign and sc.is_active and o.is_active and section_enabled(c.org_id,'admissions') and se.grade_id=any(c.grade_ids) and not exists(select 1 from student_withdrawals w where w.enrollment_id=e.id))
$$;
create function public.cr_campaign_save(_school uuid,_year uuid,_grades uuid[],_deadline text,_opened boolean) returns uuid language plpgsql security definer set search_path=public as $$
 declare y academic_years; src academic_years; c cr_campaigns; old jsonb; dl timestamptz;
 begin
 if not _cr_manage(_school) then raise exception 'غير مصرح بإدارة استقبال الردود' using errcode='42501'; end if;
 select * into y from academic_years where id=_year and school_id=_school and status<>'closed' and available;
 select * into src from academic_years where school_id=_school and is_current and status='current';
 if y.id is null or src.id is null or y.id=src.id or y.start_date<=src.start_date then raise exception 'اختر العام الجديد المسجل في المجموعة، دون تغيير العام الحالي'; end if;
 if coalesce(cardinality(_grades),0)=0 or exists(select 1 from unnest(_grades) g where not _grade_offered(src.id,g)) then raise exception 'اختر الصفوف من هيكل العام الحالي'; end if;
 dl:=_deadline::timestamp at time zone 'Asia/Riyadh';
 if _opened and dl<=clock_timestamp() then raise exception 'آخر موعد يجب أن يكون في المستقبل بتوقيت الرياض'; end if;
 select to_jsonb(x) into old from cr_campaigns x where x.school_id=_school and x.target_year_id=_year;
 insert into cr_campaigns(org_id,school_id,source_year_id,target_year_id,grade_ids,deadline,opened,created_by) values(school_org(_school),_school,src.id,_year,_grades,dl,_opened,auth.uid()) on conflict(school_id,target_year_id) do update set grade_ids=excluded.grade_ids,deadline=excluded.deadline,opened=excluded.opened,updated_at=now() returning * into c;
 insert into cr_events(campaign_id,actor,action,before_data,after_data) values(c.id,auth.uid(),'campaign_save',old,to_jsonb(c)); return c.id;
 end $$;
create function public.cr_staff(_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
 begin
 if not _cr_read(_school) then raise exception 'خارج نطاق المدرسة' using errcode='42501'; end if;
 return jsonb_build_object('can_manage',_cr_manage(_school),'campaigns',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('year_name',y.name,'can_reply',c.opened and c.deadline>now()) order by y.start_date desc) from cr_campaigns c join academic_years y on y.id=c.target_year_id where c.school_id=_school),'[]'::jsonb),'years',coalesce((select jsonb_agg(jsonb_build_object('id',y.id,'name',y.name)) from academic_years y where y.school_id=_school and y.available and y.status<>'closed' and y.start_date>(select start_date from academic_years where school_id=_school and is_current)),'[]'::jsonb),'grades',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',st.name||' / '||g.name,'stage_id',st.id,'stage',st.name)) from academic_years y join school_year_grades sy on sy.year_id=y.id join grades g on g.id=sy.grade_id join stages st on st.id=g.stage_id where y.school_id=_school and y.is_current),'[]'::jsonb));
 end $$;
create function public.cr_roster(_campaign uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
 declare c cr_campaigns;
 begin select * into c from cr_campaigns where id=_campaign; if c.id is null or not _cr_read(c.school_id) then raise exception 'خارج نطاق المدرسة' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('student_id',s.id,'name',s.full_name,'grade_id',g.id,'grade',g.name,'stage_id',st.id,'stage',st.name,'response',to_jsonb(r),'transfer_status',t.status) order by st.sort_order,g.sort_order,s.full_name) from students s join lateral(select e.* from enrollments e where e.student_id=s.id and e.year_id=c.source_year_id and e.status='active' order by e.created_at desc limit 1) e on true join sections se on se.id=e.section_id join grades g on g.id=se.grade_id join stages st on st.id=g.stage_id left join cr_responses r on r.campaign_id=c.id and r.student_id=s.id left join ad_transfers t on t.id=r.transfer_id where s.school_id=c.school_id and _cr_eligible(c.id,s.id)),'[]'::jsonb); end $$;
create function public.cr_options(_campaign uuid,_student uuid,_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
 declare c cr_campaigns; y academic_years;
 begin select * into c from cr_campaigns where id=_campaign;
 if c.id is null or not is_guardian_of(_student) or not (_cr_eligible(c.id,_student) or exists(select 1 from cr_responses r where r.campaign_id=c.id and r.student_id=_student)) then raise exception 'الابن غير موثق أو غير مؤهل' using errcode='42501'; end if;
 if not exists(select 1 from schools where id=_school and org_id=c.org_id and is_active and kind='school') then raise exception 'مدرسة خارج المجموعة' using errcode='42501'; end if;
 select * into y from academic_years where school_id=_school and name=(select name from academic_years where id=c.target_year_id) and status<>'closed' and available;
 return jsonb_build_object('year_id',y.id,'prices',coalesce((select jsonb_agg(jsonb_build_object('transport_type',p.transport_type,'term1',p.term1,'term2',p.term2)) from sf_prices p where p.school_id=_school and p.year_id=y.id and p.kind='transport' and p.status='approved'),'[]'::jsonb)); end $$;
create function public.cr_family() returns jsonb language plpgsql stable security definer set search_path=public as $$
 begin
 if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('campaign_id',c.id,'student_id',s.id,'student',s.full_name,'school_id',c.school_id,'school',sc.name,'grade',g.name,'year',y.name,'deadline',c.deadline,'can_reply',c.opened and c.deadline>now() and _cr_eligible(c.id,s.id),'response',to_jsonb(r),'transfer',case when t.id is not null then jsonb_build_object('id',t.id,'ref',t.ref,'status',t.status,'school',ds.name,'grade',tg.name,'section',ts.name) end,'enrollment',case when pi.id is not null then jsonb_build_object('school',ps.name,'grade',pg.name,'section',pse.name,'action',pi.action) end,'schools',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name)) from schools d where d.org_id=c.org_id and d.is_active and d.kind='school' and d.id<>c.school_id and exists(select 1 from academic_years dy where dy.school_id=d.id and dy.name=y.name and dy.status<>'closed' and dy.available)),'[]'::jsonb)) order by sc.name,s.full_name)
 from cr_campaigns c join schools sc on sc.id=c.school_id join organizations o on o.id=c.org_id join academic_years y on y.id=c.target_year_id join students s on is_guardian_of(s.id) left join cr_responses r on r.campaign_id=c.id and r.student_id=s.id left join enrollments e on e.id=(select en.id from enrollments en where en.student_id=s.id and en.year_id=c.source_year_id order by en.created_at desc limit 1) left join sections se on se.id=e.section_id left join grades g on g.id=se.grade_id left join ad_transfers t on t.id=r.transfer_id left join schools ds on ds.id=t.to_school_id left join sections ts on ts.id=t.to_section_id left join grades tg on tg.id=ts.grade_id left join promo_items pi on pi.student_id=s.id and pi.to_year_id=c.target_year_id left join schools ps on ps.id=coalesce(pi.receiving_school_id,pi.school_id) left join grades pg on pg.id=pi.to_grade_id left join sections pse on pse.id=pi.to_section_id
 where sc.is_active and o.is_active and section_enabled(c.org_id,'admissions') and ((c.opened and _cr_eligible(c.id,s.id)) or r.id is not null)),'[]'::jsonb); end $$;
create function public.cr_reply(_campaign uuid,_student uuid,_rev integer,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
 declare c cr_campaigns; st students; en enrollments; y academic_years; r cr_responses; old jsonb; t ad_transfers; dst uuid:=nullif(_p->>'destination_school_id','')::uuid; ch text:=_p->>'choice'; ty text:=coalesce(_p->>'transport_type','none'); tr uuid; n int; yr int:=extract(year from now() at time zone 'Asia/Riyadh'); price jsonb; ts uuid;
 begin
 select * into c from cr_campaigns where id=_campaign for update;
 if c.id is null or not is_guardian_of(_student) or not _cr_eligible(c.id,_student) then raise exception 'الابن غير موثق أو غير مؤهل' using errcode='42501'; end if;
 if not c.opened or c.deadline<=clock_timestamp() then raise exception 'أُغلق استقبال الردود بتوقيت الرياض'; end if;
 select * into st from students where id=_student for update;
 select * into y from academic_years where id=c.target_year_id;
 select * into r from cr_responses where student_id=_student and org_id=c.org_id and target_year_name=y.name for update;
 if coalesce(r.rev,0)<>_rev then raise exception 'تغيّر الرد؛ حدّث الصفحة' using errcode='40001'; end if;
 if ch is null or ch not in('stay','transfer','leave') or ty not in('none','outbound','return','round_trip') then raise exception 'اختيار غير صالح'; end if;
 if r.transport_state='confirmed' then raise exception 'الاشتراك مؤكد؛ راجع المدرسة قبل تعديل الرد'; end if;
 old:=to_jsonb(r);
 if r.transfer_id is not null then
 select * into t from ad_transfers where id=r.transfer_id for update;
 if t.status='completed' then raise exception 'النقل منفذ؛ راجع المدرسة'; end if;
 if t.status in('pending','accepted') and (ch<>'transfer' or dst is distinct from t.to_school_id) then
 if t.status='accepted' and t.effective_date<=school_today() then raise exception 'بلغ النقل تاريخ السريان؛ راجع المدرسة'; end if;
 update ad_transfers set status='cancelled',decision_note='تعديل رغبة ولي الأمر',rev=rev+1,updated_at=now() where id=t.id;
 perform _ad_transfer_event(t.id,'cancel','تعديل رغبة ولي الأمر',to_jsonb(t),jsonb_build_object('status','cancelled'),null); tr:=null;
 elsif ch='transfer' and t.status in('pending','accepted') then tr:=t.id;
 end if; end if;
 if ch='transfer' then
 if dst is null or dst=c.school_id or not exists(select 1 from schools where id=dst and org_id=c.org_id and is_active and kind='school') then raise exception 'اختر مدرسة مؤهلة داخل المجموعة'; end if;
 if not exists(select 1 from academic_years where school_id=dst and name=y.name and status<>'closed' and available) then raise exception 'العام الجديد غير مجهز بالمدرسة المستقبلة'; end if;
 if tr is null then
 if exists(select 1 from ad_transfers where student_id=_student and status in('pending','accepted')) then raise exception 'يوجد طلب نقل آخر مفتوح للطالب'; end if;
 select * into en from enrollments where student_id=_student and year_id=c.source_year_id and status='active' order by created_at desc limit 1;
 insert into ad_counters(org_id,yr,n) values(c.org_id,yr,1) on conflict(org_id,yr) do update set n=ad_counters.n+1 returning ad_counters.n into n;
 insert into ad_transfers(org_id,ref,student_id,from_school_id,to_school_id,from_enrollment_id,from_year_id,to_year_id,effective_date,reason,requested_by,client_key)
 values(c.org_id,'TRF-'||yr||'-'||lpad(n::text,5,'0'),_student,c.school_id,dst,en.id,en.year_id,(select id from academic_years where school_id=dst and name=y.name and status<>'closed' limit 1),greatest(y.start_date,school_today()),'رغبة ولي الأمر في النقل للعام الجديد',auth.uid(),'continuation:'||gen_random_uuid()) returning id into tr;
 perform _ad_transfer_event(tr,'create','رغبة ولي الأمر للعام الجديد',null,jsonb_build_object('campaign',c.id,'to_school',dst),null);
 end if;
 else dst:=null; tr:=null; end if;
 if ch='leave' then ty:='none'; end if;
 ts:=coalesce(dst,c.school_id);
 select to_jsonb(p) into price from sf_prices p join academic_years ay on ay.id=p.year_id where p.school_id=ts and ay.name=y.name and p.kind='transport' and p.transport_type=ty and p.status='approved';
 insert into cr_responses(campaign_id,org_id,student_id,target_year_name,choice,reason,destination_school_id,transfer_id,transport_type,outbound_point,return_point,transport_school_id,transport_state,price_snapshot,responded_by)
 values(c.id,c.org_id,_student,y.name,ch,left(nullif(trim(_p->>'reason'),''),2000),dst,tr,ty,case when ty in('outbound','round_trip') then left(nullif(trim(_p->>'outbound_point'),''),300) end,case when ty in('return','round_trip') then left(nullif(trim(_p->>'return_point'),''),300) end,ts,case when ty='none' then 'none' else 'pending' end,price,auth.uid())
 on conflict(student_id,org_id,target_year_name) do update set choice=excluded.choice,reason=excluded.reason,destination_school_id=excluded.destination_school_id,transfer_id=excluded.transfer_id,transport_type=excluded.transport_type,outbound_point=excluded.outbound_point,return_point=excluded.return_point,transport_school_id=excluded.transport_school_id,transport_state=excluded.transport_state,price_snapshot=excluded.price_snapshot,responded_by=auth.uid(),rev=cr_responses.rev+1,updated_at=now() returning * into r;
 insert into cr_events(campaign_id,response_id,actor,action,before_data,after_data) values(c.id,r.id,auth.uid(),'reply',old,to_jsonb(r));
 return r.id; end $$;
create function public.cr_promotion(_school uuid,_year uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
 begin if not can_place_students(_school) or not exists(select 1 from academic_years where id=_year and school_id=_school) then raise exception 'غير مصرح' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('student_id',r.student_id,'choice',r.choice,'transport_type',r.transport_type,'updated_at',r.updated_at)) from cr_campaigns c join cr_responses r on r.campaign_id=c.id where c.school_id=_school and c.target_year_id=_year),'[]'::jsonb); end $$;
create function public.cr_transport_list(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
 begin return coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('student',s.full_name,'school',sc.name,'year_id',y.id,'year',y.name,'can_confirm',_sf_ok(sc.id,'transport'),'buses',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'code',b.code,'capacity',b.capacity)) from mt_buses b where b.school_id=sc.id and b.active and b.op_status='available'),'[]'::jsonb)) order by r.updated_at desc) from cr_responses r join students s on s.id=r.student_id join schools sc on sc.id=r.transport_school_id left join academic_years y on y.school_id=sc.id and y.name=r.target_year_name and y.status<>'closed' where r.org_id=_org and r.transport_type<>'none' and (_sf_ok(sc.id,'transport') or _sf_ok(sc.id,'view'))),'[]'::jsonb); end $$;
create function public.cr_transport_confirm(_response uuid,_rev integer,_bus uuid,_term integer) returns void language plpgsql security definer set search_path=public as $$
 declare r cr_responses; y academic_years; c cr_campaigns; p sf_prices;
 begin select * into r from cr_responses where id=_response for update;
 if r.id is null or not _sf_ok(r.transport_school_id,'transport') then raise exception 'غير مصرح بتأكيد الاشتراك' using errcode='42501'; end if;
 if r.rev<>_rev or r.transport_state not in('pending','confirmed') then raise exception 'الرغبة تحتاج تحديثًا أو تأكيد ولي الأمر'; end if;
 if r.choice='leave' or r.transport_type='none' then raise exception 'لا يوجد طلب مواصلات'; end if;
 if r.transfer_id is not null and not exists(select 1 from ad_transfers where id=r.transfer_id and status='completed') then raise exception 'بانتظار تنفيذ النقل واعتماد القيد الجديد'; end if;
 select * into y from academic_years where school_id=r.transport_school_id and name=r.target_year_name and status='current' and is_current;
 if y.id is null or not exists(select 1 from enrollments where student_id=r.student_id and year_id=y.id and school_id=r.transport_school_id and status='active') then raise exception 'بانتظار اعتماد القيد الجديد'; end if;
 select * into p from sf_prices where school_id=r.transport_school_id and year_id=y.id and kind='transport' and transport_type=r.transport_type and status='approved';
 if p.id is null then raise exception 'رسوم المواصلات غير مهيّأة بعد'; end if;
 if r.price_snapshot is distinct from to_jsonb(p) then
 raise exception 'تغيّرت الرسوم؛ يلزم تأكيد ولي الأمر من صفحة الطلبات'; end if;
 if exists(select 1 from sf_transport where student_id=r.student_id and year_id=y.id and term=_term and active) then raise exception 'الاشتراك مسجل؛ راجع السجل القائم دون تكرار'; end if;
 perform sf_transport_save(r.student_id,y.id,_term,jsonb_build_object('active',true,'bus_id',_bus,'transport_type',r.transport_type,'starts',y.start_date));
 update cr_responses set transport_state='confirmed',rev=rev+1,updated_at=now() where id=r.id;
 insert into cr_events(campaign_id,response_id,actor,action,before_data,after_data) values(r.campaign_id,r.id,auth.uid(),'transport_confirm',to_jsonb(r),jsonb_build_object('bus',_bus,'term',_term)); end $$;
-- Existing transfer authority chooses the explicit next-year destination only for continuation requests.
do $$ declare def text; old text:='where school_id=t.to_school_id and is_current and status=''current'''; new text:='where school_id=t.to_school_id and ((t.to_year_id is not null and id=t.to_year_id) or (t.to_year_id is null and is_current and status=''current''))'; begin
 def:=pg_get_functiondef('public.ad_transfer_options(uuid)'::regprocedure); if position(old in def)=0 then raise exception 'Unexpected transfer options definition'; end if; execute replace(def,old,new);
 def:=pg_get_functiondef('public.ad_transfer_act(uuid,integer,text,jsonb,text)'::regprocedure); if position(old in def)=0 then raise exception 'Unexpected transfer action definition'; end if; execute replace(def,old,new);
 def:=pg_get_functiondef('public._ad_transfer_finalize(uuid)'::regprocedure); old:='select * into st from students where id=t.student_id for update;'; new:='if exists(select 1 from cr_responses where transfer_id=t.id) and not exists(select 1 from academic_years where id=t.to_year_id and status=''current'' and is_current) then return; end if; '||old; if position(old in def)=0 then raise exception 'Unexpected finalizer definition'; end if; execute replace(def,old,new);
 end $$;
revoke all on function public._cr_manage(uuid),public._cr_read(uuid),public._cr_eligible(uuid,uuid) from public,anon,authenticated;
grant execute on function public._cr_manage(uuid),public._cr_read(uuid),public._cr_eligible(uuid,uuid) to service_role;
revoke all on function public.cr_campaign_save(uuid,uuid,uuid[],text,boolean),public.cr_staff(uuid),public.cr_roster(uuid),public.cr_options(uuid,uuid,uuid),public.cr_family(),public.cr_reply(uuid,uuid,integer,jsonb),public.cr_promotion(uuid,uuid),public.cr_transport_list(uuid),public.cr_transport_confirm(uuid,integer,uuid,integer) from public,anon;
grant execute on function public.cr_campaign_save(uuid,uuid,uuid[],text,boolean),public.cr_staff(uuid),public.cr_roster(uuid),public.cr_options(uuid,uuid,uuid),public.cr_family(),public.cr_reply(uuid,uuid,integer,jsonb),public.cr_promotion(uuid,uuid),public.cr_transport_list(uuid),public.cr_transport_confirm(uuid,integer,uuid,integer) to authenticated,service_role;