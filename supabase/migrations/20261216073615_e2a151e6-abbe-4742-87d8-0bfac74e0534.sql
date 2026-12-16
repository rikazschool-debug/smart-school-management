DO $patch$
DECLARE d text; old text;
BEGIN
  d:=pg_get_functiondef('public._wf_source(uuid,text,uuid)'::regprocedure);
  old:=$q$'date',coalesce(o.due_date,current_date)$q$;
  IF strpos(d,old)=0 THEN RAISE EXCEPTION 'source due-date projection changed'; END IF;
  EXECUTE replace(d,old,$q$'date',o.due_date$q$);
END
$patch$;