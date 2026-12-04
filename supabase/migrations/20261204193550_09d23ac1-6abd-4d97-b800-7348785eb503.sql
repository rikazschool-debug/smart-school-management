alter function private._sv_spec_ok(jsonb) rename to _sv_spec_ok_before_points;
create function private._sv_spec_ok(_spec jsonb) returns void language plpgsql immutable set search_path=public as $$
declare f jsonb;
begin
 perform private._sv_spec_ok_before_points(_spec);
 for f in select x from jsonb_array_elements(coalesce(_spec->'sections','[]')) s,jsonb_array_elements(coalesce(s->'fields','[]')) x loop
  if f ? 'score_mode' and (f->>'score_mode'<>'points' or f->>'type'<>'indicators' or not coalesce((f->>'total')::boolean,false)) then raise exception 'وضع الدرجات المباشرة يحتاج مؤشرات رقمية ومجموعًا'; end if;
  if f->>'score_mode'='points' and exists(select 1 from jsonb_array_elements(coalesce(f->'items','[]')) i where jsonb_typeof(i->'weight')<>'number' or (i->>'weight')::numeric<=0 or (i->>'weight')::numeric<>trunc((i->>'weight')::numeric)) then raise exception 'الدرجات المباشرة تحتاج حدًا أعلى صحيحًا موجبًا لكل بند'; end if;
 end loop;
end $$;
revoke all on function private._sv_spec_ok_before_points(jsonb),private._sv_spec_ok(jsonb) from public,anon,authenticated;
grant execute on function private._sv_spec_ok_before_points(jsonb),private._sv_spec_ok(jsonb) to service_role;

create function private._sv_values_ok(_spec jsonb,_data jsonb) returns void language plpgsql immutable set search_path=public as $$
declare f jsonb; i jsonb; e jsonb; n numeric;
begin
 for f in select x from jsonb_array_elements(coalesce(_spec->'sections','[]')) s,jsonb_array_elements(coalesce(s->'fields','[]')) x where x->>'type'='indicators' and x->>'score_mode'='points' loop
  for i in select value from jsonb_array_elements(coalesce(f->'items','[]')) loop
   e:=_data->(f->>'key')->(i->>'code');
   if coalesce(e->>'level','')<>'' then
    if coalesce(e->>'level','') !~ '^\d+(\.\d+)?$' then raise exception 'درجة «%» يجب أن تكون رقمًا',i->>'label'; end if;
    n:=(e->>'level')::numeric;
    if n<0 or n>(i->>'weight')::numeric then raise exception 'درجة «%» تتجاوز قيمة المؤشر',i->>'label'; end if;
   end if;
  end loop;
 end loop;
end $$;
revoke all on function private._sv_values_ok(jsonb,jsonb) from public,anon,authenticated;
grant execute on function private._sv_values_ok(jsonb,jsonb) to service_role;

create or replace function public.sv_rec_save(_id uuid,_rev int,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare nid uuid; sp jsonb;
begin
 if _id is not null then perform private._sv3_record_guard(_id,true); end if;
 nid:=public._sv_rec_save_stage2(_id,_rev,_p);
 select form_snapshot->'spec' into sp from sv_records where id=nid;
 perform private._sv_values_ok(sp,coalesce(_p->'data','{}'));
 return nid;
end $$;
revoke all on function public.sv_rec_save(uuid,int,jsonb) from public,anon;
grant execute on function public.sv_rec_save(uuid,int,jsonb) to authenticated;

create or replace function private._sv3_plan_snapshot() returns trigger language plpgsql set search_path=public as $$ begin
 if new.form_key in ('improvement_plan','peer_visit_plan') and current_setting('rikaz.sv3_plan',true)='yes' then new.form_snapshot:=jsonb_set(new.form_snapshot,'{spec,sv3_plan}','true'); end if; return new; end $$;

create or replace function public._sv3_plan_save_impl(_id uuid,_rev int,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare r sv_records; id uuid:=_id; sch uuid; par sv_records; k text:=coalesce(_p->>'kind','annual'); y uuid:=nullif(_p->>'year_id','')::uuid; t uuid:=nullif(_p->>'term_id','')::uuid; parent uuid:=nullif(_p->>'parent_id','')::uuid; d jsonb:=coalesce(_p->'data','{}');
begin
 if k not in ('annual','term','weekly','peer') then raise exception 'نوع الخطة غير صالح'; end if;
 if jsonb_typeof(d) is distinct from 'object' or length(d::text)>200000 then raise exception 'بيانات الخطة غير صالحة'; end if;
 if id is null then sch:=(_p->>'school_id')::uuid;
 else select * into r from sv_records where sv_records.id=id for update; sch:=r.school_id;
  if not private._sv3_record_work(r) or not exists(select 1 from sv_plan_details where record_id=id) then raise exception 'لا تملك تعديل الخطة'; end if;
  if r.rev is distinct from _rev then raise exception 'تغيّرت النسخة؛ لم يُحفظ شيء وما كتبته باقٍ أمامك'; end if;
  if r.status not in ('draft','needs_info') then raise exception 'الخطة المعتمدة تحتاج مراجعة موثقة قبل التعديل'; end if;
 end if;
 if y is not null and not exists(select 1 from academic_years where academic_years.id=y and school_id=sch) then raise exception 'العام خارج الفرع'; end if;
 if t is not null and not exists(select 1 from terms where terms.id=t and school_id=sch and year_id=y) then raise exception 'الفصل خارج العام أو الفرع'; end if;
 if parent is not null then select * into par from sv_records where sv_records.id=parent;
  if parent=id or not private._sv3_record_read(par) or par.school_id<>sch or not exists(select 1 from sv_plan_details where record_id=parent and kind=case when k='term' then 'annual' when k='weekly' then 'term' else '' end) then raise exception 'الخطة الأصل خارج النطاق أو ليست من النوع المطلوب'; end if;
 end if;
 if id is null then id:=private._sv3_new_record(sch,case when k='peer' then 'peer_visit_plan' else 'improvement_plan' end,null,d);
 else update sv_records set data=d,rev=rev+1,updated_at=now() where sv_records.id=id returning * into r;
  insert into sv_record_versions(record_id,rev,status,data,actor) values(id,r.rev,r.status,d,auth.uid()); perform private._sv_ev(r.org_id,sch,'record',id,'save',null);
 end if;
 insert into sv_plan_details(record_id,kind,parent_id,year_id,term_id) values(id,k,parent,y,t)
 on conflict(record_id) do update set kind=k,parent_id=parent,year_id=y,term_id=t,updated_at=now();
 return id;
end $$;
revoke all on function public._sv3_plan_save_impl(uuid,int,jsonb) from public,anon,authenticated;
grant execute on function public._sv3_plan_save_impl(uuid,int,jsonb) to service_role;

create or replace function private.sv3_plan_save(_id uuid,_rev int,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare nid uuid; sch uuid; pool jsonb; item jsonb; groupkey text; olddata jsonb; parent sv_plan_details; k text:=coalesce(_p->>'kind','annual'); y uuid:=nullif(_p->>'year_id','')::uuid; t uuid:=nullif(_p->>'term_id','')::uuid; pid uuid:=nullif(_p->>'parent_id','')::uuid; sp jsonb;
begin
 if _id is null then sch:=(_p->>'school_id')::uuid; else select school_id,data into sch,olddata from sv_records where id=_id; end if;
 pool:=private.sv3_pool(sch);
 if pid is not null then select * into parent from sv_plan_details where record_id=pid; if parent.year_id is distinct from y or (k='weekly' and parent.term_id is distinct from t) then raise exception 'الخطة المرتبطة يجب أن تتطابق في العام والفصل'; end if; end if;
 foreach groupkey in array array['goals','actions'] loop
  if _p->'data' ? groupkey and jsonb_typeof(_p->'data'->groupkey) is distinct from 'array' then raise exception 'بنود الخطة غير صالحة'; end if;
  for item in select value from jsonb_array_elements(coalesce(_p->'data'->groupkey,'[]')) loop
   if coalesce(item->>'owner','')<>'' and item->>'owner'<>auth.uid()::text and not exists(select 1 from jsonb_array_elements(pool->'teachers') x where x->>'user_id'=item->>'owner') and not exists(select 1 from jsonb_array_elements(coalesce(olddata->groupkey,'[]')) x where x->>'owner'=item->>'owner') then raise exception 'مسؤول الهدف أو النشاط خارج النطاق الساري'; end if;
   if groupkey='actions' then if coalesce(item->>'state','not_started') not in ('not_started','ongoing','submitted','completed','blocked') then raise exception 'حالة النشاط غير صالحة'; end if; if item->>'state' in ('completed','blocked') and length(trim(coalesce(item->>'proof','')))<3 then raise exception 'إكمال النشاط أو تعذره يحتاج دليلًا أو سببًا'; end if; end if;
  end loop;
 end loop;
 perform set_config('rikaz.sv3_plan','yes',true); nid:=public._sv3_plan_save_impl(_id,_rev,_p); perform set_config('rikaz.sv3_plan','no',true);
 select form_snapshot->'spec' into sp from sv_records where id=nid; perform private._sv_values_ok(sp,coalesce(_p->'data','{}'));
 return nid;
end $$;
revoke all on function private.sv3_plan_save(uuid,int,jsonb) from public,anon;
grant execute on function private.sv3_plan_save(uuid,int,jsonb) to authenticated;

create or replace function public.sv_rec_act(_id uuid,_rev int,_action text,_text text) returns void language plpgsql security definer set search_path=public as $$
declare r sv_records; p sv_plan_details;
begin
 perform private._sv3_record_guard(_id,_action='submit'); select * into r from sv_records where id=_id for update;
 if _action='submit' and exists(select 1 from sv_plan_details where record_id=_id) then select * into p from sv_plan_details where record_id=_id;
  if p.year_id is null or (p.kind not in ('annual','peer') and (p.parent_id is null or p.term_id is null)) then raise exception 'حدد العام والخطة الأصل والفصل عند انطباقهما قبل الإرسال'; end if;
 end if;
 if _action='comment' and r.status='approved' and exists(select 1 from sv_scheduled_visits where record_id=_id) then
  if r.rev is distinct from _rev or not private._sv_is_teacher(r.teacher_id) or length(trim(coalesce(_text,''))) not between 3 and 2000 then raise exception 'التعقيب للمعلم صاحب الزيارة وبنسخة سارية'; end if;
  update sv_records set teacher_comment=_text,teacher_comment_at=now(),rev=rev+1 where id=_id;
  perform private._sv_ev(r.org_id,r.school_id,'record',r.id,'comment',jsonb_build_object('text',_text)); return;
 end if;
 perform public._sv_rec_act_stage2(_id,_rev,_action,_text);
end $$;
revoke all on function public.sv_rec_act(uuid,int,text,text) from public,anon;
grant execute on function public.sv_rec_act(uuid,int,text,text) to authenticated;

alter function public.sv3_visit_save(uuid,int,jsonb) rename to _sv3_visit_save_before_peer;
create function public.sv3_visit_save(_id uuid,_rev int,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare k text:=coalesce(_p->>'kind','classroom'); pid uuid:=nullif(_p->>'plan_id','')::uuid; pk text;
begin
 if pid is not null then select kind into pk from sv_plan_details where record_id=pid;
  if (k='peer' and pk is distinct from 'peer') or (k='classroom' and pk='peer') then raise exception 'نوع الخطة لا يطابق نوع الزيارة'; end if;
 end if;
 return public._sv3_visit_save_before_peer(_id,_rev,_p);
end $$;
revoke all on function public._sv3_visit_save_before_peer(uuid,int,jsonb) from public,anon,authenticated;
revoke all on function public.sv3_visit_save(uuid,int,jsonb) from public,anon;
grant execute on function public.sv3_visit_save(uuid,int,jsonb) to authenticated;

create or replace function private.sv3_visit_act(_id uuid,_rev integer,_action text,_text text default null) returns uuid language plpgsql security definer set search_path=public as $$
declare v sv_scheduled_visits; rid uuid; k text; d jsonb;
begin
 select * into v from sv_scheduled_visits where id=_id for update;
 if not private._sv3_visit_work(v) then raise exception 'غير مصرح'; end if;
 if v.rev is distinct from _rev then raise exception 'تغيّرت النسخة؛ أعد تحميلها'; end if;
 if _action='cancel' then
  if v.state<>'scheduled' or length(trim(coalesce(_text,'')))<3 then raise exception 'إلغاء الزيارة المجدولة يحتاج سببًا'; end if;
  update sv_scheduled_visits set state='cancelled',reason=_text,rev=rev+1,updated_at=now() where id=_id;
 elsif _action='execute' then
  if v.state<>'scheduled' then raise exception 'تُنفّذ الزيارة المجدولة فقط'; end if;
  k:=case when v.kind='peer' then 'peer_visit_form' when (private._sv_form_for(v.org_id,v.school_id,'teacher_followup_card')).id is not null then 'teacher_followup_card' else 'support_visit' end;
  d:=jsonb_build_object('scheduled_at',v.starts_at,'actual_at',now(),'lesson',v.purpose,'lesson_title',v.purpose,'visit_kind','مجدولة','visit_date',(v.starts_at at time zone 'Asia/Riyadh')::date,
   'teacher_visited',(select coalesce(display_name,full_name) from teachers where id=v.teacher_id),
   'teacher_visitor',(select coalesce(display_name,full_name) from teachers where id=v.participant_ids[1]),
   'class_name',(select se.name from courses c join sections se on se.id=c.section_id where c.id=v.course_id),
   'subject',(select s.name from courses c join subjects s on s.id=c.subject_id where c.id=v.course_id));
  rid:=private._sv3_new_record(v.school_id,k,v.teacher_id,d);
  update sv_scheduled_visits set state='executed',actual_at=now(),record_id=rid,rev=rev+1,updated_at=now() where id=_id;
 else raise exception 'إجراء غير صالح'; end if;
 perform private._sv_ev(v.org_id,v.school_id,'scheduled_visit',v.id,_action,jsonb_build_object('reason',_text,'record_id',rid));
 return rid;
end $$;
revoke all on function private.sv3_visit_act(uuid,int,text,text) from public,anon;
grant execute on function private.sv3_visit_act(uuid,int,text,text) to authenticated;

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'peer_visit_plan',1,'خطة تبادل الزيارات','خطة أسبوعية لتبادل الخبرات بين المعلمين ضمن مجتمعات التعلم المهنية، بأهداف ومواعيد ومحاور وضوابط موثقة.','plan','{"type":"internal","note":"مبنية على الصفحات ٣–٥ من مرجع قدّمه المستخدم؛ حُذفت أسماء الجهة والأشخاص والقيم المعبأة."}'::jsonb,
'{"sv3_plan":true,"steps":true,"create":["supervisor"],"approve":"principal","sections":[{"title":"التعريف والفترة","fields":[{"key":"period_from","label":"بداية الخطة","type":"date","required":true},{"key":"period_to","label":"نهاية الخطة","type":"date","required":true},{"key":"rationale","label":"أهمية تبادل الزيارات المهنية","type":"textarea","required":true,"example":"نقل وتوطين الخبرات، التأمل الذاتي، بناء الدعم المتبادل ورفع نواتج التعلم"}]},{"title":"الأهداف الإجرائية","fields":[{"key":"goals","label":"الأهداف الإجرائية","type":"goals","required":true}]},{"title":"جدول الزيارات الأسبوعية","fields":[{"key":"peer_schedule","label":"جدول تبادل الزيارات","type":"table","required":true,"columns":["المعلم الزائر","المعلم المزور","التخصص","المرحلة الدراسية","الأسبوع","هدف الزيارة / محور التركيز"]}]},{"title":"ضوابط التنفيذ والتوثيق","fields":[{"key":"controls","label":"موجهات وضوابط التنفيذ","type":"list","required":true,"example":"التنسيق المسبق؛ استمارة الملاحظة والتأمل؛ جلسة تغذية راجعة 10–15 دقيقة؛ توثيق الأثر؛ حفظ صورة للطرفين؛ التعديل قبلها بأسبوع بالتنسيق مع المشرف؛ إتاحة زيارات طارئة"}]}]}'::jsonb,
'{"create":"المشرف أو المدير","review":"المدير يراجع","approve":"المدير يعتمد","view":"المعنيون ضمن الفرع","export":"المخولون"}'::jsonb,'فترة وأهداف وجدول وضوابط مكتملة؛ كل زيارة منفذة ترتبط بالخطة والمعلم الزائر والمُزار.','خطة معتمدة وجدول زيارات مرتبط','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='peer_visit_plan');

with items(code,label,look_for) as (values
('p1','وضوح أهداف الدرس','٥ واضحة وميسرة؛ ٤ صعبة الفهم؛ ٣ لا تعبر عن الدرس؛ ٢ أقل من مستوى الدرس؛ ١ لا توجد أهداف'),
('p2','التمهيد للدرس ومناسبته','٥ واضح ومشوق؛ ٤ غامض ومبهم؛ ٣ غير واضح؛ ٢ أقل من مستوى الدرس؛ ١ لم يتم أصلًا'),
('p3','تسلسل خطوات الدرس','٥ مرتب بجميع مراحله؛ ٤ بدأت مرتبة؛ ٣ عشوائية؛ ٢ أقل من مستوى الدرس؛ ١ لا خطوات'),
('p4','فاعلية طريقة عرض الدرس','٥ تحقق النتائج المرجوة؛ ٤ تحتاج إضافات؛ ٣ غير فاعلة؛ ٢ أقل من مستوى الدرس؛ ١ لم يتم العرض'),
('p5','لغة فصيحة ونبرة واضحة','٥ واضحة وفصيحة؛ ٤ واضحة غير فصيحة؛ ٣ غير واضحة؛ ٢ أقل من المستوى؛ ١ لم تتضح الكلمات'),
('p6','توظيف التكنولوجيا والمعينات','٥ على مدار الحصة؛ ٤ في الأغلب؛ ٣ قليلًا؛ ٢ لم تستخدم؛ ١ لا تتوفر الإمكانات'),
('p7','مشاركة الطلاب في الحصة','٥ في كل المراحل؛ ٤ في أغلب الوقت؛ ٣ نادرًا؛ ٢ تجاهل أغلب الطلاب؛ ١ لا مشاركة'),
('p8','القدرة على جذب الانتباه أثناء الشرح','٥ واضحة جدًا باقتدار؛ ٤ غالبًا؛ ٣ بصورة متوسطة؛ ٢ بصورة قليلة؛ ١ لم يتم'),
('p9','زيادة الدافعية لدى الطلاب للتعلم','٥ دافعية كبيرة للجميع؛ ٤ للبعض؛ ٣ لقليل جدًا؛ ٢ حاول ولم ينجح؛ ١ لا اكتراث'),
('p10','التمكن من المادة العلمية','٥ متمكن حد الإبداع؛ ٤ متمكن جدًا؛ ٣ متمكن؛ ٢ أقل من مستوى الدرس؛ ١ لم يُلاحظ تمكن'),
('p11','استخدام التحفيز والتعزيز','٥ دائمًا؛ ٤ في الأغلب؛ ٣ نادرًا؛ ٢ لا يحفز؛ ١ لم يلاحظ تحفيز'),
('p12','إدارة فاعلة للوقت وللصف','٥ على مدار الحصة؛ ٤ في الأغلب؛ ٣ قليلًا؛ ٢ لم تتم بفاعلية؛ ١ لم تلاحظ إدارة'),
('p13','تنفيذ أنشطة أثناء الحصة','٥ على مدار الحصة؛ ٤ في الأغلب؛ ٣ قليلًا؛ ٢ لم تنفذ أنشطة؛ ١ لم يلاحظ نشاط'),
('p14','ربط الدرس بالواقع والحياة','٥ أثناء الحصة؛ ٤ في التمهيد؛ ٣ في النهاية؛ ٢ لم يتم الربط؛ ١ لم تتضح العبارة'),
('p15','غلق الدرس والتغذية الراجعة','٥ بكفاءة؛ ٤ بشكل مقتضب؛ ٣ يستكمل غدًا؛ ٢ غلق غير مناسب؛ ١ انتهى الوقت'),
('p16','التقويم والواجبات','٥ في آخر الحصة؛ ٤ التقويم فقط؛ ٣ ضمنيًا في النهاية؛ ٢ الواجب فقط؛ ١ لم يحدث'),
('p17','تقييم الاستفادة من الزيارة','٥ استفادة بامتياز؛ ٤ استفادة جدًا؛ ٣ نوعًا ما؛ ٢ لم يستفد؛ ١ إشكالية في التطبيق'))
insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'peer_visit_form',1,'بطاقة تبادل زيارات بين المعلمين','توثيق زيارة تبادلية مرتبطة بموعدها وخطةها والمعلم الزائر والمُزار، بـ١٧ عنصرًا ودرجات ١–٥ ومبررات لكل عنصر.','observation','{"type":"internal","note":"مبنية على الصفحتين ٦–٧ من مرجع قدّمه المستخدم؛ لا تحمل اعتمادًا رسميًا ولا بيانات الجهة الأصلية."}'::jsonb,
jsonb_build_object('embedded',true,'teacher',true,'ack',true,'steps',true,'create',jsonb_build_array('supervisor'),'approve','principal','print',jsonb_build_object('section_breaks',false,'layout','card'),'sections',jsonb_build_array(
 jsonb_build_object('title','بيانات الزيارة التبادلية','fields',jsonb_build_array(
  jsonb_build_object('key','visit_day','label','اليوم','type','select','options',jsonb_build_array('الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'),'required',true),
  jsonb_build_object('key','visit_date','label','التاريخ','type','date','required',true),
  jsonb_build_object('key','stage','label','المرحلة','type','text'),jsonb_build_object('key','class_name','label','الفصل / الشعبة','type','text'),
  jsonb_build_object('key','subject','label','المادة','type','text'),jsonb_build_object('key','period','label','الحصة','type','text'),
  jsonb_build_object('key','teacher_visitor','label','اسم المعلم الزائر','type','text','required',true),jsonb_build_object('key','teacher_visited','label','اسم المعلم المُزار','type','text','required',true),
  jsonb_build_object('key','lesson_title','label','عنوان الدرس','type','text','required',true))),
 jsonb_build_object('title','عناصر الملاحظة والتأمل','fields',jsonb_build_array(jsonb_build_object('key','peer_evaluation','label','عناصر التقييم ومبرراته','type','indicators','required',true,'levels',jsonb_build_array('5','4','3','2','1'),'notes',true,'evidence','optional','items',(select jsonb_agg(jsonb_build_object('code',code,'label',label,'look_for',look_for) order by code) from items)))),
 jsonb_build_object('title','الملاحظات والتوقيعات','fields',jsonb_build_array(jsonb_build_object('key','other_notes','label','ملاحظات أخرى','type','textarea'),jsonb_build_object('key','supervisor_sign','label','المشرف','type','signature'),jsonb_build_object('key','visitor_sign','label','المعلم الزائر','type','signature'))))),
'{"create":"المشرف المسند؛ الموعد يحدد الزائر والمُزار","review":"المعلم يطّلع ويعقّب دون تغيير الدرجات","approve":"المدير يعتمد","view":"المشارك يرى الملخص وتأمله فقط؛ التوثيق للمخولين","export":"المخولون"}'::jsonb,'كل عنصر له درجة ١–٥ أو «لم يلاحظ»/«لا ينطبق» بسبب؛ المبرر محفوظ لكل بند.','بطاقة مرتبطة بالزيارة والخطة مع مبررات التقييم','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='peer_visit_form');

with practices(code,label,look_for,weight) as (values
('p01','المشاركة المستمرة في التطوير المهني','حضور الورش التدريبية؛ المشاركة في الدورات التدريبية التربوية.',5),
('p02','المشاركة في المؤتمرات والاجتماعات والبحث التربوي','المشاركة في المؤتمرات التربوية؛ حضور الاجتماعات التربوية؛ تنفيذ التكليفات البحثية ذات الطابع التربوي.',5),
('p03','توفير بيئة تعليمية آمنة ومحفزة','بيئة تدعم النمو الشخصي والأكاديمي للطلاب.',5),
('p04','مراجعة الدرس السابق والتمهيد للدرس الجديد','مراجعة الدرس السابق في بداية الحصة؛ تمهيد جذاب وفعال للدرس الجديد.',5),
('p05','وضوح الأهداف وتنظيم خطوات الدرس','توضيح الأهداف التعليمية في بداية الدرس؛ تنظيم الخطوات بشكل منهجي ومتسلسل.',5),
('p06','دقة المعلومات وربطها بالواقع والمواد الأخرى','تقديم المعلومات بدقة ووضوح؛ ربط المحتوى بالواقع والحياة اليومية والمواد الأخرى.',5),
('p07','تنويع استراتيجيات التدريس','استراتيجيات متنوعة لتنمية التفكير والإبداع.',5),
('p08','تصميم الأنشطة بما يراعي الفروق الفردية','أنشطة تعليمية تراعي الفروق الفردية بين الطلاب.',5),
('p09','تفعيل الكتاب وسجلات المشاركة ومذكرة الواجبات','استخدام الكتاب المدرسي؛ توظيف سجلات المشاركة بفاعلية؛ متابعة الأداء بمذكرة الواجبات.',5),
('p10','التحفيز وإثارة الدافعية وشمولية المشاركة','أساليب تحفيزية متنوعة؛ مشاركة جميع الطلاب وانخراطهم في الأنشطة التعليمية.',5),
('p11','تنفيذ خطة علاج متكاملة للطلاب الضعاف','تحسين المستوى القرائي والكتابي والتحصيلي والمهاري.',5),
('p12','التطبيقات الصفية والتغذية الراجعة','توظيف التطبيقات وتصحيحها بدقة واكتمال؛ تغذية راجعة شفهية وكتابية.',5),
('p13','توظيف وسائل وتقنيات التعليم','وسائل تعليمية مناسبة للأهداف والفئات؛ تقنيات تعليم في تنفيذ الدروس.',5),
('p14','تفعيل المختبرات والمعامل ومصادر التعلم','استخدام منظم وإيجابي للمختبرات والمعامل ومصادر التعلم.',5),
('p15','قياس مستوى التحصيل الدراسي','اختبارات تحصيلية؛ التعاون مع الإشراف التربوي في تنفيذها.',15),
('p16','جودة الإعداد لطرائق التعلم وأنشطته ووسائله','خطة تعليمية متنوعة؛ أنشطة مناسبة؛ وسائل ملائمة؛ واجبات هادفة؛ أوراق عمل تخدم الأهداف.',5),
('p17','جودة الاختبارات واستخدام نتائج التقويم','اختبارات تحصيلية ونهائية وتجريبية؛ أساليب متنوعة تراعي الفروق؛ استخدام النتائج لتحسين الأداء.',5),
('p18','تفعيل تقنية التعليم','حصص افتراضية؛ واجبات واختبارات إلكترونية؛ متابعة دخول الطلاب وإجاباتهم.',5))
insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'professional_evaluation',1,'استمارة التقييم المهني للمعلم','تقييم مهني داخلي بـ١٨ مؤشرًا؛ الدرجة الفعلية مباشرة ضمن قيمة كل مؤشر، والمجموع الأقصى ١٠٠، مع الممارسات الشارحة تحت بنودها.','observation','{"type":"internal","note":"مبنية على الصفحات ٨–١٣ من مرجع قدّمه المستخدم؛ نموذج داخلي غير رسمي. المرجع يحوّل ٤٤ ممارسة إلى ١٨ مؤشرًا موزونًا."}'::jsonb,
jsonb_build_object('teacher',true,'ack',true,'steps',true,'create',jsonb_build_array('supervisor'),'approve','principal','print',jsonb_build_object('section_breaks',false,'layout','card'),'sections',jsonb_build_array(
 jsonb_build_object('title','بيانات التقييم','fields',jsonb_build_array(jsonb_build_object('key','evaluation_date','label','تاريخ التقييم','type','date','required',true),jsonb_build_object('key','evaluation_period','label','الفترة','type','text'))),
 jsonb_build_object('title','مؤشرات التقييم المهني','fields',jsonb_build_array(jsonb_build_object('key','professional_score','label','المؤشرات والممارسات الشارحة','type','indicators','required',true,'total',true,'score_mode','points','levels',jsonb_build_array('0'),'notes',true,'evidence','optional','items',(select jsonb_agg(jsonb_build_object('code',code,'label',label,'look_for',look_for,'weight',weight,'group',case when code in ('p01','p02') then 'المسؤولية المهنية' when code='p16' or code='p17' then 'التخطيط' when code='p18' then 'تقنية التعليم' else 'التعليم والتعلم' end) order by code) from practices)))),
 jsonb_build_object('title','الملاحظات والتوصيات المتكررة','fields',jsonb_build_array(jsonb_build_object('key','evaluation_notes','label','ملاحظات على التقييم','type','list'),jsonb_build_object('key','supervisor_notes','label','ملاحظات المشرف','type','textarea','private',true),jsonb_build_object('key','deduction_review','label','مراجعة تكرار التوصيات وأي خصم مقترح — لا يغيّر المجموع آليًا','type','table','columns',jsonb_build_array('عدد التكرار','الخصم المقترح','سبب المراجعة')))),
 jsonb_build_object('title','التوقيعات','fields',jsonb_build_array(jsonb_build_object('key','supervisor_sign','label','المشرف','type','signature'),jsonb_build_object('key','teacher_sign','label','المعلم','type','signature'))))),
'{"create":"المشرف المسند","review":"المعلم يطّلع ويعقّب","approve":"المدير يعتمد","view":"المعلم والمدير والمالك ضمن الصلاحية","export":"المخولون"}'::jsonb,'كل مؤشر له درجة من صفر إلى قيمته؛ المجموع المعروض يساوي مجموع الدرجات الفعلية من ١٠٠، دون خصم آلي.','تقييم مهني داخلي موزون مع الممارسات الشارحة والملاحظات','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='professional_evaluation');
