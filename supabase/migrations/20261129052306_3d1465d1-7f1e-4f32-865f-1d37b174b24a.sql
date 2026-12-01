CREATE OR REPLACE FUNCTION public._au_batch_ctx(_ev text, _org uuid, _school uuid, d jsonb, _cap integer)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare x record; n int := 0; seen int := 0; got int := 0; tot numeric := 0; lst text[] := '{}'; aft uuid; sumf text := d->'batch'->>'sum'; more boolean := false;
begin
 loop
  got := 0;
  for x in select * from _au_srcp(_ev, _org, array[_school], 1000, null,
             coalesce(nullif(d->'params','null'::jsonb),'{}'::jsonb) || case when aft is null then '{}'::jsonb else jsonb_build_object('_after', aft) end) loop
    got := got + 1; seen := seen + 1; aft := x.entity;
    if _au_eval(d->'when', x.ctx) then
      n := n + 1;
      if sumf is not null and jsonb_typeof(x.ctx->sumf) = 'number' then tot := tot + (x.ctx->>sumf)::numeric; end if;
      if n <= 20 then lst := lst || coalesce(x.ctx->>'student_name', x.ctx->>'name', x.ctx->>'title', x.ctx->>'employee_name', x.ctx->>'label', '—'); end if;
    end if;
  end loop;
  exit when got < 1000;
  if seen >= _cap then
    more := exists (select 1 from _au_srcp(_ev, _org, array[_school], 1, null,
             coalesce(nullif(d->'params','null'::jsonb),'{}'::jsonb) || jsonb_build_object('_after', aft)));
    exit;
  end if;
 end loop;
 return jsonb_build_object('school', _school, 'school_name', (select name from schools where id=_school), 'batch_count', n, 'batch_total', tot,
   'batch_list', array_to_string(lst, '، ') || case when n > 20 then ' ���' else '' end, 'label', 'مجموعة من '||n||' سجل',
   'batch_partial', more, 'batch_scanned', seen);
end $function$;

CREATE OR REPLACE FUNCTION public._au_batch_ctx(_ev text, _org uuid, _school uuid, d jsonb)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select public._au_batch_ctx(_ev, _org, _school, d, 50000) $$;

REVOKE EXECUTE ON FUNCTION public._au_batch_ctx(text,uuid,uuid,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._au_batch_ctx(text,uuid,uuid,jsonb,integer) TO service_role;
REVOKE EXECUTE ON FUNCTION public._au_batch_ctx(text,uuid,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._au_batch_ctx(text,uuid,uuid,jsonb) TO service_role;

DO $$
DECLARE def text; n0 text;
BEGIN
  SELECT pg_get_functiondef('public.au_simulate_def(uuid,text,uuid[],jsonb)'::regprocedure) INTO def; n0 := def;
  def := replace(def, '_au_batch_ctx(_event, _org, s2.id, d) c', '_au_batch_ctx(_event, _org, s2.id, d, 5000) c');
  def := replace(def, '''grouped'',true,''count'',x.ctx->''batch_count'',', '''grouped'',true,''partial'',coalesce((x.ctx->>''batch_partial'')::boolean,false),''count'',x.ctx->''batch_count'',');
  def := replace(def, 'return jsonb_build_object(''ok'',true,''side_effects'',false,',
    'return jsonb_build_object(''ok'',true,''side_effects'',false,''partial'',(exists (select 1 from jsonb_array_elements(items) i where coalesce((i->>''partial'')::boolean,false))) or (coalesce(d->>''mode'',''each'') <> ''batch'' and _event like ''ds.%'' and nm + ne >= 5000),');
  IF def = n0 OR position('_au_batch_ctx(_event, _org, s2.id, d, 5000)' in def) = 0 OR position('''partial'',(exists' in def) = 0 THEN
    RAISE EXCEPTION 'simulation patch did not apply';
  END IF;
  EXECUTE def;
END $$;