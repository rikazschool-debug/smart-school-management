do $$ declare d text; old text; begin
 d:=pg_get_functiondef('private._sanad_academic_call(text,jsonb,uuid,uuid,uuid)'::regprocedure);
 old:='when ''homework_save'' then id_:=public.save_homework(nullif(_p->>''id'','''')::uuid,_p->''d''); return jsonb_build_object(''homeworkId'',id_);';
 if position(old in d)=0 then raise exception 'expected_homework_call_missing'; end if;
 execute replace(d,old,'when ''homework_save'' then if _p ? ''note'' and nullif(_p->>''id'','''') is not null then nr:=public.revise_homework((_p->>''id'')::uuid,_p->''d'',_p->>''note''); return jsonb_build_object(''homeworkId'',(_p->>''id'')::uuid,''version'',nr); end if; id_:=public.save_homework(nullif(_p->>''id'','''')::uuid,_p->''d''); return jsonb_build_object(''homeworkId'',id_);');
end $$;