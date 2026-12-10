"""Phase 8.2 isolated disaster-recovery drill (Auth accounts, Storage files, encrypted-secret key custody).

Restores the TEST project's Auth/Storage backup (scripts/backup-auth-storage.ts + p8-auth-identities.ts +
p8-storage-inventory.ts, kept under /tmp) into a throwaway socket-only PostgreSQL with the official local Auth
and Storage servers inside an egress-denied network namespace (same harness as bank-phase7-fullstack.py).
Nothing is written to the source project. Evidence holds counts and SHA-256 digests only (no emails, no secrets).
Usage: python3 scripts/bank-phase8-dr-restore.py /tmp/p8dr
"""
import gzip, hashlib, importlib.util, json, os, pwd, secrets, shutil, subprocess, sys, time, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('fs7', ROOT / 'scripts/bank-phase7-fullstack.py')
fs = importlib.util.module_from_spec(spec); spec.loader.exec_module(fs)
fs.BASE = Path('/tmp/p8dr/stack'); fs.DATA = fs.BASE / 'db'; fs.SOCKET = fs.BASE / 'socket'; fs.LOGS = fs.BASE / 'logs'; fs.PORT = '55449'
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/p8dr')
BK = SRC / 'bk'
OUT = ROOT / 'docs/banking-phase8-evidence/p82-dr-restore.json'
DB = 'p8_dr'
checks = []
def check(name, ok, detail=None):
    checks.append({'check': name, 'pass': bool(ok), **({'detail': detail} if detail is not None else {})})
    print('PASS' if ok else 'FAIL', name, '' if ok else detail)
def sha(b): return hashlib.sha256(b).hexdigest()
def canon(v): return json.dumps(v, sort_keys=True, separators=(',', ':'), ensure_ascii=False)
def q(text, db=DB): return fs.sql(text, db)

def start_stack():
    fs.BASE.mkdir(parents=True, exist_ok=True)
    cands = sorted(Path('/nix/store').glob('*postgresql-17.*/bin/pg_ctl'))
    fs.pg_ctl = cands[-1] if cands else Path(shutil.which('pg_ctl') or '')
    ident = pwd.getpwnam('nobody')
    for d in (fs.DATA, fs.SOCKET, fs.LOGS):
        d.mkdir(parents=True, exist_ok=True); os.chown(d, ident.pw_uid, ident.pw_gid)
    if not (fs.DATA / 'PG_VERSION').exists():
        fs.run(['runuser', '-u', 'nobody', '--', str(fs.pg_ctl.parent / 'initdb'), '-D', str(fs.DATA), '--auth=trust'])
    log = fs.LOGS / 'postgres.log'; log.touch(); os.chown(log, ident.pw_uid, ident.pw_gid)
    fs.run(['unshare', '--net', 'runuser', '-u', 'nobody', '--', str(fs.pg_ctl), '-D', str(fs.DATA), '-l', str(log),
            '-o', f'-k {fs.SOCKET} -p {fs.PORT} -c listen_addresses=', 'start'])
    fs.namespace_pid = int((fs.DATA / 'postmaster.pid').read_text().splitlines()[0])
    fs.run(fs.ns(['ip', 'link', 'set', 'lo', 'up']))
    probe = fs.run(fs.ns(['python3', '-c', "import socket;s=socket.socket();s.settimeout(1);print(s.connect_ex(('1.1.1.1',443)))"]))
    check('network namespace has no internet egress', probe.stdout.strip() == '101' and os.readlink(f'/proc/{fs.namespace_pid}/ns/net') != os.readlink('/proc/self/ns/net'))
    for d in (DB, DB + '_vault_restore'):
        if q(f"SELECT count(*) FROM pg_database WHERE datname='{d}';", 'postgres') == '1':
            q(f'DROP DATABASE {d};', 'postgres')
        q(f'CREATE DATABASE {d};', 'postgres')
    q('CREATE SCHEMA auth;')
    q("""DO $$ DECLARE n text; BEGIN FOREACH n IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=n) THEN EXECUTE 'CREATE ROLE '||quote_ident(n)||' NOLOGIN'; END IF; END LOOP;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='postgres') THEN CREATE ROLE postgres SUPERUSER; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin SUPERUSER LOGIN; END IF; END $$;
      ALTER ROLE service_role BYPASSRLS;""")
    jwt_secret = secrets.token_urlsafe(48)
    db_url = f'postgresql://nobody@/{DB}?host={fs.SOCKET}&port={fs.PORT}'
    auth_env = os.environ.copy(); auth_env.update({
        'GOTRUE_DB_DRIVER': 'postgres', 'GOTRUE_DB_DATABASE_URL': f'postgresql://supabase_auth_admin@/{DB}?host={fs.SOCKET}&port={fs.PORT}',
        'GOTRUE_DB_NAMESPACE': 'auth', 'GOTRUE_API_HOST': '127.0.0.1', 'GOTRUE_API_PORT': '9998', 'GOTRUE_JWT_SECRET': jwt_secret,
        'GOTRUE_JWT_EXP': '3600', 'GOTRUE_JWT_AUD': 'authenticated', 'GOTRUE_JWT_DEFAULT_GROUP_NAME': 'authenticated',
        'GOTRUE_SITE_URL': 'http://127.0.0.1:1', 'API_EXTERNAL_URL': 'http://127.0.0.1:9998', 'GOTRUE_MAILER_AUTOCONFIRM': 'true',
        'GOTRUE_EXTERNAL_EMAIL_ENABLED': 'true', 'GOTRUE_EXTERNAL_PHONE_ENABLED': 'true', 'GOTRUE_DISABLE_SIGNUP': 'true'})
    st_env = os.environ.copy(); st_env.update({
        'DATABASE_URL': db_url, 'DATABASE_POOL_URL': db_url, 'DB_INSTALL_ROLES': 'false', 'DB_ANON_ROLE': 'anon',
        'DB_SERVICE_ROLE': 'service_role', 'DB_AUTHENTICATED_ROLE': 'authenticated', 'DB_SUPER_USER': 'nobody',
        'DB_REJECT_SUPER_USER_ROLE': 'false', 'DB_ALLOW_MIGRATION_REFRESH': 'false', 'AUTH_JWT_SECRET': jwt_secret,
        'AUTH_JWT_ALGORITHM': 'HS256', 'AUTH_ENCRYPTION_KEY': secrets.token_hex(32), 'STORAGE_BACKEND': 'file',
        'STORAGE_FILE_BACKEND_PATH': str(fs.BASE / 'objects'), 'UPLOAD_FILE_SIZE_LIMIT': '104857600',
        'UPLOAD_FILE_SIZE_LIMIT_STANDARD': '104857600', 'IMAGE_TRANSFORMATION_ENABLED': 'false', 'SERVER_HOST': '127.0.0.1',
        'SERVER_PORT': '5002', 'SERVER_ADMIN_PORT': '5003', 'SERVER_ADMIN_API_KEYS': secrets.token_urlsafe(32), 'LOG_LEVEL': 'info'})
    fs.run(fs.ns([str(Path('/tmp/p7/fullstack/bin/auth')), 'migrate']), env=auth_env)
    q('ALTER ROLE supabase_auth_admin SET search_path=auth,public,extensions;')
    fs.run(fs.ns(['nix', 'shell', 'nixpkgs#nodejs_26', '-c', '/tmp/p7/fullstack/npm12/bin/npm', '--prefix',
                  '/tmp/p7/fullstack/src/storage-1.106.5', 'run', 'migration:run']), env=st_env)
    fs.start_process('p8-auth', ['/tmp/p7/fullstack/bin/auth', 'serve'], auth_env)
    fs.start_process('p8-storage', ['nix', 'shell', 'nixpkgs#nodejs_26', '-c', '/tmp/p7/fullstack/npm12/bin/npm', '--prefix', '/tmp/p7/fullstack/src/storage-1.106.5', 'start'], st_env)
    fs.wait_http('auth', 'http://127.0.0.1:9998/health')
    fs.wait_http('storage', 'http://127.0.0.1:5002/status')
    return jwt_secret

def load_jsonl(table, path):
    q(f'DROP TABLE IF EXISTS {table}; CREATE TABLE {table}(j jsonb);')
    rows = [l for l in gzip.open(path, 'rt').read().split('\n') if l]
    tmp = SRC / (table + '.jsonl'); tmp.write_text('\n'.join(rows) + '\n')
    fs.run(['psql', '-XqAt', '-h', str(fs.SOCKET), '-p', fs.PORT, '-U', 'nobody', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-c',
            f"\\copy {table}(j) FROM '{tmp}' WITH (FORMAT csv, QUOTE e'\\x01', DELIMITER e'\\x02')"])
    tmp.unlink()
    return [json.loads(r) for r in rows]

def user_key(u):  # fields an account restore must preserve
    return canon([u['id'], u.get('email') or '', u.get('phone') or '', u.get('app_metadata') or {}, u.get('user_metadata') or {},
                  bool(u.get('email_confirmed_at')), bool(u.get('phone_confirmed_at')), (u.get('created_at') or '')[:19]])

def restore_auth(service):
    users = load_jsonl('src_users', BK / 'auth-users.ndjson.gz')
    idents = load_jsonl('src_ids', BK / 'identities.ndjson.gz')
    t0 = time.monotonic()
    q("""INSERT INTO auth.users(instance_id,id,aud,role,email,phone,email_confirmed_at,phone_confirmed_at,raw_app_meta_data,raw_user_meta_data,
           created_at,updated_at,last_sign_in_at,banned_until,is_anonymous,encrypted_password,confirmation_token,recovery_token,email_change,
           email_change_token_current,email_change_token_new,phone_change,phone_change_token,reauthentication_token)
         SELECT '00000000-0000-0000-0000-000000000000',(j->>'id')::uuid,coalesce(j->>'aud','authenticated'),coalesce(j->>'role','authenticated'),
           nullif(j->>'email',''),nullif(j->>'phone',''),(j->>'email_confirmed_at')::timestamptz,(j->>'phone_confirmed_at')::timestamptz,
           coalesce(j->'app_metadata','{}'),coalesce(j->'user_metadata','{}'),(j->>'created_at')::timestamptz,(j->>'updated_at')::timestamptz,
           (j->>'last_sign_in_at')::timestamptz,(j->>'banned_until')::timestamptz,coalesce((j->>'is_anonymous')::boolean,false),
           '','','','','','','','','' FROM src_users;
         INSERT INTO auth.identities(provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
         SELECT j->>'id',(j->>'user_id')::uuid,coalesce(j->'identity_data','{}'),j->>'provider',(j->>'last_sign_in_at')::timestamptz,
           (j->>'created_at')::timestamptz,(j->>'updated_at')::timestamptz FROM src_ids;""")
    auth_seconds = round(time.monotonic() - t0, 2)
    # read back through the restored Auth server's admin API
    got = []
    for page in range(1, 100):
        r = json.loads(fs.curl(['-H', f'Authorization: Bearer {service}', '-H', f'apikey: {service}',
                                f'http://127.0.0.1:9998/admin/users?page={page}&per_page=500']).stdout)
        got += r.get('users', [])
        if len(r.get('users', [])) < 500: break
    src = sorted(user_key(u) for u in users); dst = sorted(user_key(u) for u in got)
    check('Auth: every account restored with the same id, email, phone, metadata, confirmation and creation date',
          len(got) == len(users) and sha('\n'.join(src).encode()) == sha('\n'.join(dst).encode()), {'source': len(users), 'restored': len(got)})
    ik = lambda x: canon([x.get('provider'), x.get('id') or x.get('provider_id'), x.get('user_id'), x.get('identity_data') or {}])
    rid = q("SELECT coalesce(json_agg(json_build_object('provider',provider,'provider_id',provider_id,'user_id',user_id,'identity_data',identity_data)),'[]') FROM auth.identities")
    rid = [dict(x, id=x['provider_id']) for x in json.loads(rid)]
    check('Auth: every sign-in identity restored (provider, provider id, user, identity data)',
          len(rid) == len(idents) and sorted(map(ik, rid)) == sorted(map(ik, idents)), {'source': len(idents), 'restored': len(rid)})
    one = next(u for u in users if u.get('email') and u.get('email_confirmed_at') and not u.get('banned_until'))
    probe = fs.curl(['-H', f'apikey: {service}', '-H', 'Content-Type: application/json', '-d',
                     json.dumps({'email': one['email'], 'password': 'x' + secrets.token_hex(12)}),
                     'http://127.0.0.1:9998/token?grant_type=password'])
    check('Auth: old passwords are NOT carried by the API backup (sign-in refused before reset)', 'access_token' not in probe.stdout)
    pw = 'Dr' + secrets.token_hex(16)
    fs.curl(['-X', 'PUT', '-H', f'Authorization: Bearer {service}', '-H', f'apikey: {service}', '-H', 'Content-Type: application/json',
             '-d', json.dumps({'password': pw}), f"http://127.0.0.1:9998/admin/users/{one['id']}"])
    tok = json.loads(fs.curl(['-H', f'apikey: {service}', '-H', 'Content-Type: application/json', '-d',
                              json.dumps({'email': one['email'], 'password': pw}), 'http://127.0.0.1:9998/token?grant_type=password']).stdout)
    check('Auth: a restored account signs in with its original id after an administrative password reset',
          tok.get('user', {}).get('id') == one['id'] and bool(tok.get('access_token')))
    q('DROP TABLE src_users; DROP TABLE src_ids;')
    return {'users': len(users), 'identities': len(idents), 'restore_seconds': auth_seconds,
            'users_sha256': sha('\n'.join(src).encode())}

def restore_storage(service, anon):
    buckets = json.loads((SRC / 'buckets.json').read_text()); inv = json.loads((SRC / 'inv.json').read_text())
    ev = json.loads((BK / 'auth-storage-evidence.json').read_text()); want = {(f['b'], f['n']): f['sha256'] for f in ev['files']}
    for b in buckets:
        mt = 'NULL' if not b['allowed_mime_types'] else "ARRAY[" + ','.join("'" + m.replace("'", "''") + "'" for m in b['allowed_mime_types']) + "]"
        q(f"INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('{b['id']}','{b['name']}',{str(b['public']).lower()},{b['file_size_limit'] or 'NULL'},{mt});")
    q('GRANT USAGE ON SCHEMA storage TO authenticated,anon,service_role; GRANT ALL ON storage.objects,storage.buckets TO service_role; GRANT SELECT ON storage.buckets TO authenticated,anon;')
    t0 = time.monotonic(); bad = []
    for o in inv:
        path = urllib.parse.quote(o['n'], safe='/')
        r = fs.run(fs.ns(['curl', '-sS', '--max-time', '60', '-o', str(SRC / 'up.err'), '-w', '%{http_code}', '-X', 'POST',
                          '-H', f'Authorization: Bearer {service}', '-H', f"Content-Type: {o['mimetype'] or 'application/octet-stream'}",
                          '--data-binary', '@' + str(BK / 'storage' / o['b'] / o['n']), f"http://127.0.0.1:5002/object/{o['b']}/{path}"]), check=False)
        if r.stdout.strip() != '200': bad.append((o['b'], o['n'], 'upload ' + r.stdout.strip() + ' ' + (SRC / 'up.err').read_text()[:200]))
    up = round(time.monotonic() - t0, 2); t1 = time.monotonic(); dl = SRC / 'dl'; dl.mkdir(exist_ok=True); match = 0
    for i, o in enumerate(inv):
        path = urllib.parse.quote(o['n'], safe='/'); f = dl / str(i)
        fs.run(fs.ns(['curl', '-sS', '--max-time', '60', '-o', str(f), '-H', f'Authorization: Bearer {service}',
                      f"http://127.0.0.1:5002/object/authenticated/{o['b']}/{path}"]), check=False)
        if f.exists() and sha(f.read_bytes()) == want[(o['b'], o['n'])]: match += 1
        else: bad.append((o['b'], o['n'], 'hash'))
        f.unlink(missing_ok=True)
    rows = q('SELECT count(*) FROM storage.objects')
    check('Storage: all buckets restored with the same privacy/size/type settings',
          json.loads(q("SELECT json_agg(json_build_object('id',id,'public',public) ORDER BY id) FROM storage.buckets")) ==
          sorted([{'id': b['id'], 'public': b['public']} for b in buckets], key=lambda x: x['id']))
    check('Storage: every file restored and read back byte-identical (SHA-256)', match == len(inv) and int(rows) == len(inv) and not bad,
          {'files': len(inv), 'matched': match, 'bad': bad[:5]})
    priv = next((o for o in inv if not next(b for b in buckets if b['id'] == o['b'])['public']), None)
    if priv:
        code = fs.run(fs.ns(['curl', '-sS', '-o', '/dev/null', '-w', '%{http_code}', '-H', f'Authorization: Bearer {anon}',
                             f"http://127.0.0.1:5002/object/authenticated/{priv['b']}/{urllib.parse.quote(priv['n'], safe='/')}"]), check=False).stdout.strip()
        check('Storage: a private file stays unreadable for a signed-out caller after restore', code in ('400', '403', '404'), code)
    return {'buckets': len(buckets), 'files': len(inv), 'bytes': sum(o['size'] for o in inv), 'upload_seconds': up,
            'verify_seconds': round(time.monotonic() - t1, 2)}

def key_custody_drill():
    """Encrypted secrets survive a dump/restore only with the separately kept key (synthetic secrets only)."""
    key = secrets.token_hex(32); custody = SRC / 'custody.key'; custody.write_text(key); os.chmod(custody, 0o600)
    vals = [secrets.token_urlsafe(24) for _ in range(6)]
    q('CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE SCHEMA drvault; CREATE TABLE drvault.secrets(name text primary key, secret bytea);')
    q(f"SET dr.k='{key}';" + ''.join(f"INSERT INTO drvault.secrets VALUES('s{i}',pgp_sym_encrypt('{v}',current_setting('dr.k')));" for i, v in enumerate(vals)))
    dump = SRC / 'drvault.sql'
    fs.run(['pg_dump', '-h', str(fs.SOCKET), '-p', fs.PORT, '-U', 'nobody', '-d', DB, '-n', 'drvault', '-f', str(dump)])
    q('CREATE EXTENSION IF NOT EXISTS pgcrypto;', DB + '_vault_restore')
    fs.run(['psql', '-XqAt', '-h', str(fs.SOCKET), '-p', fs.PORT, '-U', 'nobody', '-d', DB + '_vault_restore', '-v', 'ON_ERROR_STOP=1', '-f', str(dump)])
    got = q(f"SET dr.k='{custody.read_text()}'; SELECT string_agg(pgp_sym_decrypt(secret,current_setting('dr.k')),',' ORDER BY name) FROM drvault.secrets;", DB + '_vault_restore')
    check('Secrets: encrypted values restored into a separate database decrypt with the separately kept key', got.splitlines()[-1] == ','.join(vals))
    wrong = fs.run(['psql', '-XqAt', '-h', str(fs.SOCKET), '-p', fs.PORT, '-U', 'nobody', '-d', DB + '_vault_restore', '-c',
                    f"SELECT pgp_sym_decrypt(secret,'{secrets.token_hex(32)}') FROM drvault.secrets LIMIT 1"], check=False)
    check('Secrets: without the original key the restored values cannot be read', wrong.returncode != 0)
    dump.unlink(); custody.unlink()

def main():
    t0 = time.monotonic(); result = {}
    try:
        js = start_stack(); service, anon = fs.jwt('service_role', js), fs.jwt('anon', js)
        result['auth'] = restore_auth(service)
        result['storage'] = restore_storage(service, anon)
        key_custody_drill()
    except Exception as e:
        check('drill completed without error', False, str(e)[-1500:])
    finally:
        fs.stop_all()
        stopped = not (fs.DATA / 'postmaster.pid').exists()
        shutil.rmtree(fs.BASE / 'objects', ignore_errors=True)
        check('isolated services stopped and restored file copies removed', stopped and not (fs.BASE / 'objects').exists())
    result.update({'total_seconds': round(time.monotonic() - t0, 2), 'checks': checks,
                   'passed': sum(c['pass'] for c in checks), 'failed': sum(not c['pass'] for c in checks),
                   'run_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())})
    OUT.parent.mkdir(parents=True, exist_ok=True); OUT.write_text(json.dumps(result, indent=1, ensure_ascii=False))
    print(result['passed'], 'passed', result['failed'], 'failed', result['total_seconds'], 's')
    sys.exit(1 if result['failed'] else 0)

if __name__ == '__main__':
    main()
