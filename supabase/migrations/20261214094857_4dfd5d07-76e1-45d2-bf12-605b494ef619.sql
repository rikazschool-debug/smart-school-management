do $migration$
declare d text;
begin
  d:=pg_get_functiondef('public.wf_readiness(uuid,uuid)'::regprocedure);
  d:=replace(d,'item jsonb; category text;','item jsonb; mapping_category text;');
  d:=replace(d,'category:=case when kind=''discount'' then ''revenue'' else kind end;','mapping_category:=case when kind=''discount'' then ''revenue'' else kind end;');
  d:=replace(d,'m.category=category','m.category=mapping_category');
  if position('mapping_category text;' in d)=0 or position('m.category=mapping_category' in d)=0 then raise exception 'readiness variable preflight failed'; end if;
  execute d;
end $migration$;