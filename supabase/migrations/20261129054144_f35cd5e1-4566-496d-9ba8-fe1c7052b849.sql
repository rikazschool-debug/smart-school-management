CREATE OR REPLACE FUNCTION public._au_tpl_fill(_def jsonb, _params jsonb, _vals jsonb)
 RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $function$
declare p jsonb; s text := _def::text; k text; v numeric; u text; begin
  for p in select * from jsonb_array_elements(coalesce(_params,'[]')) loop
    k := p->>'key';
    if p->>'type' in ('letter_template','mt_category') then
      u := nullif(_vals->>k,'');
      if u is null or u !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'اختر «%»', p->>'label'; end if;
      s := replace(s, '"$p:'||k||'"', to_jsonb(u)::text);
      continue;
    end if;
    begin v := coalesce(nullif(_vals->>k,''), p->>'default')::numeric; exception when others then raise exception 'قيمة غير صالحة: %', p->>'label'; end;
    if v is null or v < (p->>'min')::numeric or v > (p->>'max')::numeric then
      raise exception 'القيمة «%» يجب أن تكون بين % و%', p->>'label', p->>'min', p->>'max'; end if;
    if p->>'type' in ('days','days_n') and v <> trunc(v) then raise exception 'القيمة «%» يجب أن تكون عددًا صحيحًا', p->>'label'; end if;
    s := replace(s, '"$p:'||k||'"', v::text);
    s := replace(s, '"$m:'||k||'"', (v*1440)::bigint::text);
  end loop;
  if s like '%"$p:%' or s like '%"$m:%' then raise exception 'template has unfilled values'; end if;
  return s::jsonb; end $function$;

CREATE OR REPLACE FUNCTION public._au_tpl_choices(_org uuid, _type text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  select case _type
    when 'letter_template' then (select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'name',l.name) order by l.name),'[]') from hr_letter_templates l where l.org_id=_org and l.is_active)
    when 'mt_category' then (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.sort, c.name),'[]') from mt_categories c where c.org_id=_org and c.active and c.parent_id is null and c.kind='school')
  end
$$;

CREATE OR REPLACE FUNCTION public._au_tpl_defaults(_org uuid, _params jsonb)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_object_agg(p->>'key', _au_tpl_choices(_org, p->>'type')->0->'id'), '{}')
  from jsonb_array_elements(coalesce(_params,'[]')) p where p->>'type' in ('letter_template','mt_category')
    and jsonb_array_length(coalesce(_au_tpl_choices(_org, p->>'type'),'[]')) > 0
$function$;

CREATE OR REPLACE FUNCTION public._au_tpl_problem(_org uuid, t au_templates)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare d jsonb; begin
  begin d := _au_tpl_fill(t.def, t.params, _au_tpl_defaults(_org, t.params));
  exception when others then
    if exists (select 1 from jsonb_array_elements(t.params) p where p->>'type'='letter_template') then return 'لا يوجد قالب خطاب مفعّل في المجموعة؛ أضِف قالبًا من قسم الموارد البشرية أولًا'; end if;
    if exists (select 1 from jsonb_array_elements(t.params) p where p->>'type'='mt_category') then return 'لا توجد فئة صيانة مفعّلة في المجموعة؛ أضِف فئة من إعدادات الصيانة أولًا'; end if;
    return sqlerrm; end;
  return _au_tpl_check(t.event_code, d); end $function$;

DO $$
DECLARE def text; n0 text;
BEGIN
  SELECT pg_get_functiondef('public.au_tpl_use(uuid,uuid,text,uuid[],jsonb)'::regprocedure) INTO def; n0 := def;
  def := replace(def, '     raise exception ''اختر قالب خطاب مفعّلًا من مجموعتك''; end if;',
    '     raise exception ''اختر قالب خطاب مفعّلًا من مجموعتك''; end if;
   if p->>''type''=''mt_category'' and not exists (select 1 from jsonb_array_elements(coalesce(_au_tpl_choices(_org,''mt_category''),''[]'')) c where c->>''id'' = _vals->>(p->>''key'')) then
     raise exception ''اختر فئة صيانة مفعّلة من مجموعتك''; end if;');
  IF def = n0 THEN RAISE EXCEPTION 'au_tpl_use patch did not apply'; END IF;
  EXECUTE def;
  SELECT pg_get_functiondef('public.au_tpl_list(uuid)'::regprocedure) INTO def; n0 := def;
  def := replace(def, '''changelog'',', '''choices'',(select jsonb_object_agg(p->>''key'', _au_tpl_choices(_org, p->>''type'')) from jsonb_array_elements(t.params) p where p->>''type'' in (''letter_template'',''mt_category'')),
     ''changelog'',');
  IF def = n0 THEN RAISE EXCEPTION 'au_tpl_list patch did not apply'; END IF;
  EXECUTE def;
END $$;

REVOKE EXECUTE ON FUNCTION public._au_tpl_choices(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._au_tpl_choices(uuid,text) TO service_role;

insert into public.au_templates(org_id,code,name,description,goal,category,section,event_code,risk,def,params,status,version) values
(null,'mt.category_followup','متابعة طلبات صيانة فئة محددة','يذكّر المعالج بطلبات الصيانة المفتوحة في الفئة التي تختارها المجموعة بعد مدة محددة، ويصعّد لمسؤول الصيانة في المدرسة.','عدم تأخر أعمال فئة صيانة بعينها','صيانة المباني والمرافق','maint_school','ds.maintenance','low',
 '{"schedule": {"type": "daily", "at": "07:00", "quiet": false}, "when": {"all": [{"var": "open", "op": "eq", "value": true}, {"var": "category", "op": "eq", "value": "$p:cat"}, {"var": "days_open", "op": "gte", "value": "$p:days"}]}, "steps": [{"type": "reminder", "title": "طلب صيانة مفتوح منذ {{days_open}} يوم: {{ref}}", "body": "{{title}} — {{category_name}}", "recipients": ["handler"]}, {"type": "escalate", "title": "طلب {{category_name}} مفتوح منذ {{days_open}} يوم: {{ref}}", "groups": [{"by": "record", "code": "school_maint"}]}]}'::jsonb,
 '[{"key": "cat", "label": "فئة الصيانة", "type": "mt_category"}, {"key": "days", "label": "أيام الانتظار قبل المتابعة", "type": "days_n", "default": 3, "min": 1, "max": 60, "unit": "يوم"}]'::jsonb,'active',1),
(null,'evt.registration_opened','إشعار بدء التسجيل في فعالية','يبلغ منظم الفعالية وشؤون الطلاب عند فتح التسجيل.','متابعة فتح التسجيل في وقته','الأنشطة والفعاليات','evt_general','evt.registration.opened','low',
 '{"schedule": {"type": "condition", "quiet": false}, "steps": [{"type": "notify", "title": "بدأ التسجيل في فعالية", "body": "السعة: {{capacity}}", "recipients": ["organizer", "student_affairs"]}]}'::jsonb,'[]'::jsonb,'active',1),
(null,'evt.upcoming_reminder','تذكير بفعالية قريبة','يذكّر منظم الفعالية قبل موعدها بالمدة المحددة مع عدد المسجلين.','الاستعداد المبكر للفعاليات','الأنشطة والفعاليات','evt_general','evt.item.upcoming','low',
 '{"schedule": {"type": "daily", "at": "07:00", "quiet": false}, "when": {"var": "days_left", "op": "lte", "value": "$p:days"}, "steps": [{"type": "reminder", "title": "فعالية بعد {{days_left}} يوم", "body": "عدد المسجلين: {{registered}}", "recipients": ["organizer"]}]}'::jsonb,
 '[{"key": "days", "label": "التذكير قبل الموعد", "type": "days_n", "default": 3, "min": 1, "max": 60, "unit": "يوم"}]'::jsonb,'active',1),
(null,'evt.trip_low_registration','��تا��عة رحلة قريبة قليلة التسجيل','يذكّر منظم الرحلة قبل موعدها، ويصعّد لمدير المدرسة إن بقي عدد المسجلين أقل من الحد.','قرار مبكر بشأن الرحلات ضعيفة الإقبال','الأنشطة والفعاليات','evt_trips','evt.trip.upcoming','low',
 '{"schedule": {"type": "daily", "at": "07:00", "quiet": false}, "when": {"var": "days_left", "op": "lte", "value": "$p:days"}, "steps": [{"type": "reminder", "title": "رحلة بعد {{days_left}} يوم", "body": "عدد المسجلين: {{registered}}", "recipients": ["organizer"]}, {"type": "if", "when": {"var": "registered", "op": "lt", "value": "$p:min"}, "then": [{"type": "escalate", "title": "رحلة قريبة بعدد مسجلين {{registered}} فقط", "recipients": ["principal"]}], "else": [{"type": "stop"}]}]}'::jsonb,
 '[{"key": "days", "label": "المتابعة قبل الموعد", "type": "days_n", "default": 5, "min": 1, "max": 60, "unit": "يوم"}, {"key": "min", "label": "أقل عدد مسجلين مقبول", "type": "number", "default": 10, "min": 1, "max": 1000, "unit": "طالب"}]'::jsonb,'active',1),
(null,'evt.capacity_full','إشعار اكتمال العدد','يبلغ المنظم فور اكتمال العدد المسموح في الفعالية.','إيقاف التسجيل الزائد بقرار بشري','الأنشطة والفعاليات','evt_general','evt.capacity.full','low',
 '{"schedule": {"type": "event"}, "steps": [{"type": "notify", "title": "اكتمل العدد المسموح ({{registered}} من {{capacity}})", "recipients": ["organizer"]}]}'::jsonb,'[]'::jsonb,'active',1),
(null,'evt.course_upcoming','تذكير بدورة قريبة','يذكّر منظم الدورة قبل موعدها بالمدة المحددة.','الاستعداد المبكر للدورات','الأنشطة والفعاليات','evt_courses','evt.course.upcoming','low',
 '{"schedule": {"type": "daily", "at": "07:00", "quiet": false}, "when": {"var": "days_left", "op": "lte", "value": "$p:days"}, "steps": [{"type": "reminder", "title": "دورة بعد {{days_left}} يوم", "body": "عدد المسجلين: {{registered}}", "recipients": ["organizer"]}]}'::jsonb,
 '[{"key": "days", "label": "التذكير قبل الموعد", "type": "days_n", "default": 3, "min": 1, "max": 60, "unit": "يوم"}]'::jsonb,'active',1),
(null,'api.key_expiring','تنبيه قرب انتهاء مفتاح تكامل','ينبه مدير النظام قبل انتهاء صلاحية مفتاح API بالمدة المحددة.','عدم توقف التكاملات فجأة','التكاملات','_owner_integrations','api.key.expiring','low',
 '{"schedule": {"type": "daily", "at": "07:00", "quiet": false}, "when": {"var": "days_left", "op": "lte", "value": "$p:days"}, "steps": [{"type": "notify", "title": "مفتاح تكامل ينتهي بعد {{days_left}} يوم", "recipients": ["owner"]}]}'::jsonb,
 '[{"key": "days", "label": "التنبيه قبل الانتهاء", "type": "days_n", "default": 14, "min": 1, "max": 90, "unit": "يوم"}]'::jsonb,'active',1),
(null,'api.webhook_failures','تنبيه تكرار فشل Webhook','ينبه مدير النظام عند تكرار فشل إرسال Webhook خلال 24 ساعة.','اكتشاف أعطال التكامل مبكرًا','التكاملات','_owner_integrations','api.webhook.failed','low',
 '{"schedule": {"type": "daily", "at": "07:00", "quiet": false}, "when": {"var": "failed_24h", "op": "gte", "value": "$p:n"}, "steps": [{"type": "notify", "title": "فشل إرسال Webhook {{failed_24h}} مرة خلال 24 ساعة", "body": "توقفت نهائيًا: {{dead_24h}}", "recipients": ["owner"]}]}'::jsonb,
 '[{"key": "n", "label": "عدد مرات الفشل", "type": "number", "default": 3, "min": 1, "max": 1000, "unit": "مرة"}]'::jsonb,'active',1)
on conflict do nothing;

insert into public.au_template_versions(template_id,version,def,params,note)
select t.id,1,t.def,t.params,'الإصدار الأول' from public.au_templates t
where t.org_id is null and t.code in ('mt.category_followup','evt.registration_opened','evt.upcoming_reminder','evt.trip_low_registration','evt.capacity_full','evt.course_upcoming','api.key_expiring','api.webhook_failures')
  and not exists (select 1 from public.au_template_versions v where v.template_id=t.id);