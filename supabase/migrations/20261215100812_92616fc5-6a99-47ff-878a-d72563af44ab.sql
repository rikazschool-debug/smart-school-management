DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public._wf_invoice_fields_claim(uuid,uuid,uuid,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'NOT _wf_test_operation_allowed(_actor,_org,_connection,_id)','_actor IS NULL OR _wf_test_operation_allowed(_actor,_org,_connection,_id) IS DISTINCT FROM true');
 EXECUTE definition;
 SELECT pg_get_functiondef('public._wf_invoice_fields_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'NOT _wf_test_operation_allowed(_actor,_org,_connection,_id)','_actor IS NULL OR _wf_test_operation_allowed(_actor,_org,_connection,_id) IS DISTINCT FROM true');
 EXECUTE definition;
END $$;