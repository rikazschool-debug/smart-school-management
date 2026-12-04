-- The eight achievement-improvement templates list "teacher" in spec.create, but the server only honors that
-- branch when the form is teacher-linked (public._sv_rec_save_stage2 forces teacher_id to null otherwise),
-- so the UI would offer a teacher a button the server refuses. Publish version 2 with teacher:true and archive v1.
insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,f.key,2,f.title,f.purpose,f.kind,f.source,
  jsonb_set(f.spec,'{teacher}','true'),
  f.roles,f.acceptance,f.outputs,'published',now()
from public.sv_forms f
where f.org_id is null and f.status='published'
  and f.key in ('achievement_plan','achievement_diagnosis','enrichment_tracking','remedial_student_card',
                'achievement_change_card','results_decision_log','achievement_final_report','trip_report')
  and not exists(select 1 from public.sv_forms where org_id is null and key=f.key and version=2);

update public.sv_forms set status='archived', archived_at=now(), updated_at=now()
where org_id is null and status='published'
  and key in ('achievement_plan','achievement_diagnosis','enrichment_tracking','remedial_student_card',
              'achievement_change_card','results_decision_log','achievement_final_report','trip_report')
  and version=1;