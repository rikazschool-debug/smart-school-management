-- Forward-only platform catalogue repair, verified against the read-only cloud catalogue.
-- These events stay BLOCKED: their existing services already deliver the notification.
-- No rules, recipients, queues, tenant rows or execution gates are changed.
INSERT INTO public.au_events
  (code, label, recipients, section, area, source, source_kind, timing,
   sensitivity, dedupe, existing, status, note, covered, delivery)
VALUES
  ('bc.notice.sent', 'إرسال إشعار من البوابة', ARRAY['staff'], 'notices',
   'shared', 'bc_notices', 'trigger', 'فوري', 'normal', 'notice_id',
   'bc_* يرسل بنفسه', 'blocked', 'الأتمتة لا تعيد إرسال إشعار مرسل', '{}', 'captured_instant'),
  ('bc.meeting.upcoming', 'اجتماع بوابة قادم', ARRAY['organizer'], 'hub_meetings',
   'shared', 'adm_meetings', 'scan', 'يومي', 'normal', 'meeting+day',
   'adm_daily_reminders', 'blocked', 'مغطى بوظيفة قائمة', '{}', 'scheduled_scan')
ON CONFLICT (code) DO NOTHING;
