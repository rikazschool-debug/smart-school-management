do $$ declare d text; begin
 d:=pg_get_functiondef('private._sanad_service_call(text,jsonb,uuid,uuid,uuid)'::regprocedure);
 if position('return jsonb_build_object(''substitutionId'',id_);' in d)=0 or position('return jsonb_build_object(''substitutionId'',(_p->>''substitutionId'')::uuid);' in d)=0 then raise exception 'substitution result anchor missing'; end if;
 d:=replace(d,'return jsonb_build_object(''substitutionId'',id_);','return jsonb_build_object(''substitutionId'',id_,''substitutionStatus'',''active'');');
 d:=replace(d,'return jsonb_build_object(''substitutionId'',(_p->>''substitutionId'')::uuid);','return jsonb_build_object(''substitutionId'',(_p->>''substitutionId'')::uuid,''substitutionStatus'',''cancelled'');'); execute d;
end $$;