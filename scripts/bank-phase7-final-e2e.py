"""Additional actual acceptance cases on synthetic socket-only PostgreSQL."""
import concurrent.futures
import importlib.util
import json
from pathlib import Path
import uuid

spec = importlib.util.spec_from_file_location('completion', Path(__file__).with_name('bank-phase7-completion-e2e.py'))
if spec is None or spec.loader is None:
    raise RuntimeError('Existing acceptance fixture missing')
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)
s, f = c.s, c.f
checks = []


def record(rows, rule, expected, actual):
    passed = expected == actual
    checks.append(dict(rows=rows, rule=rule, expected=expected, actual=actual, passed=passed))
    print('PASS' if passed else 'FAIL', rule)
    if not passed:
        raise AssertionError(f'{rule}: expected {expected}, actual {actual}')


def main():
    isolation = json.loads((f.OUT / 'isolation-evidence.json').read_text())
    if not isolation['outboundBlocked'] or not isolation['logicRestoreIdentical']:
        raise RuntimeError('Isolation not verified')
    f.run('UPDATE private.bank_test_environment SET ready=true;')
    tx, _, match, children = s.fixture()
    result = json.loads(f.run(f"SELECT bank_finance_queue('{f.SCHOOL}','{json.dumps({'q': 'R-' + tx})}');", user=f.ACCOUNTANT))
    record([11], 'Filtered confirmed queue counts exactly its one returned match', [1, [match]], [result['total'], [row['id'] for row in result['rows']]])
    for options in ({'classification': 'conflict'}, {'match_status': 'possible'}, {'status': 'returned'}):
        bad_tx, _, _, _ = s.fixture(**options)
        result = json.loads(f.run(f"SELECT bank_finance_queue('{f.SCHOOL}','{json.dumps({'q': 'R-' + bad_tx})}');", user=f.ACCOUNTANT))
        record([11], 'Queue excludes conflict, possible and returned candidates: ' + str(options), [0, []], [result['total'], result['rows']])

    before = f.counts()
    foreign = str(uuid.uuid4())
    foreign_year = str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO academic_years(id,school_id,name,start_date,end_date,is_current,created_at,updated_at,available,status) SELECT '{foreign_year}','73000000-0000-0000-0000-000000000002',name,start_date,end_date,true,now(),now(),true,'current' FROM academic_years WHERE id='{f.YEAR}'; SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) VALUES('{foreign}','75000000-0000-0000-0000-000000000004','73000000-0000-0000-0000-000000000002','{foreign_year}',1,'tuition','{{}}',700,700);")
    bad_children = [{**children[0], 'allocations': [{'obligation_id': foreign, 'amount': 100}]}]
    error = f.run(f.approve(match, str(uuid.uuid4()), s.payload(match, bad_children)), user=f.ACCOUNTANT, fail=True)
    record([50], 'Foreign-school obligation cannot be allocated to a verified first-school child', True, 'outside student or school' in error)
    record([50], 'Cross-school refusal creates no financial record', before, f.counts())

    f.run("DELETE FROM perm_role_grants WHERE role_id='74000000-0000-0000-0000-000000000001' AND section='bank_reconciliation' AND action='financial_approve';")
    try:
        match_right = f.run(f"SELECT perm_allows('{f.SCHOOL}','bank_reconciliation','match_confirm');", user=f.ACCOUNTANT)
        error = f.run(f.approve(match, str(uuid.uuid4()), s.payload(match, children)), user=f.ACCOUNTANT, fail=True)
        record([129], 'Matching grant remains true while financial approval is independently refused', ['t', True], [match_right, 'permission' in error])
        record([129], 'Denied approval preserves every collection, receipt and link', before, f.counts())
    finally:
        f.run("INSERT INTO perm_role_grants(role_id,section,action,scope) VALUES('74000000-0000-0000-0000-000000000001','bank_reconciliation','financial_approve','school');")

    for row, status in ((41, 'graduated'), (42, 'withdrawn')):
        _, _, m, kids = s.fixture()
        child = kids[0]
        ob = str(uuid.uuid4())
        old_year = '77000000-0000-0000-0000-000000000002'
        f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; UPDATE students SET status='{status}' WHERE id='{child['student_id']}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) VALUES('{ob}','{child['student_id']}','{f.SCHOOL}','{old_year}',1,'tuition','{{}}',700,700);")
        original = f.run(f"SELECT to_jsonb(b) FROM sf_obligations b WHERE id='{ob}';")
        child['allocations'] = [{'obligation_id': ob, 'amount': 100}]
        before_post = f.counts()
        result = json.loads(f.run(f.approve(m, str(uuid.uuid4()), s.payload(m, kids)), user=f.ACCOUNTANT))
        record([row], status + ' student repays exactly 100 of the original 700 historical debt', [100, 600, 1, 1], [result['linked_amount'], json.loads(f.run(f"SELECT _sf_balance('{ob}');"))['remaining'], f.counts()['collections'] - before_post['collections'], f.counts()['receipts'] - before_post['receipts']])
        record([row, 153], status + ' repayment preserves original debt snapshot and closed year', original, f.run(f"SELECT to_jsonb(b) FROM sf_obligations b WHERE id='{ob}';"))

    fixtures = [s.fixture() for _ in range(4)]
    calls = [f.approve(m, str(uuid.uuid4()), s.payload(m, kids)) for _, _, m, kids in fixtures]
    before = f.counts()
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda call: json.loads(f.run(call, user=f.ACCOUNTANT)), calls))
    record([157], 'Four independently keyed concurrent financial approvals create four exact payments and receipts', [400, 4, 4, 4], [sum(result['linked_amount'] for result in results), f.counts()['collections'] - before['collections'], f.counts()['receipts'] - before['receipts'], len({result['group_id'] for result in results})])


if __name__ == '__main__':
    try:
        main()
    finally:
        f.run('UPDATE private.bank_test_environment SET ready=false;')
        (f.OUT / 'final-checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2))