ALTER TABLE public.sf_collections ADD COLUMN method_snapshot jsonb;
DO $snapshot$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public._sf_collection_method_policy()'::regprocedure);
 IF position('new.payload:=new.payload||jsonb_build_object(''method_snapshot'',jsonb_build_object(''id'',m.id,''name'',m.name,''base_method'',m.base_method,''config'',cfg));' IN d)=0 THEN RAISE EXCEPTION 'method_snapshot_definition_changed'; END IF;
 d:=replace(d,'new.payload:=new.payload||jsonb_build_object(''method_snapshot'',jsonb_build_object(''id'',m.id,''name'',m.name,''base_method'',m.base_method,''config'',cfg));','new.method_snapshot:=jsonb_build_object(''id'',m.id,''name'',m.name,''base_method'',m.base_method,''config'',cfg);');
 EXECUTE d;
 d:=pg_get_functiondef('public.sf_method_access_save(uuid,uuid,uuid,uuid[])'::regprocedure);
 IF position('INSERT INTO sf_events(org_id,action,subject_id,actor,old,new)' IN d)=0 THEN RAISE EXCEPTION 'method_audit_definition_changed'; END IF;
 d:=replace(d,'INSERT INTO sf_events(org_id,action,subject_id,actor,old,new) VALUES(_org,''method_access'',_outlet,auth.uid(),jsonb_build_object(''method'',_method,''users'',before_users),jsonb_build_object(''method'',_method,''users'',_users));','PERFORM _sf_event(s,NULL,''method_access'',_outlet,jsonb_build_object(''method'',_method,''users'',before_users),jsonb_build_object(''method'',_method,''users'',_users),''صلاحيات وسيلة القبض والمنفذ'');');
 EXECUTE d;
END $snapshot$;
