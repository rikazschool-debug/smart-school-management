"""Phase 8.2 secure re-entry of the six real Vault secrets into an isolated Vault.
Values are read only from owner-managed environment secrets, never printed or written to
evidence. Source comparison uses SHA-256(decrypted_secret) computed inside a READ ONLY
transaction. The local Vault uses a new random root key and is deleted in finally.
"""
import json, os, pwd, secrets, shutil, subprocess, sys, time
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs/banking-phase8-evidence/p82-vault-reentry.json"
WORK = Path("/tmp/p8-vault-reentry")
PG_HOME = Path(os.environ.get("P8_PG_HOME", ""))
EXPECTED = "czoaudsfbinpkwqsmhrd"
MAPPING = {
    "bank_enc_key_v1": "P8_RECOVERY_BANK_ENC_KEY",
    "bank_hmac_key_v1": "P8_RECOVERY_BANK_HMAC_KEY",
    "rikaz_au_worker_secret": "P8_RECOVERY_AU_WORKER_SECRET",
    "rikaz_au_worker_url": "P8_RECOVERY_AU_WORKER_URL",
    "rikaz_service_key": "SUPABASE_SERVICE_ROLE_KEY",
    "rikaz_storage_url": "SUPABASE_URL",
}
raw = os.environ.get("RIKAZ_TEST_DB_URL", "")
u = urlparse(raw)
user = unquote(u.username or "")
if user.split(".")[-1] != EXPECTED or urlparse(os.environ.get("SUPABASE_URL", "")).hostname != f"{EXPECTED}.supabase.co":
    raise SystemExit("Refusing: not the authorized test project")
if not u.hostname or not u.hostname.endswith(".pooler.supabase.com") or not u.password:
    raise SystemExit("Refusing: invalid test database endpoint")
if not (PG_HOME / "bin/pg_ctl").exists() or not (PG_HOME / "share/postgresql/extension/supabase_vault.control").exists():
    raise SystemExit("P8_PG_HOME with supabase_vault is required")
env = os.environ.copy()
env["PGPASSWORD"] = unquote(u.password)
started = False


def run(cmd, **kw):
    kw.setdefault("text", True); kw.setdefault("capture_output", True)
    return subprocess.run(cmd, **kw)


def source_secrets():
    sql = "BEGIN READ ONLY; SELECT name||'|'||encode(extensions.digest(decrypted_secret,'sha256'),'hex') FROM vault.decrypted_secrets ORDER BY name; ROLLBACK;"
    r = run(["psql", "-XqAt", "-h", u.hostname, "-p", str(u.port or 5432), "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql], env=env, timeout=60)
    if r.returncode:
        raise RuntimeError("Source Vault digest query refused")
    return dict(line.split("|", 1) for line in r.stdout.splitlines() if "|" in line)


def local_sql(sql):
    r = run(["psql", "-XqAt", "-h", str(WORK / "socket"), "-p", "55452", "-U", "nobody", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], input=sql, timeout=60)
    if r.returncode:
        raise RuntimeError("Isolated Vault SQL failed without exposing values")
    return r.stdout.strip()


def quote(value):
    return "'" + value.replace("'", "''") + "'"


def main():
    global started
    result = {"source_project_ref": EXPECTED, "source_access": "READ ONLY; SHA-256 computed server-side", "target": "new isolated Vault root key", "values_logged": False}
    try:
        source = source_secrets()
        if WORK.exists(): shutil.rmtree(WORK)
        ident = pwd.getpwnam("nobody")
        for d in (WORK, WORK / "data", WORK / "socket"):
            d.mkdir(parents=True, exist_ok=True); os.chown(d, ident.pw_uid, ident.pw_gid)
        os.chmod(WORK, 0o700)
        key = WORK / "root.key"; key.write_text(secrets.token_hex(32) + "\n"); os.chmod(key, 0o600); os.chown(key, ident.pw_uid, ident.pw_gid)
        getkey = WORK / "getkey.sh"; getkey.write_text(f"#!/bin/sh\n{shutil.which('cat') or 'cat'} {key}\n"); os.chmod(getkey, 0o700); os.chown(getkey, ident.pw_uid, ident.pw_gid)
        r = run(["runuser", "-u", "nobody", "--", str(PG_HOME / "bin/initdb"), "-D", str(WORK / "data"), "--auth=trust"], timeout=120)
        if r.returncode: raise RuntimeError("Isolated Vault initdb failed")
        log = WORK / "postgres.log"; log.touch(); os.chown(log, ident.pw_uid, ident.pw_gid)
        opts = f"-k {WORK / 'socket'} -p 55452 -c listen_addresses= -c shared_preload_libraries=supabase_vault -c pgsodium.getkey_script={getkey} -c vault.getkey_script={getkey}"
        r = run(["unshare", "--net", "runuser", "-u", "nobody", "--", str(PG_HOME / "bin/pg_ctl"), "-D", str(WORK / "data"), "-l", str(log), "-o", opts, "start"], timeout=120)
        if r.returncode: raise RuntimeError("Isolated Vault start failed")
        started = True
        pid = int((WORK / "data/postmaster.pid").read_text().splitlines()[0])
        probe = run(["nsenter", "-t", str(pid), "-n", "python3", "-c", "import socket;s=socket.socket();s.settimeout(1);print(s.connect_ex(('1.1.1.1',443)))"], timeout=30)
        result["offline_isolation"] = probe.stdout.strip() == "101" and os.readlink(f"/proc/{pid}/ns/net") != os.readlink("/proc/self/ns/net")
        local_sql("CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; CREATE SCHEMA vault; CREATE EXTENSION supabase_vault WITH SCHEMA vault;")
        entries = []
        for name, variable in MAPPING.items():
            value = os.environ.get(variable) or os.environ.get(name)
            if not value:
                entries.append({"name": name, "input_secret": variable, "provided": False, "match": False})
                continue
            local_sql(f"SELECT vault.create_secret({quote(value)},{quote(name)});")
            got = local_sql(f"SELECT encode(extensions.digest(decrypted_secret,'sha256'),'hex') FROM vault.decrypted_secrets WHERE name={quote(name)};")
            encrypted = local_sql(f"SELECT length(s.secret)>0 AND s.secret<>d.decrypted_secret FROM vault.secrets s JOIN vault.decrypted_secrets d ON d.id=s.id WHERE s.name={quote(name)};") == "t"
            entries.append({"name": name, "input_secret": variable, "provided": True, "encrypted": encrypted, "match": got == source.get(name)})
        result["entries"] = entries
        result["matched"] = sum(x.get("match") is True for x in entries)
        result["missing_owner_inputs"] = [x["input_secret"] for x in entries if not x["provided"]]
        result["complete"] = len(entries) == 6 and all(x.get("match") and x.get("encrypted") for x in entries)
        result["status"] = "VERIFIED" if result["complete"] else "BLOCKED_OWNER_INPUT" if result["missing_owner_inputs"] else "MISMATCH"
    except Exception as error:
        result["status"] = "ERROR"; result["error"] = str(error)[:300]
    finally:
        if started:
            run(["runuser", "-u", "nobody", "--", str(PG_HOME / "bin/pg_ctl"), "-D", str(WORK / "data"), "-m", "immediate", "stop"], timeout=60)
        shutil.rmtree(WORK, ignore_errors=True)
        result["cleanup"] = not WORK.exists()
    result["run_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    OUT.write_text(json.dumps(result, indent=1, ensure_ascii=False))
    print(json.dumps({k: v for k, v in result.items() if k not in ("entries",)}, ensure_ascii=False))
    print("matched", result.get("matched"), "of 6")
    return 0 if result.get("complete") else 2

if __name__ == "__main__":
    sys.exit(main())
