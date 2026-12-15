DO $migration$
DECLARE
  definition text;
  scope_anchor constant text := $anchor$  if cat='policy' and coalesce((_p->>'approved')::boolean,false) and not public._wf_owner(_org,_actor) then raise exception 'اعتماد السياسات لمدير النظام فقط' using errcode='42501'; end if;$anchor$;
  update_anchor constant text := $anchor$    if old.id is null then raise exception 'التعيين غير موجود'; end if;$anchor$;
BEGIN
  SELECT pg_get_functiondef('public._wf_mapping_save(uuid,uuid,uuid,jsonb)'::regprocedure) INTO definition;
  IF definition IS NULL OR strpos(definition,scope_anchor)=0 OR strpos(definition,update_anchor)=0 THEN
    RAISE EXCEPTION 'Unexpected Wafeq mapping save function shape';
  END IF;

  definition := replace(definition,scope_anchor,scope_anchor || $guard$
  if cat='policy' and school is not null and not exists (
    select 1 from public.wf_school_links l
    where l.connection_id=c.id and l.school_id=school and l.approved and l.cancelled_at is null
      and l.effective_from <= current_date and (l.effective_to is null or l.effective_to >= current_date)
  ) then raise exception 'يلزم ربط المدرسة المعتمد بهذا الاتصال' using errcode='42501'; end if;
  if cat='policy' and k='D05' and nullif(val->>'item_id','') is not null then
    if school is null or not exists (
      select 1 from public.wf_reference r
      where r.connection_id=c.id and r.resource='items' and r.external_id=val->>'item_id' and r.removed_at is null
    ) then raise exception 'يلزم صنف متاح ضمن سياسة مدرسة محددة'; end if;
  end if;
  if cat='policy' and k='D18' and school is not null
      and coalesce((_p->>'approved')::boolean,false) and val->'period_open'='true'::jsonb
      and ((_p->>'effective_from') is null or (_p->>'effective_to') is null
        or (_p->>'effective_from')::date > (_p->>'effective_to')::date)
  then raise exception 'يلزم تاريخا بداية ونهاية صالحان لاعتماد الفترة المالية'; end if;$guard$);

  definition := replace(definition,update_anchor,update_anchor || $guard$
    if (cat='policy' or old.category='policy')
      and (old.school_id is distinct from school or old.category<>cat or old.key<>k)
    then raise exception 'لا يمكن نقل السياسة القائمة إلى نطاق أو قرار آخر' using errcode='42501'; end if;$guard$);
  EXECUTE definition;
END
$migration$;
