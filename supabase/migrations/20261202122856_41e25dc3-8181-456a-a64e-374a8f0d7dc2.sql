do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public._pc_check_core'::regproc);
  n := replace(d, $q$prot text[] := array['description','supplier','purchase_date','lines','tax','benefit_school'];$q$, $q$prot text[] := array['supplier','lines','tax','benefit_school'];$q$);
  if n = d then raise exception 'core pattern'; end if; execute n;

  d := pg_get_functiondef('public._pc_check_custom'::regproc);
  n := replace(d, $q$array['text','longtext','number','date','choice','file']$q$, $q$array['text','longtext','number','date','choice','multichoice','phone','email','yesno','file']$q$);
  n := replace(n, $q$if x->>'type'='choice' then$q$, $q$if x->>'type' in ('choice','multichoice') then$q$);
  n := replace(n, $q$case when x->>'type'='choice' then x->'options'$q$, $q$case when x->>'type' in ('choice','multichoice') then x->'options'$q$);
  if n = d then raise exception 'custom pattern'; end if; execute n;

  d := pg_get_functiondef('public._pc_check_answers'::regproc);
  n := replace(d, $q$    if x->>'type' in ('text','longtext') and$q$, $q$    if x->>'type'='multichoice' and exists(select 1 from unnest(string_to_array(v, '،')) p where not (x->'options' ? btrim(p))) then raise exception 'قيمة غير مسموحة في «%»', x->>'label'; end if;
    if x->>'type'='phone' and v !~ '^\+?[0-9]{7,15}$' then raise exception 'الحقل «%» يق��ل رقم جوال', x->>'label'; end if;
    if x->>'type'='email' and v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'الحقل «%» يقبل بريدًا إلكترونيًا', x->>'label'; end if;
    if x->>'type'='yesno' and v not in ('نعم','لا') then raise exception 'الحقل «%» يقبل نعم أو لا', x->>'label'; end if;
    if x->>'type' in ('text','longtext') and$q$);
  if n = d then raise exception 'answers pattern'; end if; execute n;

  d := pg_get_functiondef('public.pc_expense_save'::regproc);
  n := replace(d, $q$v_pd date := nullif(_d->>'purchase_date','')::date;$q$, $q$v_pd date := coalesce(nullif(_d->>'purchase_date','')::date, _pc_today());$q$);
  n := replace(n, $q$  if length(btrim(coalesce(_d->>'description',''))) < 2 then$q$, $q$  if length(btrim(coalesce(_d->>'description',''))) < 2 then _d := _d || jsonb_build_object('description', left(btrim(coalesce(_d#>>'{lines,0,description}','')), 300)); end if;
  if length(btrim(coalesce(_d->>'description',''))) < 2 then$q$);
  if n = d then raise exception 'expense pattern'; end if; execute n;
end $m$;