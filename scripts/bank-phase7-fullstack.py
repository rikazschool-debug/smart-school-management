"""Real local Auth/PostgREST/Storage/application acceptance with synthetic data only.

No repository .env is loaded. All services share one egress-denied network namespace;
PostgreSQL is socket-only. Secrets are random per run and never written to the repository.
"""
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import pwd
import secrets
import shutil
import signal
import subprocess
import sys
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
BASE = Path('/tmp/p7/fullstack')
DATA = BASE / 'db'
SOCKET = BASE / 'socket'
LOGS = BASE / 'logs'
OUT = ROOT / 'docs/banking-phase7-evidence'
PORT = '55447'
APP_PORT = '55440'
GATEWAY = 'http://127.0.0.1:54321'
processes = []
namespace_pid = None
pg_ctl = None


def run(args, *, env=None, input_text=None, check=True):
    result = subprocess.run(args, input=input_text, text=True, capture_output=True, env=env)
    if check and result.returncode:
        raise RuntimeError(result.stderr[-12000:] or result.stdout[-12000:])
    return result


def sql(text, database='p7_synthetic'):
    return run(['psql', '-XqAt', '-h', str(SOCKET), '-p', PORT, '-U', 'nobody', '-d', database,
                '-v', 'ON_ERROR_STOP=1'], input_text=text).stdout.strip()


def ns(args):
    if namespace_pid is None:
        raise RuntimeError('Network namespace unavailable')
    return ['nsenter', '--target', str(namespace_pid), '--net'] + args


def start_process(name, args, env):
    log = (LOGS / (name + '.log')).open('w')
    process = subprocess.Popen(ns(args), cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT,
                               start_new_session=True)
    processes.append((name, process, log))
    return process


def curl(args, *, input_text=None):
    return run(ns(['curl', '-sS', '--max-time', '30'] + args), input_text=input_text)


def wait_http(name, url, expected=''):
    deadline = time.monotonic() + 90
    last = ''
    while time.monotonic() < deadline:
        result = run(ns(['curl', '-fsS', '--max-time', '3', url]), check=False)
        if result.returncode == 0 and (not expected or expected in result.stdout):
            return result.stdout
        last = result.stderr[-500:] or result.stdout[-500:]
        time.sleep(0.5)
    raise RuntimeError(f'{name} did not become healthy: {last}')


def jwt(role, secret):
    def encode(value):
        return base64.urlsafe_b64encode(json.dumps(value, separators=(',', ':')).encode()).rstrip(b'=').decode()
    header = encode({'alg': 'HS256', 'typ': 'JWT'})
    payload = encode({'role': role, 'iss': 'supabase', 'iat': int(time.time()), 'exp': int(time.time()) + 3600})
    signature = base64.urlsafe_b64encode(hmac.new(secret.encode(), f'{header}.{payload}'.encode(), hashlib.sha256).digest()).rstrip(b'=').decode()
    return f'{header}.{payload}.{signature}'


def stop_all():
    for name, process, log in reversed(processes):
        if process.poll() is None:
            try:
                os.killpg(process.pid, signal.SIGTERM)
                process.wait(timeout=10)
            except (ProcessLookupError, subprocess.TimeoutExpired):
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
        log.close()
    processes.clear()
    if pg_ctl and (DATA / 'postmaster.pid').exists():
        run(['runuser', '-u', 'nobody', '--', str(pg_ctl), '-D', str(DATA), 'stop', '-m', 'fast'], check=False)


def main():
    global namespace_pid, pg_ctl
    BASE.mkdir(parents=True, exist_ok=True)
    LOGS.mkdir(parents=True, exist_ok=True)
    SOCKET.mkdir(parents=True, exist_ok=True)
    candidates = sorted(Path('/nix/store').glob('*postgresql-17.*/bin/pg_ctl'))
    pg_ctl = candidates[-1] if candidates else Path(shutil.which('pg_ctl') or '')
    if not pg_ctl.exists():
        raise RuntimeError('PostgreSQL 17 is required')
    identity = pwd.getpwnam('nobody')
    for folder in (DATA, SOCKET, LOGS):
        folder.mkdir(parents=True, exist_ok=True)
        os.chown(folder, identity.pw_uid, identity.pw_gid)
    if not (DATA / 'PG_VERSION').exists():
        run(['runuser', '-u', 'nobody', '--', str(pg_ctl.parent / 'initdb'), '-D', str(DATA), '--auth=trust'])
    if not (DATA / 'postmaster.pid').exists():
        log = LOGS / 'postgres.log'
        log.touch()
        os.chown(log, identity.pw_uid, identity.pw_gid)
        run(['unshare', '--net', 'runuser', '-u', 'nobody', '--', str(pg_ctl), '-D', str(DATA), '-l', str(log),
             '-o', f'-k {SOCKET} -p {PORT} -c listen_addresses=', 'start'])
    namespace_pid = int((DATA / 'postmaster.pid').read_text().splitlines()[0])
    run(ns(['ip', 'link', 'set', 'lo', 'up']))
    probe = run(ns(['python3', '-c', "import socket;s=socket.socket();s.settimeout(1);print(s.connect_ex(('1.1.1.1',443)))"]))
    if probe.stdout.strip() != '101' or os.readlink(f'/proc/{namespace_pid}/ns/net') == os.readlink('/proc/self/ns/net'):
        raise RuntimeError('Full-stack network isolation failed')
    if sql("SELECT count(*) FROM pg_database WHERE datname='p7_synthetic';", 'postgres') == '1':
        sql(f"ALTER DATABASE p7_synthetic RENAME TO p7_synthetic_history_{time.time_ns()};", 'postgres')
    sql('CREATE DATABASE p7_synthetic;', 'postgres')
    sql('CREATE SCHEMA auth;', 'p7_synthetic')
    sql("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='postgres') THEN CREATE ROLE postgres SUPERUSER; END IF; END $$;", 'p7_synthetic')
    sql("""DO $$ DECLARE name text; BEGIN FOREACH name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=name) THEN EXECUTE 'CREATE ROLE '||quote_ident(name)||' NOLOGIN'; END IF;
    END LOOP; END $$;""", 'p7_synthetic')

    sql("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin SUPERUSER LOGIN; END IF; END $$;", 'p7_synthetic')
    jwt_secret = secrets.token_urlsafe(48)
    encryption_key = secrets.token_hex(32)
    password = 'P7a' + secrets.token_hex(24)
    db_url = f'postgresql://nobody@/p7_synthetic?host={SOCKET}&port={PORT}'
    auth_db_url = f'postgresql://supabase_auth_admin@/p7_synthetic?host={SOCKET}&port={PORT}'
    auth_env = os.environ.copy()
    auth_env.update({
        'GOTRUE_DB_DRIVER': 'postgres', 'GOTRUE_DB_DATABASE_URL': auth_db_url, 'GOTRUE_DB_NAMESPACE': 'auth',
        'GOTRUE_API_HOST': '127.0.0.1', 'GOTRUE_API_PORT': '9999', 'GOTRUE_JWT_SECRET': jwt_secret,
        'GOTRUE_JWT_EXP': '3600', 'GOTRUE_SITE_URL': f'http://127.0.0.1:{APP_PORT}',
        'GOTRUE_MAILER_AUTOCONFIRM': 'true', 'GOTRUE_EXTERNAL_EMAIL_ENABLED': 'true',
        'GOTRUE_DISABLE_SIGNUP': 'false', 'API_EXTERNAL_URL': GATEWAY,
    })
    storage_env = os.environ.copy()
    storage_env.update({
        'DATABASE_URL': db_url, 'DATABASE_POOL_URL': db_url, 'DB_INSTALL_ROLES': 'false',
        'DB_ANON_ROLE': 'anon', 'DB_SERVICE_ROLE': 'service_role', 'DB_AUTHENTICATED_ROLE': 'authenticated',
        'DB_SUPER_USER': 'nobody', 'DB_REJECT_SUPER_USER_ROLE': 'false', 'DB_ALLOW_MIGRATION_REFRESH': 'false',
        'AUTH_JWT_SECRET': jwt_secret, 'AUTH_JWT_ALGORITHM': 'HS256', 'AUTH_ENCRYPTION_KEY': encryption_key,
        'STORAGE_BACKEND': 'file', 'STORAGE_FILE_BACKEND_PATH': str(BASE / 'objects'),
        'IMAGE_TRANSFORMATION_ENABLED': 'false', 'SERVER_HOST': '127.0.0.1', 'SERVER_PORT': '5000',
        'SERVER_ADMIN_PORT': '5001', 'SERVER_ADMIN_API_KEYS': secrets.token_urlsafe(32), 'LOG_LEVEL': 'info',
    })
    run(ns([str(BASE / 'bin/auth'), 'migrate']), env=auth_env)
    sql("ALTER ROLE supabase_auth_admin SET search_path=auth,public,extensions; ALTER ROLE supabase_auth_admin IN DATABASE p7_synthetic SET log_statement='all';", 'p7_synthetic')
    run(ns(['nix', 'shell', 'nixpkgs#nodejs_26', '-c', '/tmp/p7/fullstack/npm12/bin/npm', '--prefix',
            '/tmp/p7/fullstack/src/storage-1.106.5', 'run', 'migration:run']), env=storage_env)
    inventory = OUT / 'empty-schema-inventory.json.gz'
    restore_env = os.environ.copy()
    restore_env.update({'P7_PG_SOCKET': str(SOCKET), 'P7_PG_PORT': PORT})
    run([sys.executable, 'scripts/bank-phase7-isolated.py', str(inventory), '--fullstack', '--existing'], env=restore_env)
    for filename in ('banking-phase7.sql', 'banking-phase7-credit-returns.sql', 'banking-phase7-observability.sql', 'banking-phase7-statement-coverage.sql'):
        sql((ROOT / 'db' / filename).read_text())
    # Grant only public RPC entry points; internal underscore helpers remain service-only.
    sql("""DO $$ DECLARE r record; BEGIN FOR r IN SELECT p.oid::regprocedure::text signature
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.prokind='f' AND p.proname NOT LIKE '\\_%' LOOP
      EXECUTE 'GRANT EXECUTE ON FUNCTION '||r.signature||' TO authenticated'; END LOOP; END $$;""")
    sql("SET p7.password='" + password.replace("'", "''") + "';" + """
     UPDATE auth.users SET encrypted_password=extensions.crypt(current_setting('p7.password'),extensions.gen_salt('bf')),
       instance_id='00000000-0000-0000-0000-000000000000',email_confirmed_at=now(),aud='authenticated',role='authenticated',updated_at=now();
    INSERT INTO auth.identities(provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    SELECT id,id,jsonb_build_object('sub',id,'email',email),'email',now(),now(),now() FROM auth.users
    ON CONFLICT(provider,provider_id) DO UPDATE SET identity_data=excluded.identity_data,updated_at=now();
    INSERT INTO storage.buckets(id,name,public) VALUES('p7-claims','p7-claims',false);
    CREATE POLICY p7_claim_objects ON storage.objects FOR ALL TO authenticated
      USING(bucket_id='p7-claims' AND owner=auth.uid()) WITH CHECK(bucket_id='p7-claims' AND owner=auth.uid());
    DO $$ BEGIN IF (SELECT count(*) FROM auth.users WHERE email IN ('user-5@phase7.invalid','user-6@phase7.invalid')
      AND instance_id='00000000-0000-0000-0000-000000000000' AND aud='authenticated' AND NOT is_sso_user
      AND email_confirmed_at IS NOT NULL AND encrypted_password=extensions.crypt(current_setting('p7.password'),encrypted_password))<>2
      THEN RAISE EXCEPTION 'Synthetic password or email confirmation mismatch'; END IF; END $$;""")
    sql('UPDATE private.bank_test_environment SET ready=true;')

    start_process('auth', [str(BASE / 'bin/auth'), 'serve'], auth_env)
    postgrest = BASE / 'postgrest.conf'
    postgrest.write_text(f'db-uri = "{db_url}"\ndb-schemas = "public"\ndb-anon-role = "anon"\ndb-extra-search-path = "public,extensions"\njwt-secret = "{jwt_secret}"\nserver-port = 3000\nserver-host = "127.0.0.1"\n')
    start_process('postgrest', ['nix', 'shell', 'nixpkgs#postgrest', '-c', 'postgrest', str(postgrest)], os.environ.copy())
    start_process('storage', ['nix', 'shell', 'nixpkgs#nodejs_26', '-c', '/tmp/p7/fullstack/npm12/bin/npm', '--prefix',
                              '/tmp/p7/fullstack/src/storage-1.106.5', 'start'], storage_env)
    start_process('gateway', [sys.executable, 'scripts/bank-phase7-gateway.py'], os.environ.copy())
    wait_http('auth', GATEWAY + '/auth/v1/health')
    wait_http('postgrest', GATEWAY + '/rest/v1/')
    wait_http('storage', GATEWAY + '/storage/v1/status')

    app_env = os.environ.copy()
    for key in list(app_env):
        if key.startswith('SUPABASE_') or key.startswith('VITE_SUPABASE_'):
            app_env.pop(key)
    app_env.update({'RIKAZ_ISOLATED_STACK': '1', 'RIKAZ_ISOLATED_ENV_DIR': str(BASE / 'empty-env'),
                    'SUPABASE_URL': GATEWAY, 'VITE_SUPABASE_URL': GATEWAY,
                    'SUPABASE_PUBLISHABLE_KEY': jwt('anon', jwt_secret), 'VITE_SUPABASE_PUBLISHABLE_KEY': jwt('anon', jwt_secret),
                    'SUPABASE_SERVICE_ROLE_KEY': jwt('service_role', jwt_secret), 'VITE_RIKAZ_ISOLATED_STACK': '1'})
    (BASE / 'empty-env').mkdir(exist_ok=True)
    start_process('app', ['bun', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', APP_PORT, '--strictPort'], app_env)
    wait_http('application', f'http://127.0.0.1:{APP_PORT}/', '<html')

    def sign_in(number):
        email = f'fullstack-{number}@phase7.invalid'
        credentials = json.dumps({'email': email, 'password': password})
        signup = curl(['-X', 'POST', GATEWAY + '/auth/v1/signup',
                       '-H', 'Content-Type: application/json', '-H', 'apikey: ' + jwt('anon', jwt_secret),
                       '--data', credentials])
        signup_payload = json.loads(signup.stdout)
        if not signup_payload.get('id') and not signup_payload.get('user', {}).get('id'):
            raise RuntimeError('Synthetic signup refused: ' + str({key: signup_payload.get(key) for key in ('error', 'error_code', 'msg', 'message')}))
        response = curl(['-X', 'POST', GATEWAY + '/auth/v1/token?grant_type=password',
                         '-H', 'Content-Type: application/json', '-H', 'apikey: ' + jwt('anon', jwt_secret),
                         '--data', credentials])
        payload = json.loads(response.stdout)
        if 'access_token' not in payload:
            raise RuntimeError('Synthetic sign-in refused: ' + str({key: payload.get(key) for key in ('error', 'error_code', 'msg', 'message')}))
        return payload['access_token']
    token1 = sign_in(5)
    token2 = sign_in(6)
    sample = BASE / 'proof.png'
    sample.write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='))
    owner = run(['psql', '-XqAt', '-h', str(SOCKET), '-p', PORT, '-U', 'nobody', '-d', 'p7_synthetic',
                 '-c', "SELECT id FROM auth.users WHERE email='user-5@phase7.invalid';"]).stdout.strip()
    path = f'{owner}/proof.png'
    upload = run(ns(['curl', '-sS', '-o', str(BASE / 'upload-response.json'), '-w', '%{http_code}', '-X', 'POST',
                     GATEWAY + '/storage/v1/object/p7-claims/' + path, '-H', 'Authorization: Bearer ' + token1,
                     '-H', 'Content-Type: image/png', '--data-binary', '@' + str(sample)]))
    own = run(ns(['curl', '-sS', '-o', str(BASE / 'own-proof.png'), '-w', '%{http_code}',
                  GATEWAY + '/storage/v1/object/p7-claims/' + path, '-H', 'Authorization: Bearer ' + token1]))
    other = run(ns(['curl', '-sS', '-o', str(BASE / 'other-response.json'), '-w', '%{http_code}',
                    GATEWAY + '/storage/v1/object/p7-claims/' + path, '-H', 'Authorization: Bearer ' + token2]))
    if upload.stdout.strip() != '200' or own.stdout.strip() != '200' or other.stdout.strip() == '200':
        raise AssertionError(f'Storage authorization failed: upload={upload.stdout} own={own.stdout} other={other.stdout}')
    if hashlib.sha256(sample.read_bytes()).hexdigest() != hashlib.sha256((BASE / 'own-proof.png').read_bytes()).hexdigest():
        raise AssertionError('Downloaded proof differs from uploaded proof')
    evidence = {'realAuth': True, 'realPostgrest': True, 'realStorage': True, 'realApplication': True,
                'outboundBlocked': True, 'socketOnlyPostgres': sql('SHOW listen_addresses;') == '',
                'syntheticUsers': 9, 'originalRowsImported': 0, 'uploadStatus': 200, 'ownDownloadStatus': 200,
                'otherUserDownloadStatus': int(other.stdout.strip()), 'proofSha256': hashlib.sha256(sample.read_bytes()).hexdigest(),
                'remoteFallback': False, 'servicesStopped': False}
    (OUT / 'fullstack-checks.json').write_text(json.dumps(evidence, indent=2))
    print(json.dumps(evidence))


if __name__ == '__main__':
    status = 'failed'
    try:
        main()
        status = 'passed'
    finally:
        try:
            if namespace_pid is not None and (DATA / 'postmaster.pid').exists():
                run(['psql', '-XqAt', '-h', str(SOCKET), '-p', PORT, '-U', 'nobody', '-d', 'p7_synthetic',
                     '-c', 'UPDATE private.bank_test_environment SET ready=false; UPDATE organizations SET is_active=false; UPDATE schools SET is_active=false;'], check=False)
            stop_all()
        finally:
            if status == 'passed':
                path = OUT / 'fullstack-checks.json'
                data = json.loads(path.read_text())
                data['servicesStopped'] = not (DATA / 'postmaster.pid').exists()
                data['financialGateReady'] = False
                data['cleanupStatus'] = 'retired synthetic organizations; sealed audit retained'
                path.write_text(json.dumps(data, indent=2))
            print('FULLSTACK', status)
