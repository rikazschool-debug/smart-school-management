do $$ declare d text; begin
d := pg_get_functiondef('public.pc_topup_disburse'::regproc);
d := replace(d, 'if _file is null or not exists(select 1 from files where id=_file and source_type=''pc'' and category=''request'' and source_id=_id and uploaded_by=me) then raise exception ''إثبات الصرف مطلوب''; end if;',
 'if _file is not null and not exists(select 1 from files where id=_file and source_type=''pc'' and category=''request'' and source_id=_id and uploaded_by=me) then raise exception ''ملف الإثبات غير صالح''; end if;');
if position('_file is not null and' in d)=0 then raise exception 'no match'; end if;
execute d; end $$;