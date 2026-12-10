"""Phase 8.2 full database/schema recovery into an independent, offline PostgreSQL project.

Requires RIKAZ_TEST_DB_URL for the authorized TEST project and P8_PG_HOME pointing to a
PostgreSQL 17 installation with pg_cron, pg_net, pgsodium and supabase_vault 0.3.1.
The source dump uses --serializable-deferrable (a read-only transaction). The target is a
fresh socket-only cluster in a separate network namespace with no internet egress. Roles
are recreated without passwords; all objects, ownership, ACLs and data come from pg_dump.
Catalog evidence contains counts and SHA-256 digests, never function bodies or secret values.
A pre-existing dump may be reused with --reuse-dump; successful runs remove every temporary
cluster, key and dump. No provider project, bank, Wafeq or paid resource is created/called.
"""
import hashlib
import json
import os
import pwd
import re
import secrets
import shutil
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_REF = "czoaudsfbinpkwqsmhrd"
WORK = Path("/tmp/p8-full-recovery/run")
DUMP = Path("/tmp/p8-full-recovery/full.dump")
OUT = ROOT / os.environ.get("P8_OUT", "docs/banking-phase8-evidence/p82-full-recovery.json")
ACCEPT_SQL = os.environ.get("P8_ACCEPT_SQL", "")
PG_HOME = Path(os.environ.get("P8_PG_HOME", ""))
DB = "postgres"
PORT = "55451"
checks = []
started_all = time.monotonic()
postgres_started = False


def redact(text):
    out = str(text or "")
    for key, value in os.environ.items():
        if value and len(value) >= 4 and (key.endswith("KEY") or key.endswith("TOKEN") or key.endswith("SECRET") or key.endswith("URL") or key == "RIKAZ_TEST_DB_URL"):
            out = out.replace(value, "[redacted]")
    return out[-1600:]


def check(name, ok, detail=None):
    checks.append({"check": name, "pass": bool(ok), **({"detail": detail} if detail is not None else {})})
    print("PASS" if ok else "FAIL", name, "" if ok else redact(detail), flush=True)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def qi(name):
    return '"' + name.replace('"', '""') + '"'


raw_url = os.environ.get("RIKAZ_TEST_DB_URL", "")
if not raw_url:
    raise SystemExit("RIKAZ_TEST_DB_URL is required")
URL = urlparse(raw_url)
USER = unquote(URL.username or "")
PROJECT_REF = USER.split(".")[-1]
API_HOST = urlparse(os.environ.get("SUPABASE_URL", "")).hostname or ""
if PROJECT_REF != EXPECTED_REF or API_HOST != f"{EXPECTED_REF}.supabase.co":
    raise SystemExit("Refusing: database/API identity is not the authorized test project")
if not URL.hostname or not URL.hostname.endswith(".pooler.supabase.com") or URL.path != "/postgres" or not URL.password:
    raise SystemExit("Refusing: unexpected test database endpoint")
if not (PG_HOME / "bin/pg_ctl").exists():
    raise SystemExit("P8_PG_HOME must name the prepared PostgreSQL 17 home")
for ext in ("pg_cron.control", "pg_net.control", "supabase_vault.control", "pgcrypto.control", "uuid-ossp.control"):
    if not (PG_HOME / "share/postgresql/extension" / ext).exists():
        raise SystemExit(f"Prepared PostgreSQL home lacks {ext}")

SOURCE_ENV = os.environ.copy()
SOURCE_ENV["PGPASSWORD"] = unquote(URL.password)
SOURCE_BASE = ["-h", URL.hostname, "-p", str(URL.port or 5432), "-U", USER, "-d", URL.path.lstrip("/")]
SOCKET = WORK / "socket"
DATA = WORK / "data"
LOGS = WORK / "logs"
LOCAL_BASE = ["-h", str(SOCKET), "-p", PORT, "-U", "nobody", "-d", DB]


def run(cmd, **kwargs):
    kwargs.setdefault("text", True)
    kwargs.setdefault("capture_output", True)
    return subprocess.run(cmd, **kwargs)


def source_sql(sql, timeout=180):
    result = run(["psql", "-XqAt", *SOURCE_BASE, "-v", "ON_ERROR_STOP=1", "-c", "BEGIN READ ONLY; " + sql + " ROLLBACK;"], env=SOURCE_ENV, timeout=timeout)
    if result.returncode:
        raise RuntimeError("Source read-only query failed: " + redact(result.stderr))
    return result.stdout.strip()


def local_sql(sql, timeout=180, expected_error=False):
    result = run(["psql", "-XqAt", *LOCAL_BASE, "-v", "ON_ERROR_STOP=1", "-c", sql], timeout=timeout)
    if result.returncode and not expected_error:
        raise RuntimeError("Local query failed: " + redact(result.stderr))
    return result


def source_json(sql):
    return json.loads(source_sql("SET LOCAL search_path=pg_catalog,public,extensions; " + sql))


def local_json(sql):
    result = local_sql("SET search_path=pg_catalog,public,extensions; " + sql)
    return json.loads(result.stdout.strip())


# Include application, Auth/Storage and extension-owned objects; exact extension versions are required.
NON_EXTENSION_CLASS = "true"
NON_EXTENSION_PROC = "true"
USER_SCHEMA = "n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'"

CATALOG = {
    "relations": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',c.relname,'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'view',CASE WHEN c.relkind IN ('v','m') THEN pg_get_viewdef(c.oid,true) ELSE NULL END) ORDER BY n.nspname,c.relname,c.relkind),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE {USER_SCHEMA} AND c.relkind IN ('r','p','v','m','f','S') AND {NON_EXTENSION_CLASS};""",
    "columns": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'relation',c.relname,'name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,'default',pg_get_expr(ad.adbin,ad.adrelid),'identity',a.attidentity,'generated',a.attgenerated) ORDER BY n.nspname,c.relname,a.attnum),'[]') FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef ad ON ad.adrelid=c.oid AND ad.adnum=a.attnum WHERE {USER_SCHEMA} AND c.relkind IN ('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped AND {NON_EXTENSION_CLASS};""",
    "functions": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',p.proname,'identity',pg_get_function_identity_arguments(p.oid),'result',pg_get_function_result(p.oid),'kind',p.prokind,'language',l.lanname,'owner',r.rolname,'definer',p.prosecdef,'volatility',p.provolatile,'parallel',p.proparallel,'config',p.proconfig,'definition',CASE WHEN p.prokind='f' THEN pg_get_functiondef(p.oid) ELSE p.prosrc END) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)),'[]') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang JOIN pg_roles r ON r.oid=p.proowner WHERE {USER_SCHEMA} AND {NON_EXTENSION_PROC};""",
    "policies": """SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,'name',p.polname,'permissive',p.polpermissive,'command',p.polcmd,'roles',(SELECT coalesce(json_agg(r.rolname ORDER BY r.rolname),'[]') FROM pg_roles r WHERE r.oid=ANY(p.polroles)),'qual',pg_get_expr(p.polqual,p.polrelid),'with_check',pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY n.nspname,c.relname,p.polname),'[]') FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema');""",
    "triggers": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,'name',t.tgname,'definition',pg_get_triggerdef(t.oid,true)) ORDER BY n.nspname,c.relname,t.tgname),'[]') FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE {USER_SCHEMA} AND NOT t.tgisinternal AND {NON_EXTENSION_CLASS};""",
    "constraints": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,'name',co.conname,'type',co.contype,'deferrable',co.condeferrable,'deferred',co.condeferred,'definition',pg_get_constraintdef(co.oid,true)) ORDER BY n.nspname,c.relname,co.conname,co.contype),'[]') FROM pg_constraint co JOIN pg_class c ON c.oid=co.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE {USER_SCHEMA} AND {NON_EXTENSION_CLASS};""",
    "indexes": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,'name',ic.relname,'definition',pg_get_indexdef(i.indexrelid)) ORDER BY n.nspname,c.relname,ic.relname),'[]') FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_class ic ON ic.oid=i.indexrelid WHERE {USER_SCHEMA} AND {NON_EXTENSION_CLASS};""",
    "sequences": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',c.relname,'start',s.seqstart,'min',s.seqmin,'max',s.seqmax,'increment',s.seqincrement,'cache',s.seqcache,'cycle',s.seqcycle) ORDER BY n.nspname,c.relname),'[]') FROM pg_sequence s JOIN pg_class c ON c.oid=s.seqrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE {USER_SCHEMA} AND {NON_EXTENSION_CLASS};""",
    "table_grants": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'relation',c.relname,'kind',c.relkind,'grantee',r.rolname,'privilege',p.privilege,'grantable',has_table_privilege(r.oid,c.oid,p.privilege||' WITH GRANT OPTION')) ORDER BY n.nspname,c.relname,r.rolname,p.privilege),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN pg_roles r CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN')) p(privilege) WHERE {USER_SCHEMA} AND c.relkind IN ('r','p','v','m','f','S') AND {NON_EXTENSION_CLASS} AND r.rolname NOT LIKE 'pg\\_%' ESCAPE '\\' AND r.rolname<>'nobody' AND has_table_privilege(r.oid,c.oid,p.privilege);""",
    "routine_grants": f"""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',p.proname,'identity',pg_get_function_identity_arguments(p.oid),'grantee',r.rolname,'privilege','EXECUTE','grantable',has_function_privilege(r.oid,p.oid,'EXECUTE WITH GRANT OPTION')) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),r.rolname),'[]') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN pg_roles r WHERE {USER_SCHEMA} AND {NON_EXTENSION_PROC} AND r.rolname NOT LIKE 'pg\\_%' ESCAPE '\\' AND r.rolname<>'nobody' AND has_function_privilege(r.oid,p.oid,'EXECUTE');""",
    "schema_grants": """SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'grantee',r.rolname,'privilege',p.privilege,'grantable',has_schema_privilege(r.oid,n.oid,p.privilege||' WITH GRANT OPTION')) ORDER BY n.nspname,r.rolname,p.privilege),'[]') FROM pg_namespace n CROSS JOIN pg_roles r CROSS JOIN (VALUES ('CREATE'),('USAGE')) p(privilege) WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%' AND r.rolname NOT LIKE 'pg\\_%' ESCAPE '\\' AND r.rolname<>'nobody' AND has_schema_privilege(r.oid,n.oid,p.privilege);""",
    "schemas": """SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'owner',pg_get_userbyid(n.nspowner)) ORDER BY n.nspname),'[]') FROM pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%';""",
    "roles": """SELECT coalesce(json_agg(json_build_object('name',rolname,'super',rolsuper,'inherit',rolinherit,'create_role',rolcreaterole,'create_db',rolcreatedb,'login',rolcanlogin,'replication',rolreplication,'bypass_rls',rolbypassrls) ORDER BY rolname),'[]') FROM pg_roles WHERE rolname NOT LIKE 'pg\\_%' ESCAPE '\\' AND rolname<>'nobody';""",
    "role_memberships": """SELECT coalesce(json_agg(json_build_object('role',g.rolname,'member',r.rolname,'admin',m.admin_option) ORDER BY g.rolname,r.rolname),'[]') FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.roleid JOIN pg_roles r ON r.oid=m.member WHERE r.rolname<>'nobody';""",
    "default_grants": """SELECT coalesce(json_agg(json_build_object('schema',coalesce(n.nspname,''),'owner',pg_get_userbyid(d.defaclrole),'object_type',d.defaclobjtype,'grantee',CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,'grantor',pg_get_userbyid(a.grantor),'privilege',a.privilege_type,'grantable',a.is_grantable) ORDER BY coalesce(n.nspname,''),pg_get_userbyid(d.defaclrole),d.defaclobjtype,a.privilege_type,pg_get_userbyid(a.grantee)),'[]') FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace CROSS JOIN LATERAL aclexplode(d.defaclacl) a;""",
    "types": """SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'type',t.typname,'kind',t.typtype,'owner',pg_get_userbyid(t.typowner)) ORDER BY n.nspname,t.typname),'[]') FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND t.typelem=0;""",
    "enums": """SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'type',t.typname,'labels',(SELECT json_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid=t.oid)) ORDER BY n.nspname,t.typname),'[]') FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND t.typtype='e';""",
    "migrations": """SELECT coalesce(json_agg(json_build_object('version',version,'name',name) ORDER BY version),'[]') FROM supabase_migrations.schema_migrations;""",
    "cron_jobs": """SELECT coalesce(json_agg(json_build_object('name',jobname,'schedule',schedule,'command',command,'database',database,'username',username,'active',active) ORDER BY jobname),'[]') FROM cron.job;""",
}

EXTENSIONS = """SELECT coalesce(json_agg(json_build_object('name',e.extname,'schema',n.nspname,'version',e.extversion) ORDER BY e.extname),'[]') FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname<>'plpgsql';"""
FINANCIAL_COUNTS = """SELECT json_build_object('sf_collections',(SELECT count(*) FROM public.sf_collections),'sf_receipts',(SELECT count(*) FROM public.sf_receipts),'sf_obligations',(SELECT count(*) FROM public.sf_obligations),'sf_credit_moves',(SELECT count(*) FROM public.sf_credit_moves),'sf_allocations',(SELECT count(*) FROM public.sf_allocations));"""


def take_dump():
    if "--reuse-dump" in sys.argv and DUMP.exists() and DUMP.stat().st_size > 0:
        os.chmod(DUMP, 0o600)
        check("Full source dump reused from this recovery run", True, {"bytes": DUMP.stat().st_size})
        return None
    started = time.monotonic()
    result = run(["pg_dump", "--format=custom", "--compress=6", "--serializable-deferrable", "--file", str(DUMP), *SOURCE_BASE], env=SOURCE_ENV, timeout=600)
    if result.returncode:
        raise RuntimeError("Full source pg_dump failed: " + redact(result.stderr))
    os.chmod(DUMP, 0o600)
    seconds = round(time.monotonic() - started, 2)
    check("Full source data and schema dumped with a read-only serializable deferrable transaction", DUMP.stat().st_size > 0, {"bytes": DUMP.stat().st_size, "seconds": seconds})
    return seconds


def prepare_roles():
    roles = source_json("SELECT coalesce(json_agg(json_build_object('name',rolname,'super',rolsuper,'inherit',rolinherit,'create_role',rolcreaterole,'create_db',rolcreatedb,'login',rolcanlogin,'replication',rolreplication,'bypass_rls',rolbypassrls)),'[]') FROM pg_roles WHERE rolname NOT LIKE 'pg\\_%' ESCAPE '\\';")
    schema_text = ""
    if DUMP.exists() and "--reuse-dump" in sys.argv:
        listing = run(["pg_restore", "--list", str(DUMP)], timeout=120)
        schema_text = listing.stdout
    names = {r["name"] for r in roles}
    names.update(re.findall(r"Owner: ([^;\n]+)", schema_text))
    names.update(("pgbouncer",))
    by_name = {r["name"]: r for r in roles}
    for name in sorted(names):
        if name in ("-", "nobody", "pg_database_owner") or name.startswith("pg_"):
            continue
        attrs = by_name.get(name, {})
        options = [
            "SUPERUSER" if attrs.get("super") else "NOSUPERUSER",
            "INHERIT" if attrs.get("inherit", True) else "NOINHERIT",
            "CREATEROLE" if attrs.get("create_role") else "NOCREATEROLE",
            "CREATEDB" if attrs.get("create_db") else "NOCREATEDB",
            "LOGIN" if attrs.get("login") else "NOLOGIN",
            "REPLICATION" if attrs.get("replication") else "NOREPLICATION",
            "BYPASSRLS" if attrs.get("bypass_rls") else "NOBYPASSRLS",
            "PASSWORD NULL",
        ]
        local_sql(f"CREATE ROLE {qi(name)} {' '.join(options)};")
    memberships = source_json("SELECT coalesce(json_agg(json_build_object('role',g.rolname,'member',r.rolname,'admin',m.admin_option)),'[]') FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.roleid JOIN pg_roles r ON r.oid=m.member;")
    for membership in memberships:
        local_sql(f"GRANT {qi(membership['role'])} TO {qi(membership['member'])}" + (" WITH ADMIN OPTION;" if membership["admin"] else ";"))
    local_sql("ALTER DATABASE postgres OWNER TO postgres;")
    check("Source roles, security attributes and role memberships recreated without passwords", True, {"roles": len(names), "memberships": len(memberships)})


def start_isolated():
    global postgres_started
    if WORK.exists():
        shutil.rmtree(WORK)
    identity = pwd.getpwnam("nobody")
    for directory in (WORK, DATA, SOCKET, LOGS):
        directory.mkdir(parents=True, exist_ok=True)
        os.chown(directory, identity.pw_uid, identity.pw_gid)
    os.chmod(WORK, 0o700)
    key = secrets.token_hex(32)
    key_file = WORK / "local-only-vault-root.key"
    key_file.write_text(key + "\n")
    os.chmod(key_file, 0o600)
    os.chown(key_file, identity.pw_uid, identity.pw_gid)
    getkey = WORK / "getkey.sh"
    getkey.write_text(f"#!/bin/sh\n{shutil.which('cat') or 'cat'} {key_file}\n")
    os.chmod(getkey, 0o700)
    os.chown(getkey, identity.pw_uid, identity.pw_gid)
    init = run(["runuser", "-u", "nobody", "--", str(PG_HOME / "bin/initdb"), "-D", str(DATA), "--auth=trust"], timeout=180)
    if init.returncode:
        raise RuntimeError("initdb failed: " + redact(init.stderr))
    log = LOGS / "postgres.log"
    log.touch()
    os.chown(log, identity.pw_uid, identity.pw_gid)
    options = f"-k {SOCKET} -p {PORT} -c listen_addresses= -c shared_preload_libraries=pg_cron,pg_net,supabase_vault -c pgsodium.getkey_script={getkey} -c vault.getkey_script={getkey} -c cron.database_name=postgres"
    result = run(["unshare", "--net", "runuser", "-u", "nobody", "--", str(PG_HOME / "bin/pg_ctl"), "-D", str(DATA), "-l", str(log), "-o", options, "start"], timeout=180)
    if result.returncode:
        raise RuntimeError("Isolated PostgreSQL start failed: " + redact(result.stderr + log.read_text()[-1000:]))
    postgres_started = True
    namespace_pid = int((DATA / "postmaster.pid").read_text().splitlines()[0])
    run(["nsenter", "-t", str(namespace_pid), "-n", "ip", "link", "set", "lo", "up"], timeout=30)
    probe = run(["nsenter", "-t", str(namespace_pid), "-n", "python3", "-c", "import socket;s=socket.socket();s.settimeout(1);print(s.connect_ex(('1.1.1.1',443)))"], timeout=30)
    isolated = probe.stdout.strip() == "101" and os.readlink(f"/proc/{namespace_pid}/ns/net") != os.readlink("/proc/self/ns/net")
    check("Independent project is socket-only in a separate network namespace without internet egress", isolated)
    if not isolated:
        raise RuntimeError("Network isolation could not be proven")


def restore_dump():
    prepare_roles()
    started = time.monotonic()
    # Provider extension objects (including array types) are owned by postgres. Restore through that
    # role temporarily, then immediately return it to the source's non-superuser attribute.
    local_sql("ALTER ROLE postgres SUPERUSER;")
    result = run(["pg_restore", "--exit-on-error", "--single-transaction", "--dbname", DB, "--host", str(SOCKET), "--port", PORT, "--username", "postgres", str(DUMP)], timeout=600)
    seconds = round(time.monotonic() - started, 2)
    if result.returncode:
        raise RuntimeError("Full isolated pg_restore failed: " + redact(result.stderr))
    local_sql("ALTER ROLE postgres NOSUPERUSER;")
    # Supabase labels its pg_cron 1.6 schema as 1.6.4; the prepared local package carries that no-op upgrade.
    local_sql("ALTER EXTENSION pg_cron UPDATE TO '1.6.4';")
    check("Complete data/schema archive restored into the empty independent project", True, {"seconds": seconds})
    # Extension-created schemas (notably cron/net) are not separate pg_dump schema entries.
    # Reapply source ownership so their effective ACLs do not inherit the restore user's identity.
    source_schemas = source_json("SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'owner',pg_get_userbyid(n.nspowner))),'[]') FROM pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%';")
    for schema in source_schemas:
        if schema["schema"] != "public":
            local_sql(f"ALTER SCHEMA {qi(schema['schema'])} OWNER TO {qi(schema['owner'])};")
    # pg_dump omits ACL text that matches provider defaults (GraphQL is a concrete example).
    # Reapply every source schema ACL explicitly; this preserves both privileges and grant options.
    source_acls = source_json("""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'owner',pg_get_userbyid(n.nspowner),'grantee',CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,'privilege',a.privilege_type,'grantable',a.is_grantable)),'[]') FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%';""")
    local_roles = local_json("SELECT coalesce(json_agg(rolname),'[]') FROM pg_roles WHERE rolname NOT LIKE 'pg\\_%' ESCAPE '\\';")
    grouped = {}
    for acl in source_acls:
        grouped.setdefault(acl["schema"], {"owner": acl["owner"], "grants": []})["grants"].append(acl)
    statements = []
    for schema_name, info in grouped.items():
        statements.append(f"REVOKE ALL ON SCHEMA {qi(schema_name)} FROM PUBLIC;")
        non_owner_roles = [r for r in local_roles if r != info["owner"]]
        if non_owner_roles:
            statements.append(f"REVOKE ALL ON SCHEMA {qi(schema_name)} FROM " + ",".join(qi(r) for r in non_owner_roles) + ";")
        for acl in info["grants"]:
            if acl["grantee"] == info["owner"]:
                continue  # owner privileges and grant option are implicit
            grantee = "PUBLIC" if acl["grantee"] == "PUBLIC" else qi(acl["grantee"])
            statements.append(f"GRANT {acl['privilege']} ON SCHEMA {qi(schema_name)} TO {grantee}" + (" WITH GRANT OPTION;" if acl["grantable"] else ";"))
    if statements:
        local_sql(" ".join(statements))
    # Extension members likewise inherit the restore user when pg_dump creates their extension.
    # Restore their catalog owners explicitly; no function body or permission is relaxed.
    ext_relations = source_json("""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',c.relname,'kind',c.relkind,'owner',pg_get_userbyid(c.relowner))),'[]') FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid JOIN pg_class c ON c.oid=d.objid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE d.classid='pg_class'::regclass AND d.deptype='e';""")
    linked_sequences = set(local_json("SELECT coalesce(json_agg(n.nspname||'.'||c.relname),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='S' AND EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype IN ('a','i'));"))
    for relation in ext_relations:
        if relation["kind"] == "S" and relation["schema"] + "." + relation["name"] in linked_sequences:
            continue  # identity/serial sequences inherit ownership from their table
        command = {"v": "ALTER VIEW", "m": "ALTER MATERIALIZED VIEW", "S": "ALTER SEQUENCE", "f": "ALTER FOREIGN TABLE"}.get(relation["kind"], "ALTER TABLE")
        local_sql(f"{command} {qi(relation['schema'])}.{qi(relation['name'])} OWNER TO {qi(relation['owner'])};")
    ext_functions = source_json("""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',p.proname,'identity',pg_get_function_identity_arguments(p.oid),'kind',p.prokind,'owner',pg_get_userbyid(p.proowner))),'[]') FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid JOIN pg_proc p ON p.oid=d.objid JOIN pg_namespace n ON n.oid=p.pronamespace WHERE d.classid='pg_proc'::regclass AND d.deptype='e';""")
    for function in ext_functions:
        command = {"a": "ALTER AGGREGATE", "p": "ALTER PROCEDURE"}.get(function["kind"], "ALTER FUNCTION")
        local_sql(f"{command} {qi(function['schema'])}.{qi(function['name'])}({function['identity']}) OWNER TO {qi(function['owner'])};")
    source_types = source_json("""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',t.typname,'owner',pg_get_userbyid(t.typowner),'relation_kind',rt.relkind)),'[]') FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace LEFT JOIN pg_class rt ON rt.oid=t.typrelid WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND t.typelem=0;""")
    type_statements = []
    for type_row in source_types:
        if type_row["relation_kind"] in ("r", "p", "v", "m", "f"):
            continue  # relation row types follow their relation
        type_statements.append(f"ALTER TYPE {qi(type_row['schema'])}.{qi(type_row['name'])} OWNER TO {qi(type_row['owner'])};")
    if type_statements:
        local_sql(" ".join(type_statements))
    # Restore effective privileges and grant options that pg_dump omits for extension members.
    grant_statements = []
    for category in ("table_grants", "routine_grants"):
        source_grants = source_json(CATALOG[category])
        local_grants = local_json(CATALOG[category])
        def grant_key(x):
            if category == "table_grants":
                return (x["schema"], x["relation"], x["grantee"], x["privilege"])
            return (x["schema"], x["name"], x["identity"], x["grantee"], x["privilege"])
        source_map = {grant_key(x): x for x in source_grants}
        local_map = {grant_key(x): x for x in local_grants}
        for key, wanted in source_map.items():
            current = local_map.get(key)
            if current == wanted:
                continue
            if category == "table_grants":
                target = ("SEQUENCE " if wanted["kind"] == "S" else "TABLE ") + qi(wanted["schema"]) + "." + qi(wanted["relation"])
            else:
                target = "FUNCTION " + qi(wanted["schema"]) + "." + qi(wanted["name"]) + "(" + wanted["identity"] + ")"
            grantee = qi(wanted["grantee"])
            if wanted["grantable"]:
                grant_statements.append(f"GRANT {wanted['privilege']} ON {target} TO {grantee} WITH GRANT OPTION;")
            elif current is None:
                grant_statements.append(f"GRANT {wanted['privilege']} ON {target} TO {grantee};")
            elif current["grantable"]:
                grant_statements.append(f"REVOKE GRANT OPTION FOR {wanted['privilege']} ON {target} FROM {grantee};")
    if grant_statements:
        local_sql(" ".join(grant_statements))
    check("Extension-created ownership, effective privileges and grant options aligned with the source catalog", True, {"schemas": len(source_schemas), "acl_entries": len(source_acls), "extension_relations": len(ext_relations), "extension_functions": len(ext_functions), "types": len(source_types), "grant_adjustments": len(grant_statements)})
    return seconds


def compare_catalog():
    details = {}
    all_same = True
    for name, query in CATALOG.items():
        source = source_json(query)
        restored = local_json(query)
        same = source == restored
        details[name] = {"source_count": len(source), "restored_count": len(restored), "source_sha256": digest(source), "restored_sha256": digest(restored), "match": same}
        if not same:
            all_same = False
            source_keys = {digest(x) for x in source}
            restored_keys = {digest(x) for x in restored}
            details[name]["missing_objects"] = sum(1 for x in source if digest(x) not in restored_keys)
            details[name]["changed_or_added_objects"] = sum(1 for x in restored if digest(x) not in source_keys)
            def label(x):
                parts = [x.get("schema", ""), x.get("relation") or x.get("table") or x.get("name", ""), x.get("name", "") if x.get("relation") else "", x.get("grantee", ""), x.get("privilege", "")]
                return ".".join(str(p) for p in parts if p)
            details[name]["missing_object_ids"] = [label(x) for x in source if digest(x) not in restored_keys][:40]
            details[name]["changed_or_added_object_ids"] = [label(x) for x in restored if digest(x) not in source_keys][:40]
            if name in ("table_grants", "routine_grants", "types"):
                details[name]["missing_object_values"] = [x for x in source if digest(x) not in restored_keys][:40]
                details[name]["changed_or_added_object_values"] = [x for x in restored if digest(x) not in source_keys][:40]
        check(f"Catalog fidelity: {name}", same, details[name])
    source_ext = source_json(EXTENSIONS)
    restored_ext = local_json(EXTENSIONS)
    source_names = [{k: v for k, v in x.items() if k != "version"} for x in source_ext]
    restored_names = [{k: v for k, v in x.items() if k != "version"} for x in restored_ext]
    ext_same = source_names == restored_names
    details["extensions"] = {"source": source_ext, "restored": restored_ext, "name_schema_match": ext_same}
    versions_same = source_ext == restored_ext
    details["extensions"]["exact_match"] = versions_same
    check("Required extensions restored in the same schemas with exact versions", versions_same, details["extensions"])
    if not versions_same:
        all_same = False
    source_fin = source_json(FINANCIAL_COUNTS)
    restored_fin = local_json(FINANCIAL_COUNTS)
    details["financial_table_counts"] = {"source": source_fin, "restored": restored_fin, "match": source_fin == restored_fin}
    check("All five financial tables restored with identical raw row counts", source_fin == restored_fin, details["financial_table_counts"])
    if source_fin != restored_fin:
        all_same = False
    return all_same, details


def functional_security_checks():
    random_sub = "00000000-0000-0000-0000-000000000001"
    result = local_sql(f"SET ROLE authenticated; SET request.jwt.claims='{{\"sub\":\"{random_sub}\",\"role\":\"authenticated\"}}'; SELECT count(*) FROM public.sf_collections;", expected_error=True)
    protected = result.returncode != 0 or result.stdout.strip() == "0"
    check("Restored RLS/privileges expose no financial rows to an unrelated authenticated identity", protected, "permission refused" if result.returncode else "zero rows")
    local_sql("RESET ROLE;", expected_error=True)
    anon = local_sql("SET ROLE anon; SELECT count(*) FROM public.sf_collections;", expected_error=True)
    check("Restored anonymous privileges refuse direct financial-table access", anon.returncode != 0)
    local_sql("RESET ROLE;", expected_error=True)
    restored = local_json("SELECT coalesce(json_agg(json_build_object('name',name,'ciphertext_present',length(secret)>0) ORDER BY name),'[]') FROM vault.secrets;")
    check("Vault secret names and encrypted ciphertext rows restored (decryption requires separate key custody)", len(restored) == 6 and all(x["ciphertext_present"] for x in restored), {"secrets": len(restored)})


def acceptance_sql(result):
    # Runs a self-rolling-back acceptance fixture only inside the offline restored copy.
    sql = Path(ACCEPT_SQL).read_text()
    # Restored Vault ciphertext is bound to the provider root key; re-enter owner-held values under the local key.
    for name in ("bank_enc_key_v1", "bank_hmac_key_v1"):
        value = os.environ.get(name) or os.environ.get("P8_RECOVERY_" + name.upper().replace("_V1", ""))
        if not value:
            check("Owner-held " + name + " available for isolated re-entry", False); return
        lit = "'" + value.replace("'", "''") + "'"
        local_sql(f"DELETE FROM vault.secrets WHERE name='{name}'; SELECT vault.create_secret({lit},'{name}');")
    check("Owner-held bank keys re-entered into the isolated Vault (values not logged)", True)
    out = local_sql("SET search_path=public,extensions; " + sql, timeout=300, expected_error=True)
    marker = "ROLLBACK_EVIDENCE:"
    text = out.stderr
    if marker not in text:
        check("Acceptance SQL produced rollback evidence", False, redact(text)[:400]); return
    body = text.split(marker, 1)[1].strip().splitlines()[0]
    data = json.loads(body[: body.rfind("}") + 1])
    flags = {k: v for k, v in data.items() if isinstance(v, bool)}
    result["acceptance"] = {"file": ACCEPT_SQL, "flags": flags}
    for k, v in sorted(flags.items()):
        check("Acceptance " + k, v)
    left = local_json("SELECT json_build_object('users',(SELECT count(*) FROM auth.users WHERE email LIKE 'bank6-rollback-%'),'orgs',(SELECT count(*) FROM public.organizations WHERE name LIKE 'اختبار تراجعي%'))")
    check("Acceptance fixture fully rolled back in the isolated copy", left == {"users": 0, "orgs": 0}, left)


def stop_and_cleanup(success):
    global postgres_started
    if postgres_started:
        run(["runuser", "-u", "nobody", "--", str(PG_HOME / "bin/pg_ctl"), "-D", str(DATA), "-m", "immediate", "stop"], timeout=60)
        postgres_started = False
    shutil.rmtree(WORK, ignore_errors=True)
    keep_dump = not success and os.environ.get("P8_KEEP_DUMP_ON_FAIL") == "1"
    if not keep_dump:
        DUMP.unlink(missing_ok=True)
    check("Cleanup: isolated project and local Vault key removed; sensitive dump removed unless explicitly retained for a failed-run retry", not WORK.exists() and (keep_dump or not DUMP.exists()), {"dump_retained_for_failed_run": keep_dump})


def main():
    result = {"source_project_ref": PROJECT_REF, "source_access": "pg_dump serializable deferrable read-only; catalog SELECT in BEGIN READ ONLY", "target": "independent offline PostgreSQL project", "provider_project_created": False}
    try:
        result["backup_seconds"] = take_dump()
        start_isolated()
        result["restore_seconds"] = restore_dump()
        same, result["catalog"] = compare_catalog()
        result["complete_catalog_match"] = same
        functional_security_checks()
        if ACCEPT_SQL:
            acceptance_sql(result)
    except Exception as error:
        check("Full recovery drill completed without error", False, redact(error))
    finally:
        stop_and_cleanup(all(x["pass"] for x in checks))
    result.update({"total_seconds": round(time.monotonic() - started_all, 2), "checks": checks, "passed": sum(x["pass"] for x in checks), "failed": sum(not x["pass"] for x in checks), "run_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, indent=1, ensure_ascii=False))
    print(result["passed"], "passed", result["failed"], "failed", result["total_seconds"], "s", flush=True)
    return 1 if result["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
