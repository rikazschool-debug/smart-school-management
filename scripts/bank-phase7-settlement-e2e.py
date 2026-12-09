"""Settlement classification and late-statement reapproval on local synthetic data only."""
import importlib.util
import json
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('completion', HERE / 'bank-phase7-completion-e2e.py')
if spec is None or spec.loader is None:
    raise RuntimeError('Existing completion scenarios missing')
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)
f = s.f
scenarios = s.s
checks = []


def record(rows, rule, expected, actual):
    passed = expected == actual
    checks.append({'rows': rows, 'rule': rule, 'expected': expected, 'actual': actual, 'passed': passed})
    print('PASS' if passed else 'FAIL', rows, rule)
    if not passed:
        raise AssertionError(rule)


def preview(day, end=None):
    return json.loads(f.run(f"SELECT bank_settlement_preview('{f.ACCOUNT}','{day}','{end or day}');", user=f.ACCOUNTANT))


def line(result, tx):
    matches = [row for row in result['lines'] if row.get('transaction_id') == tx]
    if len(matches) != 1:
        raise AssertionError(f'Expected one settlement line for {tx}: {result["lines"]}')
    return matches[0]


def coverage(day, opening, closing, source):
    f.run(f"SELECT private.bank_mock_statement_register('{f.ACCOUNT}','{day}','{day}',{opening},{closing},'{source}',true);")


def classifications():
    day = '2026-12-15'
    fee = str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) "
          f"VALUES('{fee}','{f.ACCOUNT}','out','mock','SAR','FEE-{fee}','FEE-{fee}',7,'{day}','confirmed');")
    f.run(f"SELECT bank_txn_classify('{fee}','special','رسوم بنكية: عمولة اصطناعية موثقة');", user=f.OWNER)
    unrelated = str(uuid.uuid4())
    duplicate = str(uuid.uuid4())
    for tx, amount in ((unrelated, 25), (duplicate, 30)):
        f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) "
              f"VALUES('{tx}','{f.ACCOUNT}','in','mock','SAR','X-{tx}','X-{tx}',{amount},'{day}','confirmed');")
    f.run(f"SELECT bank_txn_classify('{unrelated}','not_student','إيداع اصطناعي غير متعلق بالطلاب');", user=f.OWNER)
    f.run(f"SELECT bank_txn_classify('{duplicate}','duplicate','مرجعان مختلفان لنفس الإيداع المحتمل');", user=f.OWNER)
    result = preview(day)
    record([117], 'Explicitly reviewed outgoing fee is classified as a bank fee', 'bank_fee', line(result, fee)['kind'])
    record([118], 'Reviewed non-student transfer is separately classified', 'not_student', line(result, unrelated)['kind'])
    record([115], 'Duplicate-suspect transaction stays visible and unresolved', ['possible_duplicate', True],
           [line(result, duplicate)['kind'], line(result, duplicate)['special_note'].startswith('duplicate suspected:')])
    record([107, 115, 117, 118], 'Only the unresolved duplicate blocks approval among classified lines', 1, result['unresolved'])
    record([117, 118], 'Settlement totals expose fee and non-student classifications', [7, 25, 1],
           [result['bank_fees'], result['not_student_total'], result['possible_duplicates']])


def manual_and_difference():
    manual_day = '2026-12-13'
    collection, _, _ = s.previous()
    f.run(f"UPDATE sf_collections SET paid_at='{manual_day}' WHERE id='{collection}';")
    manual = preview(manual_day)
    manual_lines = [row for row in manual['lines'] if row.get('collection_id') == collection]
    record([113], 'Approved manual bank collection without a movement is detected', [1, 'manual_unlinked', 100],
           [len(manual_lines), manual_lines[0]['kind'], manual_lines[0]['amount']])

    day = '2026-12-14'
    tx, _, match, children = scenarios.fixture(value_date=day)
    children[0]['allocations'][0]['amount'] = 40
    f.run(f.approve(match, str(uuid.uuid4()), scenarios.payload(match, children)), user=f.ACCOUNTANT)
    result = preview(day)
    record([114], 'Forty posted against a 100-SAR movement is an amount difference', ['difference', 100, 40, 60],
           [line(result, tx)['kind'], line(result, tx)['amount'], line(result, tx)['collected'], result['difference']])
    record([44], 'Unallocated 60 SAR remains explicit rather than becoming student collection', [60, 40],
           [result['unallocated'], result['student_collected']])


def reversal_pending():
    day = '2026-12-16'
    tx, _, match, children = scenarios.fixture(value_date=day)
    f.run(f.approve(match, str(uuid.uuid4()), scenarios.payload(match, children)), user=f.ACCOUNTANT)
    returned = str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status,reversal_of) "
          f"VALUES('{returned}','{f.ACCOUNT}','return','mock','SAR','RET-{returned}','RET-{returned}',40,'{day}','confirmed','{tx}');")
    result = preview(day)
    record([116], 'A 40-SAR return remains an unprocessed reversal until financial treatment', ['reversal_pending', 1, 1],
           [line(result, returned)['kind'], result['reversals_pending'], result['unresolved']])


def late_reapproval():
    day = '2026-12-20'
    tx, _, match, children = scenarios.fixture(value_date=day)
    f.run(f.approve(match, str(uuid.uuid4()), scenarios.payload(match, children)), user=f.ACCOUNTANT)
    coverage(day, 0, 10000, 'LATE-TEST-V1')
    rid = f.run(f"SELECT bank_settlement_save('{f.ACCOUNT}','{day}','{day}');", user=f.ACCOUNTANT)
    f.run(f"SELECT bank_settlement_decide('{rid}','approve','اعتماد كشف اصطناعي مكتمل');", user=f.ACCOUNTANT)
    original = f.run(f"SELECT snapshot FROM bank_reconciliation_versions WHERE reconciliation_id='{rid}' AND action='approve' ORDER BY version LIMIT 1;")
    before = f.counts()
    late = str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) "
          f"VALUES('{late}','{f.ACCOUNT}','in','mock','SAR','LATE-{late}','LATE-{late}',25,'{day}','confirmed');")
    invalidated = preview(day)
    record([124], 'Late movement invalidates the prior manifest without changing approved history', [False, 'late_or_missing_movements'],
           [invalidated['coverage_verified'], invalidated['coverage_status']])
    f.run(f"SELECT bank_settlement_decide('{rid}','reopen','معالجة حركة متأخرة وإصدار تسوية جديدة');", user=f.ACCOUNTANT)
    f.run(f"SELECT bank_txn_classify('{late}','not_student','الحركة المتأخرة إيداع اصطناعي غير طلابي');", user=f.OWNER)
    coverage(day, 0, 12500, 'LATE-TEST-V2')
    resolved = preview(day)
    record([107, 118, 124], 'New exact-period MOCK version and explicit classification resolve the late difference', [True, 0, True],
           [resolved['coverage_verified'], resolved['unresolved'], resolved['can_approve']])
    f.run(f"SELECT bank_settlement_save('{f.ACCOUNT}','{day}','{day}');", user=f.ACCOUNTANT)
    f.run(f"SELECT bank_settlement_decide('{rid}','approve','إعادة اعتماد بعد معالجة الحركة المتأخرة');", user=f.ACCOUNTANT)
    final = preview(day)
    record([124], 'Late-movement cycle reaches a newly approved version', ['approved', 5, True],
           [final['settlement']['status'], final['settlement']['version'], final['coverage_verified']])
    record([122, 124], 'Original approved snapshot remains byte-identical after reapproval', original,
           f.run(f"SELECT snapshot FROM bank_reconciliation_versions WHERE reconciliation_id='{rid}' AND action='approve' ORDER BY version LIMIT 1;"))
    record([104, 119, 124], 'Reapproval creates no additional collection, receipt or link', before, f.counts())
    record([124], 'Two independent approved versions are preserved', 2,
           f.scalar(f"SELECT count(*) n FROM bank_reconciliation_versions WHERE reconciliation_id='{rid}' AND action='approve'")['n'])
    monthly = preview('2026-12-01', '2026-12-31')
    record([107], 'Monthly and custom-period preview use the same actual settlement engine', ['2026-12-01', '2026-12-31', True],
           [monthly['from'], monthly['to'], len(monthly['lines']) > 0])


def main():
    isolation = json.loads((f.OUT / 'isolation-evidence.json').read_text())
    if not isolation['outboundBlocked'] or not isolation['logicRestoreIdentical']:
        raise RuntimeError('Independent recovery/isolation not verified')
    f.run('UPDATE private.bank_test_environment SET ready=true;')
    manual_and_difference()
    classifications()
    reversal_pending()
    late_reapproval()


if __name__ == '__main__':
    try:
        main()
    finally:
        f.run('UPDATE private.bank_test_environment SET ready=false;')
        (f.OUT / 'settlement-checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2))
