DO $patch$
DECLARE d text; old text; newtext text;
BEGIN
 d:=pg_get_functiondef('public._wf_mapping_validate()'::regprocedure);
 old:='  if new.category=''revenue'' and new.key like ''revenue.%'' and new.value->>''tax_schema_version''=''2'' then';
 newtext:=$part$  if new.category='revenue' and new.key='revenue.extra' and new.approved and nullif(new.value->>'account_id','') is null then
    raise exception 'extra_revenue_account_required';
  end if;
  if new.category='tax' and new.key like 'tax.extra.%' and new.approved and (nullif(new.value->>'tax_rate_id','') is null or not exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and r.removed_at is null and coalesce(r.payload->>'is_active','true')='true' and r.payload->>'tax_type' in ('SALES','OUT_OF_SCOPE')
  )) then raise exception 'extra_type_tax_mapping_required'; end if;
  if new.category='tax' and new.key like 'tax.extra.%' and new.approved and exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and (r.payload->>'rate')::numeric=0
  ) and length(trim(coalesce(new.value->>'general_exemption_reason','')))<3 then raise exception 'general_tax_exemption_reason_required'; end if;
  if new.category='revenue' and new.key like 'revenue.%' and new.key<>'revenue.extra' and new.value->>'tax_schema_version'='2' then$part$;
 if strpos(d,old)=0 then raise exception 'validation definition changed'; end if;
 execute replace(d,old,newtext);
 d:=pg_get_functiondef('public._sf_post_payload(uuid,uuid)'::regprocedure);
 old:='cat text;'; if strpos(d,old)=0 then raise exception 'payload declaration changed'; end if;
 d:=replace(d,old,'cat text; type_tax jsonb; type_key text;');
 old:='  IF m IS NULL AND a.kind LIKE ''extra:%'' THEN';
 if strpos(d,old)=0 then raise exception 'fallback changed'; end if;
 d:=replace(d,old,'  IF m IS NULL AND NOT is_open AND a.kind LIKE ''extra:%'' THEN');
 old:='  IF m IS NULL THEN issues:=issues||jsonb_build_array(''mapping_missing:''||k); END IF;';
 newtext:=$part$  IF m IS NULL THEN issues:=issues||jsonb_build_array('mapping_missing:'||k); END IF;
  type_tax:=NULL;
  IF NOT is_open AND a.kind LIKE 'extra:%' THEN
   type_key:='tax.'||substr(k,9);
   SELECT w.value INTO type_tax FROM wf_mappings w JOIN wf_reference r ON r.connection_id=w.connection_id AND r.resource='tax_rates' AND r.external_id=w.value->>'tax_rate_id'
    WHERE w.connection_id=_connection AND w.category='tax' AND w.key=type_key AND w.approved AND w.disabled_at IS NULL AND w.cancelled_at IS NULL
      AND (w.school_id IS NULL OR w.school_id=c.school_id) AND w.effective_from<=c.paid_at::date AND (w.effective_to IS NULL OR w.effective_to>=c.paid_at::date)
      AND r.removed_at IS NULL AND coalesce(r.payload->>'is_active','true')='true' AND r.payload->>'tax_type' IN ('SALES','OUT_OF_SCOPE') ORDER BY w.school_id NULLS LAST LIMIT 1;
   IF type_tax IS NULL THEN
    SELECT w.value INTO type_tax FROM wf_mappings w JOIN wf_reference r ON r.connection_id=w.connection_id AND r.resource='tax_rates' AND r.external_id=w.value->>'tax_rate_id'
     WHERE w.connection_id=_connection AND w.category='revenue' AND w.key=k AND w.approved AND w.disabled_at IS NULL AND w.cancelled_at IS NULL
       AND (w.school_id IS NULL OR w.school_id=c.school_id) AND w.effective_from<=c.paid_at::date AND (w.effective_to IS NULL OR w.effective_to>=c.paid_at::date)
       AND r.removed_at IS NULL AND coalesce(r.payload->>'is_active','true')='true' AND r.payload->>'tax_type' IN ('SALES','OUT_OF_SCOPE') ORDER BY w.school_id NULLS LAST LIMIT 1;
   END IF;
   IF type_tax IS NULL THEN issues:=issues||jsonb_build_array('tax_mapping_missing:'||type_key); END IF;
  END IF;$part$;
 if strpos(d,old)=0 then raise exception 'payload blocker changed'; end if; d:=replace(d,old,newtext);
 old:='CASE WHEN is_open THEN NULL WHEN a.kind=''tuition''';
 if strpos(d,old)=0 then raise exception 'tax expression changed'; end if;
 d:=replace(d,old,'CASE WHEN is_open THEN NULL WHEN a.kind LIKE ''extra:%'' THEN type_tax->>''tax_rate_id'' WHEN a.kind=''tuition''');
 old:='CASE WHEN NOT is_open AND a.kind=''tuition''';
 if strpos(d,old)=0 then raise exception 'reason expression changed'; end if;
 d:=replace(d,old,'CASE WHEN NOT is_open AND a.kind LIKE ''extra:%'' THEN type_tax->>''general_exemption_reason'' WHEN NOT is_open AND a.kind=''tuition''');
 execute d;
END $patch$;
CREATE OR REPLACE FUNCTION public._sf_mapping_needs(_connection uuid, _school uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $body$
 select coalesce(jsonb_agg(jsonb_build_object('key',n.k,'category',n.cat,'label',n.lbl) order by n.k),'[]'::jsonb) from (
 select distinct 'revenue.extra.'||t.id::text k,'revenue' cat,t.name||' (أو حساب الإيراد العام للرسوم الإضافية)' lbl
 from sf_extra_types t join sf_extra_fees f on f.type_id=t.id where f.school_id=_school and t.active
 and not exists(select 1 from wf_mappings w where w.connection_id=_connection and w.school_id=_school and w.category='revenue' and w.key in ('revenue.extra.'||t.id::text,'revenue.extra') and w.approved and w.disabled_at is null and w.cancelled_at is null)
 union all
 select distinct 'tax.extra.'||t.id::text,'tax',t.name||' — الضريبة المعتمدة لنوع الرسم'
 from sf_extra_types t join sf_extra_fees f on f.type_id=t.id where f.school_id=_school and t.active
 and not exists(select 1 from wf_mappings w join wf_reference r on r.connection_id=w.connection_id and r.resource='tax_rates' and r.external_id=w.value->>'tax_rate_id'
 where w.connection_id=_connection and w.school_id=_school and ((w.category='tax' and w.key='tax.extra.'||t.id::text) or (w.category='revenue' and w.key='revenue.extra.'||t.id::text)) and w.approved and w.disabled_at is null and w.cancelled_at is null and w.effective_from<=current_date and (w.effective_to is null or w.effective_to>=current_date) and r.removed_at is null and coalesce(r.payload->>'is_active','true')='true' and r.payload->>'tax_type' in ('SALES','OUT_OF_SCOPE'))
 union all select 'receivable.opening','receivable','ذمم الأرصدة الافتتاحية' where not exists(select 1 from wf_mappings w where w.connection_id=_connection and w.school_id=_school and w.category='receivable' and w.key='receivable.opening' and w.approved and w.disabled_at is null and w.cancelled_at is null)
 ) n
$body$;
REVOKE ALL ON FUNCTION public._sf_mapping_needs(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_mapping_needs(uuid,uuid) TO service_role;