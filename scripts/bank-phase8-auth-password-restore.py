"""Phase 8.2 Auth password-hash backup and isolated restore drill.

Reads ONLY the authorized test project through RIKAZ_TEST_DB_URL, dumps auth.users and
auth.identities with pg_dump in a read-only session, restores both tables into a fresh
socket-only PostgreSQL with the official local Auth schema, and compares every password
hash and identity. Raw emails, password hashes and identity data never enter evidence;
the temporary dump and database are removed in finally. No bank/Wafeq/provider calls.
Usage: python3 scripts/bank-phase8-auth-password-restore.py
"""
import hashlib
import importlib.util
import json
import os
import pwd
import shutil
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_REF = "czoaudsfbinpkwqsmhrd"
WORK = Path("/tmp/p8-auth-password")
OUT = ROOT / "docs/banking-phase8-evidence/p82-auth-password-restore.json"
DUMP = WORK / "auth-users-identities.sql"
DB = "p8_auth_dr"

spec = importlib.util.spec_from_file_location("fs7", ROOT / "scripts/bank-phase7-fullstack.py")
fs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fs)
fs.BASE = WORK / "stack"
fs.DATA = fs.BASE / "db"
fs.SOCKET = fs.BASE / "socket"
fs.LOGS = fs.BASE / "logs"
fs.PORT = "55450"

checks = []
source_env = os.environ.copy()


def check(name, ok, detail=None):
    checks.append({"check": name, "pass": bool(ok), **({"detail": detail} if detail is not None else {})})
    print("PASS" if ok else "FAIL", name, "" if ok else detail)


def digest(rows):
    return hashlib.sha256("\n".join(rows).encode()).hexdigest()


def source_parts():
    raw = os.environ.get("RIKAZ_TEST_DB_URL", "")
    if not raw:
        raise RuntimeError("RIKAZ_TEST_DB_URL is required")
    url = urlparse(raw)
    user = unquote(url.username or "")
    ref = user.split(".")[-1]
    api_host = urlparse(os.environ.get("SUPABASE_URL", "")).hostname or ""
    if ref != EXPECTED_REF or api_host != f"{EXPECTED_REF}.supabase.co":
        raise RuntimeError("Refusing: database/API identity is not the authorized test project")
    if not url.hostname or not url.hostname.endswith(".pooler.supabase.com") or url.path != "/postgres":
        raise RuntimeError("Refusing: unexpected test database endpoint")
    if not url.password:
        raise RuntimeError("The test database connection has no password")
    source_env["PGPASSWORD"] = unquote(url.password)
    source_env["PGOPTIONS"] = "-c default_transaction_read_only=on"
    return url, user, ref


URL, USER, PROJECT_REF = source_parts()


def source_psql(sql):
    return subprocess.run(
        ["psql", "-XqAt", "-h", URL.hostname, "-p", str(URL.port or 5432), "-U", USER,
         "-d", URL.path.lstrip("/"), "-v", "ON_ERROR_STOP=1", "-c", "BEGIN READ ONLY; " + sql + " ROLLBACK;"],
        env=source_env, text=True, capture_output=True, timeout=60, check=True).stdout.strip()


def local_psql(sql):
    return fs.sql(sql, DB)


def user_rows(local=False):
    sql = """SELECT id||E'\\t'||coalesce(email,'')||E'\\t'||coalesce(phone,'')||E'\\t'||
                    coalesce(encrypted_password,'') FROM auth.users ORDER BY id;"""
    return (local_psql(sql) if local else source_psql(sql)).splitlines()


def identity_rows(local=False):
    sql = """SELECT provider_id||E'\\t'||user_id||E'\\t'||provider||E'\\t'||
                    coalesce(identity_data::text,'{}') FROM auth.identities ORDER BY provider_id,user_id,provider;"""
    return (local_psql(sql) if local else source_psql(sql)).splitlines()


def take_backup():
    WORK.mkdir(parents=True, exist_ok=True)
    os.chmod(WORK, 0o700)
    started = time.monotonic()
    result = subprocess.run(
        ["pg_dump", "--data-only", "--serializable-deferrable", "--no-owner", "--no-privileges", "--table=auth.users",
         "--table=auth.identities", "--file", str(DUMP), "-h", URL.hostname,
         "-p", str(URL.port or 5432), "-U", USER, "-d", URL.path.lstrip("/")],
        env=source_env, text=True, capture_output=True, timeout=120)
    if result.returncode:
        raise RuntimeError("Auth data-only pg_dump failed: " + result.stderr[-800:])
    os.chmod(DUMP, 0o600)
    check("Source: data-only Auth dump completed in a forced read-only database session", DUMP.stat().st_size > 0)
    return round(time.monotonic() - started, 2)


def start_isolated_auth():
    if fs.DATA.exists():
        shutil.rmtree(fs.DATA)
    fs.BASE.mkdir(parents=True, exist_ok=True)
    candidates = sorted(Path("/nix/store").glob("*postgresql-17.*/bin/pg_ctl"))
    fs.pg_ctl = candidates[-1] if candidates else Path(shutil.which("pg_ctl") or "")
    identity = pwd.getpwnam("nobody")
    # The unprivileged isolated server must traverse the work directory; the dump itself stays root-only (0600).
    os.chown(WORK, identity.pw_uid, identity.pw_gid)
    for directory in (fs.DATA, fs.SOCKET, fs.LOGS):
        directory.mkdir(parents=True, exist_ok=True)
        os.chown(directory, identity.pw_uid, identity.pw_gid)
    fs.run(["runuser", "-u", "nobody", "--", str(fs.pg_ctl.parent / "initdb"), "-D", str(fs.DATA), "--auth=trust"])
    log = fs.LOGS / "postgres.log"
    log.touch()
    os.chown(log, identity.pw_uid, identity.pw_gid)
    fs.run(["unshare", "--net", "runuser", "-u", "nobody", "--", str(fs.pg_ctl), "-D", str(fs.DATA),
            "-l", str(log), "-o", f"-k {fs.SOCKET} -p {fs.PORT} -c listen_addresses=", "start"])
    fs.namespace_pid = int((fs.DATA / "postmaster.pid").read_text().splitlines()[0])
    fs.run(fs.ns(["ip", "link", "set", "lo", "up"]))
    probe = fs.run(fs.ns(["python3", "-c", "import socket;s=socket.socket();s.settimeout(1);print(s.connect_ex(('1.1.1.1',443)))"]))
    check("Isolation: PostgreSQL has a separate network namespace and no internet egress",
          probe.stdout.strip() == "101" and os.readlink(f"/proc/{fs.namespace_pid}/ns/net") != os.readlink("/proc/self/ns/net"))
    fs.sql(f"CREATE DATABASE {DB};", "postgres")
    fs.sql("CREATE SCHEMA auth;", DB)
    fs.sql("""DO $$ DECLARE n text; BEGIN FOREACH n IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=n) THEN EXECUTE 'CREATE ROLE '||quote_ident(n)||' NOLOGIN'; END IF; END LOOP;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='postgres') THEN CREATE ROLE postgres SUPERUSER; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin SUPERUSER LOGIN; END IF; END $$;
      ALTER ROLE service_role BYPASSRLS;""", DB)
    auth_env = os.environ.copy()
    auth_env.update({
        "GOTRUE_DB_DRIVER": "postgres",
        "GOTRUE_DB_DATABASE_URL": f"postgresql://supabase_auth_admin@/{DB}?host={fs.SOCKET}&port={fs.PORT}",
        "GOTRUE_DB_NAMESPACE": "auth",
        "API_EXTERNAL_URL": "http://127.0.0.1:9998",
        "GOTRUE_SITE_URL": "http://127.0.0.1:1",
        "GOTRUE_JWT_SECRET": "local-migration-only-not-a-service-credential",
    })
    fs.run(fs.ns(["/tmp/p7/fullstack/bin/auth", "migrate"]), env=auth_env)
    check("Isolation: official Auth schema migrated into the empty restored database", True)


def restore_and_compare(source_users, source_identities):
    started = time.monotonic()
    restored = subprocess.run(
        ["psql", "-XqAt", "-h", str(fs.SOCKET), "-p", fs.PORT, "-U", "nobody", "-d", DB,
         "-v", "ON_ERROR_STOP=1", "-f", str(DUMP)],
        text=True, capture_output=True, timeout=120)
    if restored.returncode:
        raise RuntimeError("Isolated Auth restore failed: " + restored.stderr[-1200:])
    seconds = round(time.monotonic() - started, 2)
    restored_users = user_rows(local=True)
    restored_identities = identity_rows(local=True)
    source_passwords = [row.split("\t", 3)[0] + ":" + row.split("\t", 3)[3] for row in source_users]
    restored_passwords = [row.split("\t", 3)[0] + ":" + row.split("\t", 3)[3] for row in restored_users]
    check("Auth: every restored account keeps its id, email, phone and encrypted password",
          len(restored_users) == len(source_users) and digest(restored_users) == digest(source_users),
          {"source": len(source_users), "restored": len(restored_users)})
    check("Auth: all non-empty password hashes are byte-identical after restore",
          all(len(row.split("\t", 3)[3]) > 0 for row in restored_users) and
          digest(restored_passwords) == digest(source_passwords),
          {"password_hashes": len(restored_passwords), "sha256": digest(restored_passwords)})
    check("Auth: every sign-in identity and its identity data are identical after restore",
          len(restored_identities) == len(source_identities) and digest(restored_identities) == digest(source_identities),
          {"source": len(source_identities), "restored": len(restored_identities)})
    return seconds, digest(restored_passwords), digest(restored_users), digest(restored_identities)


def main():
    started = time.monotonic()
    result = {"source_project_ref": PROJECT_REF, "source_access": "read_only"}
    try:
        source_users = user_rows()
        source_identities = identity_rows()
        check("Source identity: authorized test project verified before connection", True, PROJECT_REF)
        result.update({"users": len(source_users), "identities": len(source_identities),
                       "nonempty_password_hashes": sum(bool(row.split("\t", 3)[3]) for row in source_users)})
        result["backup_seconds"] = take_backup()
        start_isolated_auth()
        restore_seconds, password_sha, users_sha, identities_sha = restore_and_compare(source_users, source_identities)
        result.update({"restore_seconds": restore_seconds, "password_hashes_sha256": password_sha,
                       "accounts_sha256": users_sha, "identities_sha256": identities_sha})
    except subprocess.CalledProcessError as error:
        check("Auth password-hash restore drill completed without error", False, (error.stderr or str(error))[-1200:])
    except Exception as error:
        check("Auth password-hash restore drill completed without error", False, str(error)[-1200:])
    finally:
        fs.stop_all()
        shutil.rmtree(WORK, ignore_errors=True)
        check("Cleanup: isolated services stopped and the password-bearing dump/database removed",
              not DUMP.exists() and not fs.DATA.exists())
    result.update({"total_seconds": round(time.monotonic() - started, 2), "checks": checks,
                   "passed": sum(item["pass"] for item in checks),
                   "failed": sum(not item["pass"] for item in checks),
                   "run_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, indent=1, ensure_ascii=False))
    print(result["passed"], "passed", result["failed"], "failed", result["total_seconds"], "s")
    sys.exit(1 if result["failed"] else 0)


if __name__ == "__main__":
    main()
