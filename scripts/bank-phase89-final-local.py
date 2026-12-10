"""Final 8.9 delta: unactivated financial migrations on socket-only PostgreSQL.

No credentials, original rows, remote SQL, bank or Wafeq calls. Retains all local audit.
"""
import hashlib
import importlib.util
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path('/tmp/p89-final/local')


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'scripts' / filename)
    if spec is None or spec.loader is None:
        raise RuntimeError('Missing local test module')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    runner = load('runner', 'bank-phase7-run-local.py')
    r = runner.r
    pg = runner.find_pg_ctl()
    checks = []
    retired = []
    migrations = []
    try:
        runner.start(pg)
        stamp = str(time.time_ns())
        for name in ('p7_synthetic', 'p7_recovered'):
            if r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{name}';", 'postgres').stdout.strip() == '1':
                retired.append(runner.retire(name))
                r.execute(f'ALTER DATABASE {name} RENAME TO {name}_history_{stamp};', 'postgres')
        r.restore(ROOT / 'docs/banking-phase7-evidence/empty-schema-inventory.json.gz')
        # This dump proves the pre-migration snapshot can be decoded, not cloud recovery.
        with (OUT / 'before-migrations.dump').open('wb') as stream:
            subprocess.run(['pg_dump', '-h', r.SOCKET, '-p', r.PORT, '-U', 'nobody', '-Fc', 'p7_synthetic'], check=True, stdout=stream)
        for filename in ('banking-phase7.sql', 'banking-phase7-credit-returns.sql',
                         'banking-phase7-observability.sql', 'banking-phase7-statement-coverage.sql',
                         'banking-phase8-hardening.sql'):
            source = ROOT / 'db' / filename
            r.execute(source.read_text())
            migrations.append({'file': str(source.relative_to(ROOT)), 'sha256': hashlib.sha256(source.read_bytes()).hexdigest(), 'applied': True})
        r.execute('GRANT EXECUTE ON FUNCTION public.bank_match_action(uuid,text,jsonb) TO authenticated;')
        runner.command([sys.executable, 'scripts/bank-phase7-preflight.py'], OUT / 'preflight.log')
        dump = runner.OUT / 'synthetic-recovery.dump'
        with dump.open('wb') as stream:
            subprocess.run(['pg_dump', '-h', r.SOCKET, '-p', r.PORT, '-U', 'nobody', '-Fc', 'p7_synthetic'], check=True, stdout=stream)
        r.execute('CREATE DATABASE p7_recovered;', 'postgres')
        runner.command(['pg_restore', '-h', r.SOCKET, '-p', r.PORT, '-U', 'nobody', '-d', 'p7_recovered', '--exit-on-error', str(dump)])
        f = load('finance', 'bank-phase7-finance-e2e.py')
        f.verify_recovery()
        checks.extend(f.checks)
        # New delta validates an accountant-selected split and exact post-commit replay.
        tx, claim, match, children = f.fixture(10000, 3)
        for child, amount in zip(children, (5000, 3000, 2000)):
            child['allocations'][0]['amount'] = amount
        payload = {'revision': f.revision(match), 'students': children}
        import uuid
        key = str(uuid.uuid4())
        before = f.counts()
        result = json.loads(f.run(f.approve(match, key, payload), user=f.ACCOUNTANT))
        after = f.counts()
        for aid, rule, passed in (
            ('A069', 'Accountant posts through existing finance engine', result['linked_amount'] == 10000),
            ('A070', 'One immutable receipt per student collection, one main group', after['receipts'] - before['receipts'] == 3 and after['groups'] - before['groups'] == 1),
            ('A071', 'Exact replay has no new finance rows', json.loads(f.run(f.approve(match, key, payload), user=f.ACCOUNTANT)) == result and f.counts() == after),
        ):
            checks.append({'id': aid, 'rule': rule, 'passed': passed})
            if not passed:
                raise AssertionError(rule)
        completion = load('completion_delta', 'bank-phase7-completion-e2e.py')
        completion.prior_payments()
        completion.reversal()
        (OUT / 'previous-full-return.json').write_text(json.dumps(completion.checks, ensure_ascii=False, indent=2))
        for script, evidence in (
            ('bank-phase7-credit-return-e2e.py', 'credit-return-checks.json'),
            ('bank-phase7-settlement-e2e.py', 'settlement-checks.json'),
            ('bank-phase7-access-e2e.py', 'access-checks.json'),
        ):
            runner.command([sys.executable, 'scripts/' + script], OUT / (script + '.log'))
            rows = json.loads((runner.OUT / evidence).read_text())
            (OUT / evidence).write_text(json.dumps(rows, ensure_ascii=False, indent=2))
            checks.append({'id': script, 'passed': all(row.get('passed') is True for row in rows), 'assertions': len(rows)})
        (OUT / 'recovery.json').write_text((runner.OUT / 'isolation-evidence.json').read_text())
        (OUT / 'migrations.json').write_text(json.dumps(migrations, indent=2))
        (OUT / 'checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2))
        print('FINAL_LOCAL_PASS', len(checks), flush=True)
    finally:
        if (runner.DATA / 'postmaster.pid').exists():
            for name in ('p7_synthetic', 'p7_recovered'):
                if r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{name}';", 'postgres').stdout.strip() == '1':
                    retired.append(runner.retire(name))
            runner.command(['runuser', '-u', 'nobody', '--', str(pg), '-D', str(runner.DATA), 'stop', '-m', 'fast'])
        (OUT / 'cleanup.json').write_text(json.dumps({'retired': retired, 'serverStopped': not (runner.DATA / 'postmaster.pid').exists(), 'originalRowsImported': 0}, indent=2))


if __name__ == '__main__':
    main()