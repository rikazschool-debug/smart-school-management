DO $$ DECLARE d text; BEGIN
 d := pg_get_functiondef('public._sf_post_payload(uuid,uuid)'::regprocedure);
 IF position('status=''active'' LIMIT 1' in d)=0 THEN RAISE EXCEPTION 'pattern missing'; END IF;
 EXECUTE replace(d,'status=''active'' LIMIT 1','status=''linked'' LIMIT 1');
END $$;