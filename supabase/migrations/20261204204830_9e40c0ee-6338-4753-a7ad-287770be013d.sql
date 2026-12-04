-- Fix a stray non-Arabic character in one field label of the trip_report base template.
-- The published row is immutable (private._sv_form_guard), so the correction is published as version 2 and version 1 is archived.
with src as (
  select title, purpose, kind, source, spec, roles, acceptance, outputs
  from public.sv_forms where org_id is null and key='trip_report' and version=1
)
insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'trip_report',2,src.title,src.purpose,src.kind,src.source,
  (replace(src.spec::text, 'اسم الرحلة وجهة她', 'اسم الرحلة ووجهتها'))::jsonb,
  src.roles, src.acceptance, src.outputs, 'published', now()
from src
where not exists(select 1 from public.sv_forms where org_id is null and key='trip_report' and version=2);

update public.sv_forms set status='archived', archived_at=now(), updated_at=now()
where org_id is null and key='trip_report' and version=1 and status='published';