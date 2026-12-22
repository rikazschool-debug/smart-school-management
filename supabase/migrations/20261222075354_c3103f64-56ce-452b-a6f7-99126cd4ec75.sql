do $$ declare d text; anchor text; begin
 d:=pg_get_functiondef('private._sanad_service_state(text,jsonb,uuid,uuid)'::regprocedure);
 anchor:='target:=coalesce(sess.id,r.id,st.id);';
 if position(anchor in d)=0 then raise exception 'service state anchor missing'; end if;
 d:=replace(d,anchor,E'if _kind=''guidance_session_record'' and (sess.session_date is null or sess.session_date not between y.start_date and y.end_date) then raise exception ''الجلسة خارج العام المحدد''; end if;\n   target:=coalesce(sess.id,r.id,st.id);');
 anchor:='else raise exception ''unsupported_service_action''; end if;';
 if position(anchor in d)=0 then raise exception 'service hash anchor missing'; end if;
 d:=replace(d,anchor,E'v:=jsonb_build_object(''fingerprint'',md5(v::text));\n '||anchor); execute d;
 d:=pg_get_functiondef('private._sanad_service_call(text,jsonb,uuid,uuid,uuid)'::regprocedure);
 anchor:='''plan'',jsonb_build_object(''observed_on'',_p->>''observedOn'',''prior_support'',_p->>''priorSupport''))';
 if position(anchor in d)=0 then raise exception 'referral plan anchor missing'; end if;
 d:=replace(d,anchor,'''plan'',coalesce((select plan from edu_records where id=nullif(_p->>''referralId'','''')::uuid),''{}''::jsonb)||jsonb_build_object(''observed_on'',_p->>''observedOn'',''prior_support'',_p->>''priorSupport''))'); execute d;
end $$;