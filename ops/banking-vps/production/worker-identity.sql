-- Separate reviewed administrative operation. Never an application migration.
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('rikaz-bank-production-identity',0));
DO $identity$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rikaz_bank_worker') THEN
  CREATE ROLE rikaz_bank_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rikaz_bank_worker'AND(rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls)) THEN RAISE EXCEPTION 'bank_worker:unsafe_role';END IF;
 IF EXISTS(SELECT 1 FROM pg_auth_members WHERE member='rikaz_bank_worker'::regrole) THEN RAISE EXCEPTION 'bank_worker:unexpected_membership';END IF;
 IF EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl)a WHERE a.grantee='rikaz_bank_worker'::regrole) THEN RAISE EXCEPTION 'bank_worker:unexpected_relation_grant';END IF;
END $identity$;
-- Public schema USAGE is already inherited from PUBLIC; add no schema/table/financial grant.
SET ROLE postgres;
GRANT EXECUTE ON FUNCTION public._bank_notify_lookup(uuid),public._bank_notify_reject(uuid,text,text,integer,inet),public._bank_notify_ingest(uuid,text,text,integer,inet,jsonb),public._bank_sync_tick(text),public._bank_sync_claim(text,uuid),public._bank_sync_runtime(uuid,uuid),public._bank_sync_commit(uuid,uuid,integer,jsonb,text),public._bank_sync_fail(uuid,uuid,text,boolean) TO rikaz_bank_worker;
RESET ROLE;
COMMIT;
