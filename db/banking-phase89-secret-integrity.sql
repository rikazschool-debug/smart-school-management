-- 8.9 delta. Development-only: apply in independently restored local PostgreSQL.
BEGIN;
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Local synthetic database required'; END IF; END $$;
CREATE FUNCTION public._bank_conn_secret_values(_conn uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; BEGIN
 IF NOT EXISTS(SELECT 1 FROM bank_connections WHERE id=_conn) THEN
  RAISE EXCEPTION 'bank: secret reference invalid' USING ERRCODE='42501';
 END IF;
 -- The secret's generated name binds it to one immutable connection and kind.
 -- Connection identity already fixes its bank, organization and environment.
 IF EXISTS(SELECT 1 FROM bank_connection_secrets s LEFT JOIN vault.decrypted_secrets d ON d.id=s.vault_id
   WHERE s.connection_id=_conn AND (d.id IS NULL OR d.name IS DISTINCT FROM
    format('bank_conn_%s_%s',replace(_conn::text,'-',''),s.kind))) THEN
  RAISE EXCEPTION 'bank: secret reference invalid' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(jsonb_object_agg(s.kind,d.decrypted_secret),'{}'::jsonb) INTO result
 FROM bank_connection_secrets s JOIN vault.decrypted_secrets d ON d.id=s.vault_id WHERE s.connection_id=_conn;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public._bank_conn_secret_values(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._bank_conn_secret_values(uuid) TO service_role;
-- Guard every existing secret reader/writer before it can touch a referenced value.
DO $patch$
DECLARE sig text; source text; updated text; needle text; guard text;
BEGIN
 FOR sig,needle,guard IN VALUES
 ('public._bank_conn_runtime(uuid)', 'select code into v_code from banks where id=c.bank_id;', 'perform public._bank_conn_secret_values(c.id);'),
 ('public._bank_conn_secret_put(uuid,text,jsonb)', 'v_org := public._bank_conn_org(t.connection_id);', 'perform public._bank_conn_secret_values(t.connection_id);'),
 ('public.bank_connection_secret_clear(uuid,text)', 'perform public._bank_owner_guard(v_org);', 'perform public._bank_conn_secret_values(_conn);'),
 ('public._bank_conn_secret_peer(uuid)', 'select d.decrypted_secret into v', 'perform public._bank_conn_secret_values(t.connection_id);'),
 ('public._bank_sync_runtime(uuid,uuid)', 'select b.code into code from banks b where b.id=c.bank_id;', 'perform public._bank_conn_secret_values(c.id);')
 LOOP
  IF to_regprocedure(sig) IS NULL THEN
   IF sig='public._bank_sync_runtime(uuid,uuid)' THEN CONTINUE; END IF;
   RAISE EXCEPTION 'Missing secret path: %',sig;
  END IF;
  SELECT pg_get_functiondef(to_regprocedure(sig)) INTO source;
  IF position(needle IN source)=0 THEN RAISE EXCEPTION 'Unexpected secret path: %',sig; END IF;
  updated:=CASE WHEN sig='public._bank_conn_secret_peer(uuid)' THEN replace(source,needle,guard||' '||needle)
    ELSE replace(source,needle,needle||' '||guard) END;
  EXECUTE updated;
 END LOOP;
 SELECT pg_get_functiondef('public._bank_notify_lookup(uuid)'::regprocedure) INTO source;
 needle:='(select d.decrypted_secret from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id and s.kind=''notify_key'')';
 IF position(needle IN source)=0 THEN RAISE EXCEPTION 'Unexpected notification secret reader'; END IF;
 EXECUTE replace(source,needle,'(public._bank_conn_secret_values(c.id)->>''notify_key'')');
END $patch$;
COMMIT;