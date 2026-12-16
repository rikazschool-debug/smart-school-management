DO $explicit$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public._sf_collection_method_policy()'::regprocedure);
 IF position('IF new.method_id IS NULL THEN RETURN new; END IF;' IN d)=0 THEN RAISE EXCEPTION 'method_policy_definition_changed'; END IF;
 d:=replace(d,'IF new.method_id IS NULL THEN RETURN new; END IF;','IF new.method_id IS NULL THEN
  IF nullif(new.payload->>''method_id'','''') IS NOT NULL OR nullif(new.payload->>''outlet_id'','''') IS NOT NULL THEN RAISE EXCEPTION ''collection_channel_selection_incomplete'' USING errcode=''42501''; END IF;
  RETURN new;
 END IF;');
 EXECUTE d;
END $explicit$;
