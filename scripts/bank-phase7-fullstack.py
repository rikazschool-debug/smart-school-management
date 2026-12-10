"""Real local Auth/PostgREST/Storage/application acceptance with synthetic data only.

No repository .env is loaded. All services share one egress-denied network namespace;
PostgreSQL is socket-only. Secrets are random per run and never written to the repository.
"""
import base64
import hashlib
import hmac
import importlib.util
import json
import os
from pathlib import Path
import pwd
import re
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
        raise RuntimeError(result.stderr[-6000:] + '\n' + result.stdout[-6000:])
    return result


def sql(text, database='p7_synthetic'):
    return run(['psql', '-XqAt', '-h', str(SOCKET), '-p', PORT, '-U', 'nobody', '-d', database,
                '-v', 'ON_ERROR_STOP=1'], input_text=text).stdout.strip()


def restore_source_callers():
    """Replay explicit authenticated function ACLs, not every public function."""
    spec = importlib.util.spec_from_file_location('acl_restore', ROOT / 'scripts/bank-phase7-isolated.py')
    if spec is None or spec.loader is None:
        raise RuntimeError('Source ACL parser unavailable')
    recovery = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(recovery)
    commands = []
    for file in sorted((ROOT / 'supabase/migrations').glob('*.sql')):
        for statement in recovery.statements(file.read_text()):
            statement = recovery.clean(statement)
            match = re.match(r'(grant\s+(?:execute|all(?:\s+privileges)?)|revoke\s+(?:execute|all(?:\s+privileges)?))\s+on\s+function\s+(.+?)\s+(to|from)\s+([^;]+)', statement, re.I | re.S)
            if not match or 'authenticated' not in match[4].lower().split(',') and not re.search(r'\bauthenticated\b', match[4], re.I):
                continue
            for signature in re.findall(r'((?:public|private)\.\w+\([^)]*\))', match[2]):
                escaped = signature.replace("'", "''")
                action = 'GRANT EXECUTE ON FUNCTION ' + signature + ' TO authenticated' if match[1].lower().startswith('grant') else 'REVOKE EXECUTE ON FUNCTION ' + signature + ' FROM authenticated'
                commands.append(f"DO $$ BEGIN IF to_regprocedure('{escaped}') IS NOT NULL THEN {action}; END IF; END $$;")
    sql('\n'.join(commands))
    # Original session RLS helpers are caller-readable; dynamic banking grants
    # below reproduce the original phase-four grant loop, not new capabilities.
    sql('''GRANT EXECUTE ON FUNCTION public.is_platform_admin(),public.is_org_owner(uuid),public.is_school_member(uuid),public.can_manage_school(uuid),public.staff_view(uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.bank_recon_caps(uuid),public.bank_recon_accounts(uuid),public.bank_recon_overview(uuid,jsonb),public.bank_recon_transactions(uuid,jsonb),public.bank_recon_transaction(uuid,uuid),public.bank_recon_imports(uuid,jsonb),public.bank_recon_import_detail(uuid,uuid) TO authenticated;''')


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
    for name in ('fullstack-checks.json', 'browser-checks.json'):
        (OUT / name).unlink(missing_ok=True)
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
    sql('ALTER ROLE service_role BYPASSRLS;', 'p7_synthetic')
    jwt_secret = secrets.token_urlsafe(48)
    encryption_key = secrets.token_hex(32)
    password = 'P7a' + secrets.token_hex(24)
    db_url = f'postgresql://nobody@/p7_synthetic?host={SOCKET}&port={PORT}'
    auth_db_url = f'postgresql://supabase_auth_admin@/p7_synthetic?host={SOCKET}&port={PORT}'
    auth_env = os.environ.copy()
    auth_env.update({
        'GOTRUE_DB_DRIVER': 'postgres', 'GOTRUE_DB_DATABASE_URL': auth_db_url, 'GOTRUE_DB_NAMESPACE': 'auth',
        'GOTRUE_API_HOST': '127.0.0.1', 'GOTRUE_API_PORT': '9999', 'GOTRUE_JWT_SECRET': jwt_secret,
        'GOTRUE_JWT_EXP': '3600', 'GOTRUE_JWT_AUD': 'authenticated', 'GOTRUE_JWT_DEFAULT_GROUP_NAME': 'authenticated',
        'GOTRUE_SITE_URL': f'http://127.0.0.1:{APP_PORT}',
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
        'UPLOAD_FILE_SIZE_LIMIT': '5242880', 'UPLOAD_FILE_SIZE_LIMIT_STANDARD': '5242880',
        'IMAGE_TRANSFORMATION_ENABLED': 'false', 'SERVER_HOST': '127.0.0.1', 'SERVER_PORT': '5000',
        'SERVER_ADMIN_PORT': '5001', 'SERVER_ADMIN_API_KEYS': secrets.token_urlsafe(32), 'LOG_LEVEL': 'info',
    })
    run(ns([str(BASE / 'bin/auth'), 'migrate']), env=auth_env)
    sql("ALTER ROLE supabase_auth_admin SET search_path=auth,public,extensions;", 'p7_synthetic')
    run(ns(['nix', 'shell', 'nixpkgs#nodejs_26', '-c', '/tmp/p7/fullstack/npm12/bin/npm', '--prefix',
            '/tmp/p7/fullstack/src/storage-1.106.5', 'run', 'migration:run']), env=storage_env)
    inventory = OUT / 'empty-schema-inventory.json.gz'
    restore_env = os.environ.copy()
    restore_env.update({'P7_PG_SOCKET': str(SOCKET), 'P7_PG_PORT': PORT})
    run([sys.executable, 'scripts/bank-phase7-isolated.py', str(inventory), '--fullstack', '--existing'], env=restore_env)
    for filename in ('banking-phase7.sql', 'banking-phase7-credit-returns.sql', 'banking-phase7-observability.sql', 'banking-phase7-statement-coverage.sql'):
        sql((ROOT / 'db' / filename).read_text())
    restore_source_callers()
    sql("SET p7.password='" + password.replace("'", "''") + "';" + """
     UPDATE auth.users SET encrypted_password=extensions.crypt(current_setting('p7.password'),extensions.gen_salt('bf')),
       instance_id='00000000-0000-0000-0000-000000000000',email_confirmed_at=now(),aud='authenticated',role='authenticated',created_at=now(),updated_at=now(),
       confirmation_token='',recovery_token='',email_change='',email_change_token_current='',email_change_token_new='',
       phone_change='',phone_change_token='',reauthentication_token='',raw_app_meta_data='{}',raw_user_meta_data='{}';
    INSERT INTO auth.identities(provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    SELECT id,id,jsonb_build_object('sub',id,'email',email),'email',now(),now(),now() FROM auth.users
    ON CONFLICT(provider,provider_id) DO UPDATE SET identity_data=excluded.identity_data,updated_at=now();
    INSERT INTO storage.buckets(id,name,public) VALUES('p7-claims','p7-claims',false);
    INSERT INTO storage.buckets(id,name,public) VALUES('bank-claim-proofs','bank-claim-proofs',false);
    CREATE POLICY p7_claim_bucket ON storage.buckets FOR SELECT TO authenticated,anon,service_role USING(id='p7-claims');
    CREATE POLICY p7_claim_objects ON storage.objects FOR ALL TO authenticated
      USING(bucket_id='p7-claims' AND owner_id=current_setting('request.jwt.claim.sub',true) AND split_part(name,'/',1)=current_setting('request.jwt.claim.sub',true))
      WITH CHECK(bucket_id='p7-claims' AND owner_id=current_setting('request.jwt.claim.sub',true) AND split_part(name,'/',1)=current_setting('request.jwt.claim.sub',true));
    GRANT USAGE ON SCHEMA storage,auth TO authenticated,anon,service_role;
    GRANT SELECT ON storage.buckets TO authenticated,anon,service_role;
    GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,service_role;
    GRANT SELECT ON storage.objects TO anon;
    GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,anon,service_role;
    DO $$ BEGIN IF (SELECT count(*) FROM auth.users WHERE email IN ('user-5@phase7.invalid','user-6@phase7.invalid')
      AND instance_id='00000000-0000-0000-0000-000000000000' AND aud='authenticated' AND NOT is_sso_user
      AND email_confirmed_at IS NOT NULL AND encrypted_password=extensions.crypt(current_setting('p7.password'),encrypted_password))<>2
      THEN RAISE EXCEPTION 'Synthetic password or email confirmation mismatch'; END IF; END $$;""")
    # Restore only the original session-context read ACL/RLS. Financial tables stay RPC-only.
    sql("""
      GRANT SELECT ON public.profiles,public.platform_admins,public.organizations,public.schools,public.memberships,public.account_setup,public.academic_years TO authenticated;
      ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.account_setup ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "profiles self" ON public.profiles FOR SELECT TO authenticated USING(id=auth.uid());
      CREATE POLICY "self read" ON public.platform_admins FOR SELECT TO authenticated USING(user_id=auth.uid());
      CREATE POLICY "org read" ON public.organizations FOR SELECT TO authenticated USING(public.is_platform_admin() OR EXISTS(SELECT 1 FROM memberships m WHERE m.org_id=organizations.id AND m.user_id=auth.uid() AND m.is_active));
      CREATE POLICY "school read" ON public.schools FOR SELECT TO authenticated USING(public.is_platform_admin() OR public.is_org_owner(org_id) OR EXISTS(SELECT 1 FROM memberships m WHERE m.school_id=schools.id AND m.user_id=auth.uid() AND m.is_active));
      CREATE POLICY "membership read" ON public.memberships FOR SELECT TO authenticated USING(user_id=auth.uid() OR public.is_platform_admin() OR public.is_org_owner(org_id) OR (school_id IS NOT NULL AND public.can_manage_school(school_id)));
      CREATE POLICY account_setup_own ON public.account_setup FOR SELECT TO authenticated USING(user_id=auth.uid());
      CREATE POLICY "member read" ON public.academic_years FOR SELECT TO authenticated USING(public.is_school_member(school_id));
    """)
    sql('INSERT INTO private.bank_test_environment(id,ready) VALUES(true,true) ON CONFLICT(id) DO UPDATE SET ready=true;')
    os.environ['P7_PG_SOCKET'] = str(SOCKET)
    os.environ['P7_PG_PORT'] = PORT
    spec = importlib.util.spec_from_file_location('phase7_finance', ROOT / 'scripts/bank-phase7-finance-e2e.py')
    if spec is None or spec.loader is None:
        raise RuntimeError('Financial fixture module missing')
    finance = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(finance)
    finance.run(f"SELECT bank_account_save('{json.dumps({'id': finance.ACCOUNT, 'org_id': finance.ORG, 'school_id': finance.SCHOOL, 'beneficiary': 'مستفيد اصطناعي', 'visible_to_guardian': True})}'::jsonb);", user=finance.OWNER)
    pending_txn, pending_claim, pending_match, pending_students = finance.fixture(100)
    approved_txn, approved_claim, approved_match, approved_students = finance.fixture(100, student_ids=['75000000-0000-0000-0000-000000000002'])
    approved_result = json.loads(finance.run(finance.approve(approved_match, str(uuid.uuid4()), {
        'revision': finance.revision(approved_match), 'students': approved_students}), user=finance.ACCOUNTANT))
    approved_receipt = finance.scalar(f"SELECT number FROM sf_receipts WHERE collection_id=(SELECT collection_id FROM bank_collection_links WHERE transaction_id='{approved_txn}' LIMIT 1)")['number']
    # Formula-like reference is synthetic and must remain text in the actual downloaded workbook.
    malicious_txn = str(uuid.uuid4())
    finance.run(f"SET request.jwt.claim.sub='{finance.OWNER}'; SET rikaz.bank_action='claim_submit'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) VALUES('{malicious_txn}','{finance.ACCOUNT}','in','mock','SAR','T-{malicious_txn}','=1+1',1,'2026-12-09','confirmed');")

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

    sessions = {}

    def sign_in(number, existing=False):
        email = f'user-{number}@phase7.invalid' if existing else f'fullstack-{number}@phase7.invalid'
        credentials = json.dumps({'email': email, 'password': password})
        if not existing:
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
        token = payload['access_token']
        claims_part = token.split('.')[1]
        claims = json.loads(base64.urlsafe_b64decode(claims_part + '=' * (-len(claims_part) % 4)))
        if claims.get('role') != 'authenticated' or not claims.get('sub'):
            raise RuntimeError('Synthetic JWT lacks authenticated role or subject')
        payload.setdefault('expires_at', int(time.time()) + int(payload.get('expires_in', 3600)))
        sessions[str(number)] = payload
        return token
    token1 = sign_in(5)
    token2 = sign_in(6)
    sample = BASE / 'proof.png'
    sample.write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='))
    owner = run(['psql', '-XqAt', '-h', str(SOCKET), '-p', PORT, '-U', 'nobody', '-d', 'p7_synthetic',
                 '-c', "SELECT id FROM auth.users WHERE email='fullstack-5@phase7.invalid';"]).stdout.strip()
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
    for role_number in (1, 2, 5, 6):
        sign_in(role_number, existing=True)
    membership_debug = curl([GATEWAY + '/rest/v1/memberships?select=id,role,user_id,org_id,school_id&user_id=eq.' + finance.OWNER,
                             '-H', 'Authorization: Bearer ' + sessions['1']['access_token'],
                             '-H', 'apikey: ' + jwt('anon', jwt_secret)])
    if finance.OWNER not in membership_debug.stdout:
        raise AssertionError('Synthetic membership API did not return the signed-in owner')
    embedded = curl([GATEWAY + '/rest/v1/memberships?select=id,role,org_id,school_id,department_id,organizations(name),schools(name)&user_id=eq.' + finance.OWNER + '&is_active=eq.true',
                     '-H', 'Authorization: Bearer ' + sessions['1']['access_token'], '-H', 'apikey: ' + jwt('anon', jwt_secret)])
    schools_embedded = curl([GATEWAY + '/rest/v1/schools?select=id,name,org_id,organizations(name)&order=name',
                             '-H', 'Authorization: Bearer ' + sessions['1']['access_token'], '-H', 'apikey: ' + jwt('anon', jwt_secret)])
    if 'code' in embedded.stdout or 'code' in schools_embedded.stdout:
        raise AssertionError('Session relationship query failed: memberships=' + embedded.stdout + ' schools=' + schools_embedded.stdout)
    sql("""CREATE OR REPLACE FUNCTION public.p7_perm_probe(_school uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
      DECLARE sec jsonb; action text; failures jsonb := '[]'::jsonb; BEGIN
        FOR sec IN SELECT value FROM jsonb_array_elements(perm_catalog()->'sections') LOOP
          FOR action IN SELECT value FROM jsonb_array_elements_text(sec->'actions') LOOP
            BEGIN PERFORM perm_allows(_school,sec->>'key',action);
            EXCEPTION WHEN OTHERS THEN failures := failures || jsonb_build_object('section',sec->>'key','action',action,'error',SQLERRM); END;
          END LOOP;
        END LOOP; RETURN failures; END; $$;""")
    perm_failures = sql(f"SET ROLE authenticated; SET request.jwt.claim.sub='{finance.ACCOUNTANT}'; SELECT p7_perm_probe('{finance.SCHOOL}');")
    sql('DROP FUNCTION public.p7_perm_probe(uuid);')
    if perm_failures != '[]':
        raise AssertionError('Recursive permission catalog entries: ' + perm_failures[:5000])
    perm_debug = curl(['-X', 'POST', GATEWAY + '/rest/v1/rpc/perm_my_school',
                       '-H', 'Authorization: Bearer ' + sessions['2']['access_token'], '-H', 'apikey: ' + jwt('anon', jwt_secret),
                       '-H', 'Content-Type: application/json', '--data', json.dumps({'_school': finance.SCHOOL})])
    year_debug = curl([GATEWAY + '/rest/v1/academic_years?select=id,name,status,is_current,start_date,end_date&school_id=eq.' + finance.SCHOOL + '&available=eq.true',
                       '-H', 'Authorization: Bearer ' + sessions['2']['access_token'], '-H', 'apikey: ' + jwt('anon', jwt_secret)])
    if 'bank_reconciliation.financial_view' not in perm_debug.stdout or 'code' in year_debug.stdout:
        raise AssertionError('Accountant context query failed: perms=' + perm_debug.stdout + ' years=' + year_debug.stdout)
    other_claim = run(ns(['curl', '-sS', '-o', str(BASE / 'other-claim-response.json'), '-w', '%{http_code}',
                          '-X', 'POST', GATEWAY + '/rest/v1/rpc/bank_family_claim',
                          '-H', 'Authorization: Bearer ' + sessions['6']['access_token'],
                          '-H', 'apikey: ' + jwt('anon', jwt_secret), '-H', 'Content-Type: application/json',
                          '--data', json.dumps({'_id': approved_claim})]))
    if other_claim.stdout.strip() == '200' or approved_claim in (BASE / 'other-claim-response.json').read_text():
        raise AssertionError('Another organization read the guardian claim')
    browser_config = BASE / 'browser-input.json'
    browser_config.write_text(json.dumps({'app': f'http://127.0.0.1:{APP_PORT}', 'storageKey': 'sb-127-auth-token',
        'sessions': {key: sessions[key] for key in ('1', '2', '5')}, 'pendingRef': 'R-' + pending_txn,
        'approvedRef': 'R-' + approved_txn, 'claimNo': 'TEST-' + approved_claim[:8], 'receiptNumber': approved_receipt,
        'proofPath': str(sample)}))
    browser_config.chmod(0o600)
    run(ns([sys.executable, 'scripts/bank-phase7-browser.py', str(browser_config)]))
    browser_evidence = json.loads((OUT / 'browser-checks.json').read_text())
    if not browser_evidence.get('passed'):
        raise AssertionError('Authenticated browser journeys failed')
    proof = browser_evidence['guardianProof']
    forbidden_proof = curl(['-X', 'POST', GATEWAY + '/rest/v1/rpc/bank_claim_attachment_read',
                            '-H', 'Authorization: Bearer ' + sessions['6']['access_token'],
                            '-H', 'Content-Type: application/json', '-H', 'apikey: ' + jwt('anon', jwt_secret),
                            '--data', json.dumps({'_claim': proof['claim_id'], '_attachment': proof['attachment_id']})])
    if '42501' not in forbidden_proof.stdout or 'storage_path' in forbidden_proof.stdout:
        raise AssertionError('Another family obtained the real guardian proof path')

    # Complete the exact uploaded claim through the real matcher, confirmation,
    # financial approval and guardian receipt readback. The transaction is MOCK.
    uploaded = json.loads(sql(f"SELECT to_jsonb(c) FROM bank_transfer_claims c WHERE id='{proof['claim_id']}';"))
    uploaded_tx = str(uuid.uuid4())
    sql(f"SET request.jwt.claim.sub='{finance.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) "
        f"VALUES('{uploaded_tx}','{finance.ACCOUNT}','in','mock','SAR','UPLOAD-{uploaded_tx}','{uploaded['claimed_ref']}',{uploaded['amount']},'{uploaded['transfer_date']}','confirmed');")
    sql(f"SET request.jwt.claim.sub='{finance.ACCOUNTANT}'; SET ROLE authenticated; SELECT bank_match_run('{finance.SCHOOL}','{json.dumps({'txn': uploaded_tx})}'::jsonb);")
    uploaded_match = sql(f"SELECT id FROM bank_transaction_matches WHERE transaction_id='{uploaded_tx}' AND claim_id='{proof['claim_id']}' AND status='possible' ORDER BY confidence DESC LIMIT 1;")
    if not uploaded_match:
        raise AssertionError('The real guardian upload did not produce a synthetic match')
    sql(f"SET request.jwt.claim.sub='{finance.ACCOUNTANT}'; SET ROLE authenticated; SELECT bank_match_action('{uploaded_match}','confirm','{json.dumps({'idem_key': str(uuid.uuid4())})}'::jsonb);")
    uploaded_detail = json.loads(sql(f"SET request.jwt.claim.sub='{finance.ACCOUNTANT}'; SET ROLE authenticated; SELECT bank_finance_detail('{uploaded_match}');"))
    # The guardian upload stores per-student amounts; finance allocates each to
    # one of that student's obligations (created synthetically when none exists).
    claim_rows = json.loads(sql(f"SELECT coalesce(jsonb_agg(jsonb_build_object('student_id',student_id,'amount',amount)),'[]') FROM bank_transfer_claim_students WHERE claim_id='{proof['claim_id']}';"))
    if not claim_rows:
        raise AssertionError('Uploaded claim has no student amounts')
    uploaded_students = []
    for row in claim_rows:
        obligation = sql(f"SELECT id FROM sf_obligations WHERE student_id='{row['student_id']}' AND school_id='{finance.SCHOOL}' ORDER BY amount DESC LIMIT 1;")
        if not obligation:
            obligation = str(uuid.uuid4())
            sql(f"SET request.jwt.claim.sub='{finance.OWNER}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
                f"VALUES('{obligation}','{row['student_id']}','{finance.SCHOOL}','{finance.YEAR}',1,'tuition','{{}}',5000,5000);")
        uploaded_students.append({'student_id': row['student_id'], 'allocations': [{'obligation_id': obligation, 'amount': row['amount']}]})
    uploaded_approval = json.loads(finance.run(finance.approve(uploaded_match, str(uuid.uuid4()), {'revision': uploaded_detail['revision'], 'students': uploaded_students}), user=finance.ACCOUNTANT))
    uploaded_receipt = finance.scalar(f"SELECT number FROM sf_receipts WHERE collection_id='{uploaded_approval['collections'][0]}'")['number']
    uploaded_status = sql(f"SELECT status FROM bank_transfer_claims WHERE id='{proof['claim_id']}';")
    if uploaded_status != 'approved':
        raise AssertionError('Uploaded claim did not reach approved status')
    readback_config = BASE / 'upload-readback-input.json'
    readback_config.write_text(json.dumps({'app': f'http://127.0.0.1:{APP_PORT}', 'sessions': {'5': sessions['5']},
        'uploadedClaimNo': uploaded['claim_no'], 'uploadedReceipt': uploaded_receipt}))
    readback_config.chmod(0o600)
    run(ns([sys.executable, 'scripts/bank-phase7-upload-readback.py', str(readback_config)]))
    upload_readback = json.loads((OUT / 'upload-cycle-browser.json').read_text())
    if not upload_readback.get('passed'):
        raise AssertionError('Uploaded claim receipt was not visible to its guardian')

    evidence = {'realAuth': True, 'realPostgrest': True, 'realStorage': True, 'realApplication': True,
                'outboundBlocked': True, 'socketOnlyPostgres': sql('SHOW listen_addresses;') == '',
                 'syntheticUsers': int(sql('SELECT count(*) FROM auth.users;')), 'originalRowsImported': 0, 'uploadStatus': 200, 'ownDownloadStatus': 200,
                'otherUserDownloadStatus': int(other.stdout.strip()), 'otherOrganizationClaimStatus': int(other_claim.stdout.strip()),
                'proofSha256': hashlib.sha256(sample.read_bytes()).hexdigest(), 'browserChecks': browser_evidence['count'],
                'desktopJourneys': True, 'mobileJourneys': True, 'pdfAndExcelInspected': True,
                'sourceExecuteAclReplayed': True, 'guardianRealProofUploaded': True, 'guardianRealProofSha256': proof['sha256'],
                'otherFamilyProofRefused': True, 'uploadedClaimMatched': True, 'uploadedClaimApproved': uploaded_status == 'approved',
                'uploadedClaimReceiptReadback': upload_readback['passed'], 'uploadedClaimReceipt': uploaded_receipt,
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
