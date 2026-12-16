CREATE POLICY sf_method_access_rpc_only ON public.sf_method_access FOR ALL TO authenticated USING (false) WITH CHECK (false);
REVOKE EXECUTE ON FUNCTION public.sf_method_access_save(uuid,uuid,uuid,uuid[]) FROM authenticated;
DO $access$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public.sf_outlet_save(uuid,jsonb)'::regprocedure);
 IF position(' RETURN v;' IN d)=0 THEN RAISE EXCEPTION 'outlet_return_definition_changed'; END IF;
 d:=replace(d,' RETURN v;',' IF _p ? ''method_access'' THEN
  PERFORM public.sf_method_access_save(_org,v,(x->>''method_id'')::uuid,array(SELECT jsonb_array_elements_text(x->''users'')::uuid)) FROM jsonb_array_elements(_p->''method_access'') x;
 END IF;
 RETURN v;');
 EXECUTE d;
END $access$;
