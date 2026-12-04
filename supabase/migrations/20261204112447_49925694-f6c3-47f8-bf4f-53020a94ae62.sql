do $$
declare c sv_forms; sv sv_forms; extra jsonb;
begin
  select * into c from sv_forms where org_id is null and key='teacher_followup_card' and status='published';
  select * into sv from sv_forms where org_id is null and key='support_visit' and status='published';
  if exists(select 1 from sv_records where form_id in (c.id, sv.id)) then raise exception 'records exist'; end if;
  select jsonb_agg(f || '{"required":false}'::jsonb) into extra
  from jsonb_path_query(sv.spec,'$.sections[*].fields[*]') f
  where f->>'label' in ('ما طلبه المعلم','محور الملاحظة المتفق عليه','اللقاء القبلي مع المعلم','فرص التحسين','التغذية الراجعة المقدمة للمعلم','وقت تقديم التغذية الراجعة','ملاحظات داخلية للمشرف');
  insert into sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,based_on,created_by,updated_by,published_by,published_at)
  values (null,null,c.key,c.version+1,c.title,c.purpose,c.kind,
    coalesce(c.source,'{}'::jsonb)||jsonb_build_object('v3_note','دُمجت فيه حقول «زيارة الدعم الصفي» الاختيارية'),
    jsonb_set(c.spec,'{sections}', (c.spec->'sections') || jsonb_build_array(jsonb_build_object('key','support_extra','title','إضافات الدعم الصفي (اختيارية)','fields',extra))),
    c.roles,c.acceptance,c.outputs,'published',c.id,c.created_by,c.updated_by,c.published_by,now());
  update sv_forms set status='archived', archived_at=now() where id in (c.id, sv.id);
end $$;