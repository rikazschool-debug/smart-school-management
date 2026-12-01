update public.au_templates
   set def = '{"schedule": {"type": "daily", "at": "07:00", "quiet": false}, "when": {"var": "days_left", "op": "lte", "value": "$p:days"}, "steps": [{"type": "reminder", "title": "رحلة بعد {{days_left}} يوم", "body": "عدد ��لمسجلين: {{registered}}", "recipients": ["organizer"]}, {"type": "if", "when": {"var": "registered", "op": "lt", "value": "$p:min"}, "then": [{"type": "escalate", "title": "رحلة قريبة بعدد مسجلين {{registered}} فقط", "to": "principal"}], "else": [{"type": "stop"}]}]}'::jsonb,
       version = 2, updated_at = now()
 where org_id is null and code = 'evt.trip_low_registration' and version = 1;
insert into public.au_template_versions(template_id,version,def,params,note)
select id, 2, def, params, 'تصحيح خطوة التصعيد إلى مدير المدرسة' from public.au_templates
 where org_id is null and code = 'evt.trip_low_registration' and version = 2
   and not exists (select 1 from public.au_template_versions v where v.template_id = au_templates.id and v.version = 2);