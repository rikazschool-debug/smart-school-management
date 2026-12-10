-- Administrative operation only: never consumed by supabase db push or the app deployer.
-- Execute on the approved TEST target after a verified backup. The LOGIN is provisioned separately.
DO $role$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rikaz_bank_worker') THEN
  CREATE ROLE rikaz_bank_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rikaz_bank_worker' AND(rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls)) THEN RAISE EXCEPTION 'bank_worker:role_attributes_require_review'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl)a WHERE a.grantee='rikaz_bank_worker'::regrole) THEN RAISE EXCEPTION 'bank_worker:unexpected_relation_grant'; END IF;
END $role$;
GRANT USAGE ON SCHEMA public TO rikaz_bank_worker;
GRANT EXECUTE ON FUNCTION public._bank_notify_lookup(uuid),public._bank_notify_reject(uuid,text,text,integer,inet),public._bank_notify_ingest(uuid,text,text,integer,inet,jsonb),public._bank_sync_tick(text),public._bank_sync_claim(text,uuid),public._bank_sync_runtime(uuid,uuid),public._bank_sync_commit(uuid,uuid,integer,jsonb,text),public._bank_sync_fail(uuid,uuid,text,boolean) TO rikaz_bank_worker;
-- Deliberately no GRANT TO postgres, no LOGIN/password and no table grants.
