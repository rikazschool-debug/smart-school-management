do $$
declare c sv_forms; s jsonb;
begin
  select * into c from sv_forms where org_id is null and key='teacher_followup_card' and version=3;
  if exists(select 1 from sv_records where form_id=c.id) then raise exception 'records exist'; end if;
  s := jsonb_set(c.spec,'{sections,-1,fields}', (select jsonb_agg(f - 'when') from jsonb_array_elements(c.spec->'sections'->-1->'fields') f));
  perform private._sv_spec_ok(s);
  delete from sv_forms where id=c.id;
  insert into sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,based_on,created_by,updated_by,published_by,published_at)
  values (null,null,c.key,3,c.title,c.purpose,c.kind,c.source,s,c.roles,c.acceptance,c.outputs,'published',c.based_on,c.created_by,c.updated_by,c.published_by,now());
end $$;