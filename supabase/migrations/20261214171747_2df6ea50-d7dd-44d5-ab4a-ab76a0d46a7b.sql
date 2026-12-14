DO $d$ DECLARE s text; n text; BEGIN
 s := pg_get_functiondef('public._wf_setup_sources'::regproc);
 n := replace(s, $x$and p.kind in ('tuition','transport')
    ) x;$x$, $x$and p.kind in ('tuition','transport')
      union all
      select jsonb_build_object('id','extra.'||t.id,'key',_kind||'.extra.'||t.id,'label',t.name,'secondary','رسوم إضافية','source_type','extra_fee','school_id',_school), t.name
      from public.sf_extra_types t
      where t.org_id=_org and t.active and exists(select 1 from public.sf_extra_fees f where f.type_id=t.id and f.school_id=_school and (_year is null or f.year_id=_year))
    ) x;$x$);
 IF n = s THEN RAISE EXCEPTION 'patch target not found'; END IF;
 EXECUTE n;
END $d$;