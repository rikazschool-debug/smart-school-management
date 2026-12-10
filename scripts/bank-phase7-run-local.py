"""Reproducible, socket-only phase-seven tests; no original rows or remote access.

Run inside a PostgreSQL-equipped shell as root. The only input is the committed
empty-schema inventory. Existing local attempts are renamed, never deleted.
The database server is stopped and all test authorities closed in finally.
"""
import argparse
import gzip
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

ROOT = Path(__file__).resolve().parents[1]
OUT = Path('/tmp/p7/isolated')
DATA = Path('/tmp/p7/local-db')
SOCKET = Path('/tmp/p7/local-socket')
sys.path.insert(0, str(ROOT / 'scripts'))
spec = importlib.util.spec_from_file_location('recovery', ROOT / 'scripts/bank-phase7-isolated.py')
if spec is None or spec.loader is None:
    raise RuntimeError('Recovery module missing')
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)


def command(args, log=None):
    if log:
        with log.open('w') as stream:
            subprocess.run(args, check=True, cwd=ROOT, stdout=stream, stderr=subprocess.STDOUT)
    else:
        subprocess.run(args, check=True, cwd=ROOT, stdout=subprocess.DEVNULL)


def find_pg_ctl():
    # The sandbox's /usr/bin copy lacks PostgreSQL's relative library directory.
    candidates = sorted(Path('/nix/store').glob('*postgresql-17.*/bin/pg_ctl'))
    if candidates:
        return candidates[-1]
    installed = shutil.which('pg_ctl')
    if installed:
        return Path(installed).resolve()
    raise RuntimeError('Run with nix shell nixpkgs#postgresql_17 -c python3 scripts/bank-phase7-run-local.py')


def start(pg_ctl):
    identity = pwd.getpwnam('nobody')
    for folder in (DATA, SOCKET):
        folder.mkdir(parents=True, exist_ok=True)
        os.chown(folder, identity.pw_uid, identity.pw_gid)
    if not (DATA / 'PG_VERSION').exists():
        command(['runuser', '-u', 'nobody', '--', str(pg_ctl.parent / 'initdb'), '-D', str(DATA), '--auth=trust'])
    if not (DATA / 'postmaster.pid').exists():
        log = Path('/tmp/p7/local-repeatable-server.log')
        log.touch()
        os.chown(log, identity.pw_uid, identity.pw_gid)
        command(['unshare', '--net', 'runuser', '-u', 'nobody', '--', str(pg_ctl), '-D', str(DATA), '-l', str(log),
                 '-o', '-k /tmp/p7/local-socket -p 55437 -c listen_addresses=', 'start'])
    pid = (DATA / 'postmaster.pid').read_text().splitlines()[0]
    if os.readlink(f'/proc/{pid}/ns/net') == os.readlink('/proc/self/ns/net') or r.execute('SHOW listen_addresses;', 'postgres').stdout.strip():
        raise RuntimeError('Database must have a distinct network namespace and no TCP listener')


def retire(database):
    digest_query = "SELECT count(*)||':'||encode(extensions.digest(convert_to(coalesce(string_agg(to_jsonb(e)::text,'' ORDER BY id),''),'UTF8'),'sha256'),'hex') FROM bank_events e;"
    has_audit = r.execute("SELECT to_regclass('public.bank_events') IS NOT NULL;", database).stdout.strip() == 't'
    before = r.execute(digest_query, database).stdout.strip() if has_audit else 'not-created'
    statements = []
    if r.execute("SELECT to_regclass('private.bank_test_environment') IS NOT NULL;", database).stdout.strip() == 't':
        statements.append('UPDATE private.bank_test_environment SET ready=false;')
    for table in ('organizations', 'schools', 'memberships'):
        if r.execute(f"SELECT to_regclass('public.{table}') IS NOT NULL;", database).stdout.strip() == 't':
            statements.append(f'UPDATE {table} SET is_active=false;')
    if statements:
        r.execute(' '.join(statements), database)
    after = r.execute(digest_query, database).stdout.strip() if has_audit else 'not-created'
    if before != after:
        raise AssertionError('Sealed audit changed during retirement')
    return {'database': database, 'auditBefore': before, 'auditAfter': after, 'same': True, 'ready': False, 'partialRestore': not has_audit}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--inventory', type=Path, default=ROOT / 'docs/banking-phase7-evidence/empty-schema-inventory.json.gz')
    parser.add_argument('--performance', nargs='*')
    parser.add_argument('--performance-only', action='store_true', help='resume: skip suites that already passed')
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    stamp = str(time.time_ns())
    history = OUT / ('completion-history-' + stamp)
    history.mkdir()
    for file in OUT.iterdir():
        if file.is_file() and file.suffix in ('.json', '.log'):
            shutil.copy2(file, history / file.name)
    raw = gzip.decompress(args.inventory.read_bytes()) if args.inventory.suffix == '.gz' else args.inventory.read_bytes()
    schema = json.loads(raw)
    if set(schema) != {'enums', 'tables', 'foreign_keys'} or any('rows' in table for table in schema['tables'].values()):
        raise RuntimeError('Only empty schema metadata may be imported')
    inventory = OUT / 'empty-schema.json'
    inventory.write_bytes(raw)
    pg_ctl = find_pg_ctl()
    retired = []
    try:
        start(pg_ctl)
        for name in ('p7_synthetic', 'p7_recovered'):
            if r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{name}';", 'postgres').stdout.strip() == '1':
                retired.append(retire(name))
                r.execute(f'ALTER DATABASE {name} RENAME TO {name}_history_{stamp};', 'postgres')
        command([sys.executable, 'scripts/bank-phase7-isolated.py', str(inventory)], OUT / 'completion-restore.log')
        for filename in ('banking-phase7.sql', 'banking-phase7-credit-returns.sql', 'banking-phase7-observability.sql', 'banking-phase7-statement-coverage.sql', 'banking-phase8-hardening.sql'):
            r.execute((ROOT / 'db' / filename).read_text())
        # Original phase-six authenticated interface; its internal school/action
        # checks remain authoritative. This restores, rather than widens, access.
        r.execute('GRANT EXECUTE ON FUNCTION public.bank_match_action(uuid,text,jsonb) TO authenticated;')
        command([sys.executable, 'scripts/bank-phase7-preflight.py'], OUT / 'completion-preflight.log')
        dump = OUT / 'synthetic-recovery.dump'
        with dump.open('wb') as stream:
            subprocess.run(['pg_dump', '-h', r.SOCKET, '-p', r.PORT, '-U', 'nobody', '-Fc', 'p7_synthetic'], check=True, stdout=stream)
        r.execute('CREATE DATABASE p7_recovered;', 'postgres')
        command(['pg_restore', '-h', r.SOCKET, '-p', r.PORT, '-U', 'nobody', '-d', 'p7_recovered', '--exit-on-error', str(dump)])
        for file in () if args.performance_only else ('bank-phase7-finance-e2e.py', 'bank-phase7-scenarios.py', 'bank-phase7-completion-e2e.py', 'bank-phase7-credit-return-e2e.py', 'bank-phase7-settlement-e2e.py', 'bank-phase7-audit-e2e.py', 'bank-phase7-final-e2e.py', 'bank-phase7-compound-e2e.py', 'bank-phase7-access-e2e.py'):
            command([sys.executable, 'scripts/' + file], OUT / ('completion-' + file + '.log'))
        print('Reference, affected financial regressions and completion scenarios passed.')
        if args.performance is not None:
            if not args.performance_only:
                command([sys.executable, 'scripts/bank-phase7-performance-accuracy.py'], OUT / 'completion-performance-accuracy.log')
            command([sys.executable, 'scripts/bank-phase7-performance.py', *args.performance], OUT / 'completion-performance.log')
            command([sys.executable, 'scripts/bank-phase8-concurrency.py'], OUT / 'completion-concurrency.log')
    finally:
        if (DATA / 'postmaster.pid').exists():
            for name in ('p7_synthetic', 'p7_recovered'):
                exists = r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{name}';", 'postgres').stdout.strip() == '1'
                if exists and r.execute("SELECT to_regclass('private.bank_test_environment') IS NOT NULL;", name).stdout.strip() == 't':
                    retired.append(retire(name))
            command(['runuser', '-u', 'nobody', '--', str(pg_ctl), '-D', str(DATA), 'stop', '-m', 'fast'])
        (OUT / 'completion-cleanup.json').write_text(json.dumps({'retired': retired, 'serverStopped': not (DATA / 'postmaster.pid').exists(),
             'inventorySha256': hashlib.sha256(raw).hexdigest(), 'originalRowsImported': 0}, indent=2))


if __name__ == '__main__':
    main()