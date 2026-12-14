DO $patch$
DECLARE d text; old text;
BEGIN
 d:=pg_get_functiondef('public._wf_fin_claim(uuid,uuid,uuid,uuid)'::regprocedure);
 old:='if c.financial_posting_enabled is not true'; if strpos(d,old)=0 then raise exception 'claim activation changed'; end if;
 execute replace(d,old,$part$if exists(select 1 from wf_operations x where x.id=_id and x.connection_id=_connection and x.last_error='dead_letter') then raise exception 'operation_terminal_failure'; end if;
 if c.financial_posting_enabled is not true$part$);
 d:=pg_get_functiondef('public._sf_post_payload(uuid,uuid)'::regprocedure);
 old:='  disc := CASE'; if strpos(d,old)=0 then raise exception 'discount changed'; end if;
 execute replace(d,old,$part$  IF NOT is_open THEN
   issues:=issues||coalesce((select jsonb_agg('discount_mapping_missing:'||ap.discount_id::text) from sf_applied ap where ap.obligation_id=a.ob_id and ap.active and ap.amount>0 and not exists(select 1 from wf_mappings w where w.connection_id=_connection and w.category='revenue' and w.key='discount.'||ap.discount_id and w.approved and w.disabled_at is null and w.cancelled_at is null and (w.school_id is null or w.school_id=c.school_id) and nullif(w.value->>'account_id','') is not null)),'[]');
  END IF;
  disc := CASE$part$);
END $patch$;