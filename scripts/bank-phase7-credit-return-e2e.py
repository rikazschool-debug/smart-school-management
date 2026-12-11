"""Funded credit and partial-return acceptance on socket-only synthetic PostgreSQL."""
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
        print('EXPECTED', expected, 'ACTUAL', actual)
        raise AssertionError(rule)


def refused(rows, rule, sql, user=f.ACCOUNTANT, contains=None):
    before = f.counts()
    error = f.run(sql, user=user, fail=True)
    record(rows, rule, True, contains is None or contains in error)
    record([], rule + ': atomic refusal', before, f.counts())


def balance(obligation):
    return json.loads(f.run(f"SELECT _sf_balance('{obligation}');"))


def evidence(original, amount, day='2026-12-22'):
    tx = str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status,reversal_of) "
          f"VALUES('{tx}','{f.ACCOUNT}','return','mock','SAR','RETURN-{tx}','RETURN-{tx}',{amount},'{day}','confirmed','{original}');")
    return tx


def credit(group, claim, student, amount, key=None):
    return f"SELECT bank_finance_credit('{group}','{key or str(uuid.uuid4())}','{json.dumps({'student_id': student, 'claim_id': claim, 'amount': amount, 'reason': 'اعتماد رصيد دائن اصطناعي موثق'})}'::jsonb);"


def credit_lifecycle():
    tx, claim, match, children = scenarios.fixture(5000)
    child = children[0]
    obligation = child['allocations'][0]['obligation_id']
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; UPDATE sf_obligations SET amount=4000 WHERE id='{obligation}';")
    child['allocations'][0]['amount'] = 4000
    approved = json.loads(f.run(f.approve(match, str(uuid.uuid4()), scenarios.payload(match, children)), user=f.ACCOUNTANT))
    group = approved['group_id']
    record([44, 47], '5,000 transfer with 4,000 obligations leaves exactly 1,000 unallocated and no automatic credit', [1000, 0],
           [approved['unallocated'], balance(obligation)['credit']])
    key = str(uuid.uuid4())
    sql = credit(group, claim, child['student_id'], 1000, key)
    before = f.counts()
    created = json.loads(f.run(sql, user=f.ACCOUNTANT))
    after = f.counts()
    holding = created['obligation_id']
    record([45], 'Explicit accountant approval creates one funded 1,000 credit collection and receipt', [1000, 1, 1, 0, 1000],
           [created['amount'], after['collections'] - before['collections'], after['receipts'] - before['receipts'], created['unallocated'], balance(holding)['credit']])
    record([46], 'Credit creation replay returns the identical result without new financial rows', [created, after],
           [json.loads(f.run(sql, user=f.ACCOUNTANT)), f.counts()])
    refused([46], 'A second credit allocation for the same student and group cannot duplicate funding', credit(group, claim, child['student_id'], 1), contains='Invalid or excessive')

    target = str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
          f"VALUES('{target}','{child['student_id']}','{f.SCHOOL}','{f.YEAR}',2,'tuition','{{}}',1000,1000);")
    before_use = f.counts()
    first_key = str(uuid.uuid4())
    first_payload = {'source_obligation_id': holding, 'target_obligation_id': target, 'amount': 400, 'reason': 'استخدام أول لجزء من الرصيد'}
    first = json.loads(f.run(f"SELECT bank_credit_use('{group}','{first_key}','{json.dumps(first_payload)}'::jsonb);", user=f.ACCOUNTANT))
    record([45, 87], 'Using 400 of credit leaves 600 and reduces the 1,000 target to 600', [600, 600, 0, 0],
           [first['source_credit'], first['target_remaining'], f.counts()['collections'] - before_use['collections'], f.counts()['receipts'] - before_use['receipts']])
    second_payload = {**first_payload, 'amount': 200, 'reason': 'استخدام ثان لجزء من الرصيد'}
    second = json.loads(f.run(f"SELECT bank_credit_use('{group}','{str(uuid.uuid4())}','{json.dumps(second_payload)}'::jsonb);", user=f.ACCOUNTANT))
    record([45, 88], 'Second partial use leaves 400 credit and 400 target remaining', [400, 400], [second['source_credit'], second['target_remaining']])
    replay = json.loads(f.run(f"SELECT bank_credit_use('{group}','{first_key}','{json.dumps(first_payload)}'::jsonb);", user=f.ACCOUNTANT))
    record([46], 'Credit-use replay does not create another move', first, replay)
    refused([46], 'Using 400.01 against 400 available credit is refused',
            f"SELECT bank_credit_use('{group}',gen_random_uuid(),'{json.dumps({**first_payload, 'amount': 400.01})}'::jsonb);", contains='المبلغ يتجاوز')
    family = json.loads(f.run(f"SELECT sf_get('{child['student_id']}',NULL);", user=f.GUARDIAN))
    record([83, 84, 85, 87, 88], 'Family account reads live credit, remaining balances and immutable receipts', [400, 2, True],
           [float(family['summary']['annual']['credit']), len(family['credit_moves']), len(family['collections']) >= 2])
    refused([45], 'Guardian cannot create credit through the accountant RPC', credit(group, claim, child['student_id'], 1), user=f.GUARDIAN, contains='permission')


def partial_returns():
    tx, claim, match, children = scenarios.fixture(1000)
    child = children[0]
    obligation = child['allocations'][0]['obligation_id']
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; UPDATE sf_obligations SET amount=1000 WHERE id='{obligation}';")
    approved = json.loads(f.run(f.approve(match, str(uuid.uuid4()), scenarios.payload(match, children)), user=f.ACCOUNTANT))
    group = approved['group_id']
    collection = approved['collections'][0]
    receipt = f.run(f"SELECT to_jsonb(r) FROM sf_receipts r WHERE collection_id='{collection}';")
    refused([97], 'Guardian cannot approve a partial return', f"SELECT bank_finance_return('{group}',gen_random_uuid(),'{{}}'::jsonb);", user=f.GUARDIAN, contains='permission')
    operations = []
    for index, amount in enumerate((400, 200, 400), 1):
        ev = evidence(tx, amount)
        key = str(uuid.uuid4())
        payload = {'reason': f'ارتجاع جزئي اصطناعي {index}', 'evidence_ids': [ev], 'lines': [{'obligation_id': obligation, 'amount': amount}]}
        sql = f"SELECT bank_finance_return('{group}','{key}','{json.dumps(payload)}'::jsonb);"
        before = f.counts()
        result = json.loads(f.run(sql, user=f.ACCOUNTANT))
        operations.append((result, sql))
        record([97, 104], f'Partial return {amount} preserves net collection and reopens the same obligation', [amount, sum((400, 200, 400)[:index]), sum((400, 200, 400)[:index])],
               [result['amount'], balance(obligation)['remaining'], result['returned_total']])
        record([96, 97], 'Partial return never rewrites the original receipt or creates another one', [receipt, before['receipts']], [f.run(f"SELECT to_jsonb(r) FROM sf_receipts r WHERE collection_id='{collection}';"), f.counts()['receipts']])
    record([97], 'Three returns of 400, 200 and 400 fully consume the original 1,000', ['reversed', 0, 1000],
           [operations[-1][0]['status'], operations[-1][0]['net_collected'], balance(obligation)['remaining']])
    record([52, 97], 'Reconnecting and replaying a committed return returns its exact stored result', operations[0][0], json.loads(f.run(operations[0][1], user='71000000-0000-0000-0000-000000000003')))
    extra = evidence(tx, 1)
    refused([97], 'One further halalah cannot exceed the original bank allocation',
            f"SELECT bank_finance_return('{group}',gen_random_uuid(),'{json.dumps({'reason': 'ارتجاع متجاوز', 'evidence_ids': [extra], 'lines': [{'obligation_id': obligation, 'amount': 1}]})}'::jsonb);", contains='Group is not returnable')
    f.run("DELETE FROM perm_role_grants WHERE role_id='74000000-0000-0000-0000-000000000001' AND action='financial_reverse';")
    refused([130], 'Replay checks current reversal permission after revocation', operations[0][1], contains='permission')
    f.run("INSERT INTO perm_role_grants(role_id,section,action,scope) VALUES('74000000-0000-0000-0000-000000000001','bank_reconciliation','financial_reverse','school');")


def mixed_credit_return():
    tx, claim, match, children = scenarios.fixture(1000)
    child = children[0]
    normal = child['allocations'][0]['obligation_id']
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; UPDATE sf_obligations SET amount=800 WHERE id='{normal}';")
    child['allocations'][0]['amount'] = 800
    group = json.loads(f.run(f.approve(match, str(uuid.uuid4()), scenarios.payload(match, children)), user=f.ACCOUNTANT))['group_id']
    created = json.loads(f.run(credit(group, claim, child['student_id'], 200), user=f.ACCOUNTANT))
    holding = created['obligation_id']
    target = str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
          f"VALUES('{target}','{child['student_id']}','{f.SCHOOL}','{f.YEAR}',2,'tuition','{{}}',1000,1000);")
    use_payload = {'source_obligation_id': holding, 'target_obligation_id': target, 'amount': 200, 'reason': 'استخدام الرصيد قبل الارتجاع'}
    move = json.loads(f.run(f"SELECT bank_credit_use('{group}',gen_random_uuid(),'{json.dumps(use_payload)}'::jsonb);", user=f.ACCOUNTANT))
    insufficient_evidence = evidence(tx, 50)
    no_unwind = {'reason': 'محاولة دون فك الاستخدام', 'evidence_ids': [insufficient_evidence], 'lines': [{'obligation_id': holding, 'amount': 50}]}
    refused([100, 101], 'Used credit is detected and a return without sufficient unwind fails closed',
            f"SELECT bank_finance_return('{group}',gen_random_uuid(),'{json.dumps(no_unwind)}'::jsonb);", contains='explicit sufficient unwind')
    ev = evidence(tx, 300)
    payload = {'reason': 'ارتجاع مع فك استخدام الرصيد', 'evidence_ids': [ev],
               'lines': [{'obligation_id': normal, 'amount': 100}, {'obligation_id': holding, 'amount': 200}],
               'credit_unwinds': [{'move_id': move['move_id'], 'amount': 200}]}
    result = json.loads(f.run(f"SELECT bank_finance_return('{group}',gen_random_uuid(),'{json.dumps(payload)}'::jsonb);", user=f.ACCOUNTANT))
    record([97, 100, 101], '300 return combines 100 original allocation and 200 funded credit with an explicit 200 unwind', [300, 700, 'partially_cancelled'],
           [result['amount'], result['net_collected'], result['status']])
    record([100, 101, 104], 'Unwind reopens the target while the credit holding and original allocation reconcile without negative funding',
           [100, 0, 1000, 0], [balance(normal)['remaining'], balance(holding)['recorded'], balance(target)['remaining'], balance(holding)['credit']])
    record([101], 'Compensation is append-only and attributable to the original credit move', 1,
           f.scalar(f"SELECT count(*) n FROM sf_credit_compensations WHERE move_id='{move['move_id']}' AND amount=200")['n'])


def unallocated_and_previous():
    tx, _, match, children = scenarios.fixture(1000)
    children[0]['allocations'][0]['amount'] = 40
    group = json.loads(f.run(f.approve(match, str(uuid.uuid4()), scenarios.payload(match, children)), user=f.ACCOUNTANT))['group_id']
    obligation = children[0]['allocations'][0]['obligation_id']
    before_balance = balance(obligation)
    ev = evidence(tx, 60)
    payload = {'reason': 'ارتجاع من مبلغ غير موزع', 'evidence_ids': [ev], 'lines': [{'amount': 60}]}
    result = json.loads(f.run(f"SELECT bank_finance_return('{group}',gen_random_uuid(),'{json.dumps(payload)}'::jsonb);", user=f.ACCOUNTANT))
    record([44, 97], 'Returning 60 from unallocated funds changes no student obligation', [60, before_balance, 940], [result['amount'], balance(obligation), result['net_collected']])

    previous = s.previous()
    tx, matches = s.previous_match([previous], 100)
    linked = json.loads(f.run(f.approve(matches[0], str(uuid.uuid4()), {'revision': f.revision(matches[0]), 'previous_ids': [previous[0]]}), user=f.ACCOUNTANT))
    group = linked['group_id']
    obligation = previous[2]['allocations'][0]['obligation_id']
    ev = evidence(tx, 100)
    payload = {'reason': 'ارتجاع سداد سابق مرتبط', 'evidence_ids': [ev], 'lines': [{'obligation_id': obligation, 'amount': 100}]}
    result = json.loads(f.run(f"SELECT bank_finance_return('{group}',gen_random_uuid(),'{json.dumps(payload)}'::jsonb);", user=f.ACCOUNTANT))
    record([102], 'A previous manually approved collection can be returned once through its linked bank allocation', 'reversed', result['status'])
    refused([102], 'The same previous collection cannot be reversed again through the legacy path',
            f"SELECT sf_reverse('{previous[2]['student_id']}','{previous[0]}','محاولة عكس مكررة');", contains='Bank-linked collection requires bank reversal evidence')


def manual_reverse_permission():
    collection, _, child = s.previous(method='cash')
    f.run(f"SELECT sf_reverse('{child['student_id']}','{collection}','عكس يدوي بصلاحية مستقلة');", user=f.ACCOUNTANT)
    record([130], 'Accountant with reverse but no finance-setup permission performs a manual reversal', 'reversed',
           f.run(f"SELECT status FROM sf_collections WHERE id='{collection}';"))


def main():
    isolation = json.loads((f.OUT / 'isolation-evidence.json').read_text())
    if not isolation['outboundBlocked'] or not isolation['logicRestoreIdentical']:
        raise RuntimeError('Independent recovery/isolation not verified')
    f.run('UPDATE private.bank_test_environment SET ready=true;')
    credit_lifecycle()
    partial_returns()
    mixed_credit_return()
    unallocated_and_previous()
    manual_reverse_permission()


if __name__ == '__main__':
    try:
        main()
    finally:
        f.run('UPDATE private.bank_test_environment SET ready=false;')
        (f.OUT / 'credit-return-checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2))
