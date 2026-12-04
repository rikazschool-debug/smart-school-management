-- trip_report already had version 2 (the label fix), so the earlier "not exists version 2" guard skipped it and it
-- never received the teacher:true flag the other seven got. Publish version 3 with both corrections, archive v2.
insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'trip_report',3,f.title,f.purpose,f.kind,f.source,
  jsonb_set(f.spec,'{teacher}','true'),
  f.roles,f.acceptance,f.outputs,'published',now()
from public.sv_forms f
where f.org_id is null and f.status='published' and f.key='trip_report' and f.version=2
  and not exists(select 1 from public.sv_forms where org_id is null and key='trip_report' and version=3);

update public.sv_forms set status='archived', archived_at=now(), updated_at=now()
where org_id is null and key='trip_report' and version=2 and status='published';