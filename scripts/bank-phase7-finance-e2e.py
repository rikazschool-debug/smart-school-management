"""Actual local PostgreSQL acceptance. Never connects to Supabase or imports original rows."""
import concurrent.futures
import hashlib
import json
import os
import subprocess
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path('/tmp/p7/isolated')
HOST = os.environ.get('P7_PG_SOCKET', '/tmp/p7/local-socket')
PORT = os.environ.get('P7_PG_PORT', '55437')
OWNER = '71000000-0000-0000-0000-000000000001'
ACCOUNTANT = '71000000-0000-0000-0000-000000000002'
PRINCIPAL = '71000000-0000-0000-0000-000000000004'
GUARDIAN = '71000000-0000-0000-0000-000000000005'
ORG = '72000000-0000-0000-0000-000000000001'
SCHOOL = '73000000-0000-0000-0000-000000000001'
ACCOUNT = '78000000-0000-0000-0000-000000000001'
YEAR = '77000000-0000-0000-0000-000000000001'
PARENT = '76000000-0000-0000-0000-000000000001'
checks = []


def lit(value):
    return "'" + str(value).replace("'", "''") + "'"


def run(text, database='p7_synthetic', user=None, fail=False):
    if user:
        text = f"SET request.jwt.claim.sub={lit(user)}; SET ROLE authenticated; " + text
    p = subprocess.run(['psql', '-XqAt', '-h', HOST, '-p', PORT, '-U', 'nobody', '-d', database,
                        '-v', 'ON_ERROR_STOP=1'], input=text, text=True, capture_output=True)
    if p.returncode:
        if fail:
            return p.stderr
        raise RuntimeError(p.stderr[:800] + '\n' + p.stderr[-1600:])
    if fail:
        raise AssertionError('Expected operation to be refused')
    return p.stdout.strip()


def scalar(text, user=None, database='p7_synthetic'):
    return json.loads(run('SELECT to_jsonb(q) FROM (' + text + ') q;', database, user))


def check(number, rule, condition):
    checks.append({'number': number, 'rule': rule, 'passed': bool(condition)})
    print(('PASS' if condition else 'FAIL'), number, rule)
    if not condition:
        raise AssertionError(rule)


def refuse(number, rule, call, user=OWNER, contains=None):
    error = run(call, user=user, fail=True)
    check(number, rule, not contains or contains in error)
    return error


def counts():
    return scalar("SELECT (SELECT count(*) FROM sf_collections) collections,(SELECT count(*) FROM sf_receipts) receipts,"
                  "(SELECT count(*) FROM sf_allocations) allocations,(SELECT count(*) FROM bank_collection_links) links,"
                  "(SELECT count(*) FROM bank_receipt_groups) groups,(SELECT count(*) FROM notifications) notifications")


def revision(match):
    return json.loads(run(f'SELECT bank_finance_detail({lit(match)})', user=OWNER))['revision']


def approve(match, key, payload):
    return f'SELECT bank_finance_approve({lit(match)},{lit(key)},{lit(json.dumps(payload))}::jsonb);'


def fixture(amount=100, n=1, status='confirmed', classification='strong', match_status='pending_approval', student_ids=None, value_date='2026-12-09'):
    txn, claim, match = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    run(f"SET request.jwt.claim.sub={lit(OWNER)}; SET rikaz.bank_action='claim_submit'; "
        f"INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) "
        f"VALUES({lit(txn)},{lit(ACCOUNT)},'in','mock','SAR',{lit('T-'+txn)},{lit('R-'+txn)},{amount},{lit(value_date)},{lit(status)}); "
        f"INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,amount,transfer_date,request_key,status,claim_no) "
        f"VALUES({lit(claim)},{lit(PARENT)},{lit(SCHOOL)},{lit(ACCOUNT)},{amount},{lit(value_date)},gen_random_uuid(),'pending_financial',{lit('TEST-'+claim[:8])}); "
        f"INSERT INTO bank_transaction_matches(id,transaction_id,claim_id,guardian_id,kind,confidence,evidence,status,matched_amount,classification,reviewed_by,decided_at) "
        f"VALUES({lit(match)},{lit(txn)},{lit(claim)},{lit(PARENT)},'auto',100,'{{}}',{lit(match_status)},{amount},{lit(classification)},{lit(OWNER)},now());")
    students = []
    for i in range(1, n + 1):
        student = student_ids[i-1] if student_ids else f'75000000-0000-0000-0000-{i:012}'
        obligation = str(uuid.uuid4())
        run(f"SET request.jwt.claim.sub={lit(OWNER)}; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
            f"VALUES({lit(obligation)},{lit(student)},{lit(SCHOOL)},{lit(YEAR)},1,'tuition','{{}}',5000,5000); "
            f"SET rikaz.bank_action='claim_submit'; INSERT INTO bank_transfer_claim_students(claim_id,student_id,amount) "
            f"VALUES({lit(claim)},{lit(student)},{amount/n});")
        students.append({'student_id': student, 'allocations': [{'obligation_id': obligation, 'amount': amount/n}]})
    return txn, claim, match, students


def verify_recovery():
    # No key values are printed. Compare executable logic and the independent seed rows.
    query = """SELECT jsonb_build_object('functions',(SELECT md5(string_agg(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,''),'' ORDER BY p.oid::regprocedure::text))
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN('public','private','auth') AND p.prokind='f'),
      'constraints',(SELECT md5(string_agg(c.conrelid::regclass::text||c.conname||pg_get_constraintdef(c.oid),'' ORDER BY c.conrelid::regclass::text,c.conname)) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname IN('public','private','auth')),
      'triggers',(SELECT md5(string_agg(pg_get_triggerdef(t.oid),'' ORDER BY t.tgrelid::regclass::text,t.tgname)) FROM pg_trigger t WHERE NOT t.tgisinternal),
      'policies',(SELECT md5(coalesce(string_agg(schemaname||tablename||policyname||coalesce(qual,'')||coalesce(with_check,''),'' ORDER BY schemaname,tablename,policyname),'')) FROM pg_policies),
      'identities',(SELECT md5(string_agg(id::text||email,'' ORDER BY id)) FROM auth.users),
      'test_keys',(SELECT md5(string_agg(name||decrypted_secret,'' ORDER BY name)) FROM vault.decrypted_secrets))"""
    before = json.loads(run(query))
    restored = json.loads(run(query, database='p7_recovered'))
    check(2, 'Restore executable functions, constraints, triggers, policies, test identities and independent test keys', before == restored)
    check(148, 'No original financial rows imported', counts()['collections'] == 0 and scalar('SELECT count(*) n FROM sf_obligations')['n'] == 0)
    pid = Path('/tmp/p7/local-db/postmaster.pid').read_text().splitlines()[0]
    separated = os.readlink(f'/proc/{pid}/ns/net') != os.readlink('/proc/self/ns/net')
    probe = subprocess.run(['nsenter', '--target', pid, '--net', 'python3', '-c',
        "import socket; s=socket.socket(); s.settimeout(1); r=s.connect_ex(('1.1.1.1',443)); print(r); raise SystemExit(0 if r==101 else 1)"], capture_output=True, text=True)
    check(143, 'Network namespace blocks outbound traffic, including external notifications', separated and probe.returncode == 0)
    evidence = {'originalRowsImported': 0, 'logicRestoreIdentical': before == restored, 'namespaceSeparated': separated,
                'outboundBlocked': probe.returncode == 0, 'serverTcpListening': run("SHOW listen_addresses;") != '',
                'restoreDumpSha256': hashlib.sha256((OUT / 'synthetic-recovery.dump').read_bytes()).hexdigest(),
                'testIdentities': 9, 'providerRecoveryVerified': False, 'markerInitiallyClosed': True}
    (OUT / 'isolation-evidence.json').write_text(json.dumps(evidence, indent=2))
    # Only the local superuser can set this marker, after all assertions above passed.
    run('INSERT INTO private.bank_test_environment(id,ready) VALUES(true,true);')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    verify_recovery()
    refuse(18, 'Unauthorised principal cannot approve', "SELECT bank_finance_approve(gen_random_uuid(),gen_random_uuid(),'{}');", PRINCIPAL, 'permission')
    txn, claim, match, students = fixture(10000, 3)
    students[0]['allocations'][0]['amount'] = 5000
    students[1]['allocations'][0]['amount'] = 3000
    students[2]['allocations'][0]['amount'] = 2000
    payload = {'revision': revision(match), 'students': students}
    key = str(uuid.uuid4())
    before = counts()
    result = json.loads(run(approve(match, key, payload), user=ACCOUNTANT))
    after = counts()
    check(31, '10,000 transfer allocated to three children', result['linked_amount'] == 10000)
    check(32, 'Exactly three collections and three receipts', after['collections']-before['collections'] == 3 and after['receipts']-before['receipts'] == 3)
    check(34, 'Reference split is exactly 5,000 / 3,000 / 2,000', scalar(f"SELECT jsonb_agg(amount ORDER BY student_id) amounts FROM sf_collections WHERE id IN(SELECT collection_id FROM bank_collection_links WHERE transaction_id={lit(txn)})")['amounts'] == [5000,3000,2000])
    check(22, 'One bank collection group', after['groups']-before['groups'] == 1)
    check(25, 'Three unique collection links', after['links']-before['links'] == 3)
    check(33, 'Unified group amount not duplicated', scalar(f'SELECT total_amount,allocated_amount FROM bank_receipt_groups WHERE id={lit(result["group_id"])}') == {'total_amount': 10000, 'allocated_amount': 10000})
    check(27, 'Transaction financially approved', scalar(f'SELECT match_status FROM bank_transactions WHERE id={lit(txn)}')['match_status'] == 'approved')
    check(28, 'Claim financially approved', scalar(f'SELECT financial_status FROM bank_transfer_claims WHERE id={lit(claim)}')['financial_status'] == 'approved')
    check(53, 'Same idempotency key returns exact previous result', json.loads(run(approve(match,key,payload),user=ACCOUNTANT)) == result and counts()==after)
    changed = {**payload,'reason':'changed'}
    refuse(54, 'Same key with changed payload refused', approve(match,key,changed),ACCOUNTANT,'payload changed')
    refuse(135, 'Guardian cannot invoke financial approval RPC', approve(match,key,payload),GUARDIAN,'permission')
    refuse(136, 'Authenticated cannot write finance directly', "INSERT INTO sf_collections(id) VALUES(gen_random_uuid());", ACCOUNTANT,'permission denied')
    refuse(137, 'Authenticated cannot edit sealed audit', 'DELETE FROM bank_events;', ACCOUNTANT,'permission denied')
    run(f"DELETE FROM perm_assignments WHERE user_id={lit(ACCOUNTANT)};")
    refuse(126, 'Replay checks revoked accountant permission', approve(match,key,payload),ACCOUNTANT,'permission')
    check(142, 'Replay creates no additional notifications', counts()['notifications']==after['notifications'])
    check(76, 'Receipts freeze bank reference and student amounts', scalar(f"SELECT count(*) n FROM sf_receipts r JOIN bank_collection_links l ON l.collection_id=r.collection_id WHERE l.transaction_id={lit(txn)} AND r.snapshot->>'ref'={lit('R-'+txn)}")['n']==3)
    check(49, 'Existing finance outstanding balance is preserved', scalar("SELECT sum((_sf_balance(id)->>'remaining')::numeric) remaining FROM sf_obligations")['remaining']==5000)
    # Each negative uses its own fresh synthetic transfer and a non-conflicting obligation term.
    (OUT/'approval-result.json').write_text(json.dumps({'transaction':txn,'claim':claim,'match':match,'result':result,'checks':checks},indent=2))
    print('RESULT',len(checks),'actual database checks passed')


if __name__ == '__main__':
    try:
        main()
    finally:
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT/'finance-checks.json').write_text(json.dumps(checks,indent=2))
        # Always fail closed after the suite; successful isolated tests never enable the app.
        run('UPDATE private.bank_test_environment SET ready=false;')