do $$
declare v1 sv_forms; s jsonb;
begin
  select * into v1 from sv_forms where org_id is null and key='teacher_followup_card' and version=1;
  select jsonb_set(v1.spec,'{sections}', (
    select jsonb_agg(jsonb_set(sec,'{fields}', (
      select jsonb_agg(case when f->>'type'='indicators' then
        (f - 'total') || jsonb_build_object('items',(select jsonb_agg(i - 'weight') from jsonb_array_elements(f->'items') i))
      else f end) from jsonb_array_elements(sec->'fields') f)))
    from jsonb_array_elements(v1.spec->'sections') sec)) into s;
  insert into sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,based_on,created_by,updated_by,published_by,published_at)
  values (null,null,v1.key,2,v1.title,v1.purpose,v1.kind,
    coalesce(v1.source,'{}'::jsonb) || jsonb_build_object('v2_note','الإصدار ٢: تقييم ١–٥ لكل بند دون أوزان ولا مجموع نهائي.'),
    s,v1.roles,v1.acceptance,v1.outputs,'published',v1.id,v1.created_by,v1.updated_by,v1.published_by,now());
  update sv_forms set status='archived', archived_at=now() where id=v1.id;
end $$;