CREATE OR REPLACE FUNCTION public.publish_timetable(_id uuid, _effective_from date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t record; latest uuid; latest_active boolean; v int; pr record; u uuid;
begin
  select * into t from timetables where id=_id for update;
  if t is null or not _ws_ok(t.school_id,'schedule_drafts','publish') then raise exception 'غير مصرح'; end if;
  if t.status <> 'draft' then raise exception 'هذا الجدول ليس مسودة (ربما نُشر مسبقًا)'; end if;
  if _effective_from is null then raise exception 'حدد تاريخ السريان'; end if;
  perform pg_advisory_xact_lock(hashtext('tt:' || t.lineage));
  select id, is_active into latest, latest_active from timetables where lineage=t.lineage and status='published' order by version desc limit 1;
  if latest is distinct from t.based_on then raise exception 'نُشر إصدار أحدث بعد إنشاء هذه النسخة؛ أنشئ نسخة تعديل من الإصدار ال��خي��'; end if;
  if latest is not null and _effective_from < (select effective_from from timetables where id=latest) then raise exception 'تاريخ السريان قبل سريان الإصدار السابق'; end if;
  if not exists(select 1 from timetable_slots where timetable_id=_id) then raise exception 'الجدول فارغ'; end if;
  update timetables set effective_from=_effective_from where id=_id;
  select * into pr from tt_validate(_id) limit 1;
  if pr.code is not null then raise exception 'لا يمكن النشر: %', pr.message; end if;
  select coalesce(max(version),0)+1 into v from timetables where lineage=t.lineage and status='published';
  perform set_config('rikaz.publishing','on',true);
  update timetables set status='published', version=v, effective_from=_effective_from, published_at=now(), published_by=auth.uid() where id=_id;
  perform set_config('rikaz.publishing','off',true);
  if coalesce(latest_active,false) then
    perform set_config('rikaz.activating','on',true);
    update timetables set is_active=false where id=latest;
    update timetables set is_active=true, activated_at=now(), activated_by=auth.uid() where id=_id;
    perform set_config('rikaz.activating','off',true);
    insert into timetable_activations(school_id, timetable_id, previous_id, activated_by) values (t.school_id, _id, latest, auth.uid());
    -- re-check duties now that this version is the current one (the publish trigger ran before the switch); same dedupe key, no duplicates
    perform _duty_check_conflicts(t.school_id, 'tt:' || _id);
    for u in select distinct te.user_id from timetable_slots s join teachers te on te.id=s.teacher_id where s.timetable_id=_id
             union select x from (select distinct section_id from timetable_slots where timetable_id=_id) q, lateral _section_users(q.section_id, t.year_id, true) x loop
      perform _notify(u, t.school_id, 'timetable', 'تحديث على الجدول المدرسي', 'يسري من ' || _effective_from, '/app/schedule', 'tt:' || _id);
    end loop;
  end if;
  return v;
end $function$;