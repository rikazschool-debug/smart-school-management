DO $migration$
DECLARE
  definition text;
  needle text := $needle$if school is not null and not exists(select 1 from public.schools where id=school and org_id=_org) then raise exception 'المدرسة خارج المجموعة'; end if;$needle$;
  replacement text := $replacement$if school is not null and not exists(select 1 from public.schools where id=school and org_id=_org) then raise exception 'المدرسة خارج المجموعة'; end if;
  if cat='policy' and school is not null and not public._wf_school_allowed(_org,_actor,school,'manage') then raise exception 'غير مصرح بسياسات هذه المدرسة' using errcode='42501'; end if;
  if cat='policy' and coalesce((_p->>'approved')::boolean,false) and not public._wf_owner(_org,_actor) then raise exception 'اعتماد السياسات لمدير النظام فقط' using errcode='42501'; end if;$replacement$;
BEGIN
  SELECT pg_get_functiondef('public._wf_mapping_save(uuid,uuid,uuid,jsonb)'::regprocedure) INTO definition;
  IF definition IS NULL OR position(needle IN definition)=0 THEN
    RAISE EXCEPTION 'Unexpected Wafeq mapping save function shape';
  END IF;
  definition := replace(definition, needle, replacement);
  EXECUTE definition;
END
$migration$;