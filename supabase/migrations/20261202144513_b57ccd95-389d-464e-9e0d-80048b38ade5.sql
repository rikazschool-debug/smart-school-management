do $$ declare d text; begin
d := pg_get_functiondef('public.pc_request_save(uuid,uuid,jsonb,integer,uuid)'::regprocedure);
d := replace(d, '  if length(v_purpose) < 3 or not _pc_safe(v_purpose) then raise exception ''الغرض أو السبب مطلوب''; end if;',
 '  if k in (''topup'',''adjust'',''transfer'') and (not _pc_ok(_org, me, ''disburse'', v_school, null, null) or (me = c.holder_id and not is_platform_admin())) then
    raise exception ''التعزيز والتعديل والنقل من صلاحيات المحاسب فقط'' using errcode=''42501''; end if;
  if length(v_purpose) < 3 or not _pc_safe(v_purpose) then raise exception ''الغرض أو السبب مطلوب''; end if;');
if position('من صلاحيات المحاسب فقط' in d)=0 then raise exception 'no match save'; end if;
execute d;
d := pg_get_functiondef('public.pc_custody_caps(uuid)'::regprocedure);
d := replace(d, 'declare me uuid := auth.uid(); c pc_custodies; can_create boolean; open_settle boolean;',
 'declare me uuid := auth.uid(); c pc_custodies; can_create boolean; open_settle boolean; can_acc boolean;');
d := replace(d, '  open_settle := exists(', '  can_acc := _pc_ok(c.org_id, me, ''disburse'', c.school_id, null, null) and (me <> c.holder_id or is_platform_admin());
  open_settle := exists(');
d := replace(d, '''topup'', can_create and', '''topup'', can_acc and');
d := replace(d, '''adjust'', can_create and', '''adjust'', can_acc and');
d := replace(d, '''transfer'', can_create and', '''transfer'', can_acc and');
if position('''transfer'', can_acc' in d)=0 then raise exception 'no match caps'; end if;
execute d; end $$;