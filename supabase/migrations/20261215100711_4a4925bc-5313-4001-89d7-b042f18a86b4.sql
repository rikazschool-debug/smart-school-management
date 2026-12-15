DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public._wf_invoice_fields_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'OR o.lease_until<clock_timestamp()','OR o.lease_until IS NULL OR o.lease_until<clock_timestamp()');
 definition:=replace(definition,$old$_document->>'status'<>'DRAFT'$old$,$new$_document->>'status' IS DISTINCT FROM 'DRAFT'$new$);
 definition:=replace(definition,$old$(_document->>'amount')::numeric<>250$old$,$new$(_document->>'amount')::numeric IS DISTINCT FROM 250::numeric$new$);
 definition:=replace(definition,$old$(_document->>'tax_amount')::numeric<>32.61$old$,$new$(_document->>'tax_amount')::numeric IS DISTINCT FROM 32.61::numeric$new$);
 definition:=replace(definition,$old$(_document->>'balance')::numeric<>250$old$,$new$(_document->>'balance')::numeric IS DISTINCT FROM 250::numeric$new$);
 definition:=replace(definition,$old$FOR k IN SELECT jsonb_object_keys(o.request_payload->'custom_fields') LOOP$old$,$new$IF jsonb_typeof(_fields) IS DISTINCT FROM 'object' OR jsonb_typeof(o.request_payload->'custom_fields') IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(o.request_payload->'custom_fields'))<>2 THEN RAISE EXCEPTION 'approved_fields_required'; END IF;
 FOR k IN SELECT jsonb_object_keys(o.request_payload->'custom_fields') LOOP$new$);
 EXECUTE definition;
END $$;