"""Additional acceptance against actual isolated PostgreSQL and session-bound RPCs.

Never connects to a remote service. Each assertion names its acceptance row; the
number of assertions is not reported as the number of accepted requirements.
"""
import importlib.util
import json
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('scenarios', HERE / 'bank-phase7-scenarios.py')
if spec is None or spec.loader is None:
    raise RuntimeError('Existing isolated scenarios missing')
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)
f = s.f
checks = []


def record(rows, rule, expected, actual):
    checks.append({'rows': rows, 'rule': rule, 'expected': expected, 'actual': actual, 'passed': expected == actual})
    print('PASS' if expected == actual else 'FAIL', rows, rule)
    if expected != actual:
        raise AssertionError(rule)


def refused(rows, rule, sql, user=f.ACCOUNTANT, contains=None):
    before = f.counts()
    error = f.run(sql, user=user, fail=True)
    record(rows, rule, True, contains is None or contains in error)
    record([], rule + ': atomic refusal', before, f.counts())


def previous(amount=100, method='bank', approved=True, reversed=False):
    _, _, _, children = s.fixture(amount)
    child = children[0]
    ref = 'PREVIOUS-' + str(uuid.uuid4())
    data = {'method': method, 'paid_at': '2026-12-09', 'ref': ref, 'allocations': child['allocations']}
    fn = 'sf_transfer_submit' if method == 'bank' else 'sf_collect'
    collection = f.run(f"SELECT {fn}('{child['student_id']}',gen_random_uuid(),'{json.dumps(data)}');", user=f.OWNER)
    if method == 'bank' and approved:
        pending = f.run(f"SELECT id FROM sf_pending_transfers WHERE collection_id='{collection}';")
        f.run(f"SELECT sf_transfer_decide('{pending}',true,'اعتماد سابق موثق');", user=f.OWNER)
    if reversed:
        f.run(f"SELECT sf_reverse('{child['student_id']}','{collection}','إلغاء سابق موثق');", user=f.OWNER)
    return collection, ref, child


def previous_match(collections, amount, evidence=True):
    tx = str(uuid.uuid4())
    f.run(f"INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) "
          f"VALUES('{tx}','{f.ACCOUNT}','in','mock','SAR','P-{tx}','P-{tx}',{amount},'2026-12-09','confirmed');")
    matches = []
    for collection, ref, child in collections:
        match = str(uuid.uuid4())
        amount_c = f.run(f"SELECT amount FROM sf_collections WHERE id='{collection}';")
        ev = json.dumps({'manual_reason': 'مراجعة مرجع السداد السابق المستقل', 'reference': ref}) if evidence else '{}'
        f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; SET rikaz.bank_action='match_manual'; "
              f"INSERT INTO bank_transaction_matches(id,transaction_id,collection_id,kind,confidence,evidence,status,matched_amount,classification,reviewed_by,decided_at) "
              f"VALUES('{match}','{tx}','{collection}','previous',100,'{ev}','confirmed',{amount_c},'strong','{f.OWNER}',now());")
        matches.append(match)
    return tx, matches


def prior_payments():
    p = previous()
    tx, matches = previous_match([p], 100)
    before = f.counts()
    balance = f.run(f"SELECT _sf_balance('{p[2]['allocations'][0]['obligation_id']}');")
    key = str(uuid.uuid4())
    data = {'revision': f.revision(matches[0]), 'previous_ids': [p[0]]}
    result = json.loads(f.run(f.approve(matches[0], key, data), user=f.ACCOUNTANT))
    after = f.counts()
    record([65, 66], 'Approved previous payment creates no collection or receipt', [0, 0, 0],
           [result['new_amount'], after['collections'] - before['collections'], after['receipts'] - before['receipts']])
    record([67], 'Previous payment linking leaves live obligation balance unchanged', balance,
           f.run(f"SELECT _sf_balance('{p[2]['allocations'][0]['obligation_id']}');"))
    record([8, 65], 'Final link uses bank_collection_links without replacing matching decision', 1,
           f.scalar(f"SELECT count(*) n FROM bank_collection_links WHERE collection_id='{p[0]}' AND transaction_id='{tx}'")['n'])
    record([66], 'Prior-link replay creates no receipt', result, json.loads(f.run(f.approve(matches[0], key, data), user=f.ACCOUNTANT)))
    before_conflict = f.counts()
    try:
        previous_match([p], 100)
    except RuntimeError as error:
        record([73], 'Existing matching trigger prevents a conflicting second link', True, 'already linked to another transaction' in str(error))
        record([], 'Conflicting link leaves finance untouched', before_conflict, f.counts())
    else:
        raise AssertionError('Conflicting collection link unexpectedly accepted')
    pending = previous(approved=False)
    _, m = previous_match([pending], 100)
    refused([68], 'Pending prior transfer cannot bypass its current review path',
            f.approve(m[0], str(uuid.uuid4()), {'revision': f.revision(m[0]), 'previous_ids': [pending[0]]}), contains='existing path')
    before = f.counts()
    tid = f.run(f"SELECT id FROM sf_pending_transfers WHERE collection_id='{pending[0]}';")
    f.run(f"SELECT sf_transfer_decide('{tid}',true,'اعتماد من المسار الحالي');", user=f.OWNER)
    record([69, 74], 'Current transfer approval reuses existing collection and receipt', before, f.counts())
    result = json.loads(f.run(f.approve(m[0], str(uuid.uuid4()), {'revision': f.revision(m[0]), 'previous_ids': [pending[0]]}), user=f.ACCOUNTANT))
    record([68, 69], 'Reviewed prior transfer can now link with zero new collection', 0, result['new_amount'])
    pair = [previous(60), previous(40)]
    _, m = previous_match(pair, 100)
    before = f.counts()
    result = json.loads(f.run(f.approve(m[0], str(uuid.uuid4()), {'revision': f.revision(m[0]), 'previous_ids': [p[0] for p in pair]}), user=f.ACCOUNTANT))
    record([70], 'Two independently reviewed prior payments link to one transfer', [100, 2, 0],
           [result['linked_amount'], len(result['collections']), f.counts()['receipts'] - before['receipts']])
    for row, p, evidence, amount in [(72, previous(reversed=True), True, 100), (75, previous(method='cash'), True, 100),
                                    (71, previous(), False, 100), (64, previous(), True, 99)]:
        try:
            _, m = previous_match([p], amount, evidence)
        except RuntimeError as error:
            if row != 64:
                raise
            record([row], 'Existing matching cap rejects previous-payment amount mismatch', True, 'amount already fully matched' in str(error))
        else:
            refused([row], 'Unsafe prior payment never creates financial records',
                    f.approve(m[0], str(uuid.uuid4()), {'revision': f.revision(m[0]), 'previous_ids': [p[0]]}))


def reversal():
    partial_tx, _, partial_match, partial_children = s.fixture()
    partial_result = json.loads(f.run(f.approve(partial_match, str(uuid.uuid4()), s.payload(partial_match, partial_children)), user=f.ACCOUNTANT))
    f.run(f"INSERT INTO bank_transactions(account_id,direction,source,currency,bank_txn_id,amount,value_date,status,reversal_of) "
          f"VALUES('{f.ACCOUNT}','return','mock','SAR','PARTIAL-{uuid.uuid4()}',40,'2026-12-10','confirmed','{partial_tx}');")
    refused([98], 'A 40-SAR partial return cannot silently reverse a 100-SAR collection',
            f"SELECT bank_finance_reverse('{partial_result['group_id']}',gen_random_uuid(),'عكس جزئي يحتاج مراجعة');", user=f.OWNER, contains='Partial return')
    over_tx, _, over_match, over_children = s.fixture()
    over_result = json.loads(f.run(f.approve(over_match, str(uuid.uuid4()), s.payload(over_match, over_children)), user=f.ACCOUNTANT))
    f.run(f"INSERT INTO bank_transactions(account_id,direction,source,currency,bank_txn_id,amount,value_date,status,reversal_of) "
          f"VALUES('{f.ACCOUNT}','return','mock','SAR','EXCESS-{uuid.uuid4()}',101,'2026-12-10','confirmed','{over_tx}');")
    refused([98], '101-SAR reversal evidence cannot reverse an original 100-SAR movement',
            f"SELECT bank_finance_reverse('{over_result['group_id']}',gen_random_uuid(),'عكس متجاوز يحتاج مراجعة');", user=f.OWNER, contains='exceeds original')
    tx, claim, match, children = s.fixture()
    result = json.loads(f.run(f.approve(match, str(uuid.uuid4()), s.payload(match, children)), user=f.ACCOUNTANT))
    group = result['group_id']
    receipt = f.run(f"SELECT to_jsonb(r) FROM sf_receipts r WHERE collection_id='{result['collections'][0]}';")
    refused([93], 'No automatic financial reversal without bank evidence',
            f"SELECT bank_finance_reverse('{group}',gen_random_uuid(),'سبب اختبار موثق');", user=f.OWNER, contains='evidence required')
    rev = str(uuid.uuid4())
    f.run(f"INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,amount,value_date,status,reversal_of) "
          f"VALUES('{rev}','{f.ACCOUNT}','reversal','mock','SAR','REV-{rev}',100,'2026-12-10','confirmed','{tx}');")
    record([93], 'Receiving reversal evidence leaves the internal collection unchanged', 'pending_accounting',
           f.run(f"SELECT status FROM sf_collections WHERE id='{result['collections'][0]}';"))
    refused([130], 'Financial reverse needs independent permission',
            f"SELECT bank_finance_reverse('{group}',gen_random_uuid(),'سبب اختبار موثق');", user=f.GUARDIAN, contains='permission')
    key = str(uuid.uuid4())
    sql = f"SELECT bank_finance_reverse('{group}','{key}','عكس موثق اصطناعي');"
    reversed_result = json.loads(f.run(sql, user=f.OWNER))
    record([92, 94], 'Explicit authorised full reversal succeeds', 'reversed', reversed_result['status'])
    record([95], 'Current ledger restores exactly 100 SAR remaining', 5000,
           f.scalar(f"SELECT (_sf_balance('{children[0]['allocations'][0]['obligation_id']}')->>'remaining')::numeric remaining")['remaining'])
    record([96], 'Original receipt content and issue date preserved', receipt,
           f.run(f"SELECT to_jsonb(r) FROM sf_receipts r WHERE collection_id='{result['collections'][0]}';"))
    record([99], 'Reverse replay returns exact result', reversed_result, json.loads(f.run(sql, user=f.OWNER)))
    record([103], 'Claim reflects financial reversal', 'reversed', f.run(f"SELECT financial_status FROM bank_transfer_claims WHERE id='{claim}';"))


def allocations():
    _, _, match, children = s.fixture(1000)
    child = children[0]
    first = child['allocations'][0]['obligation_id']
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; UPDATE sf_obligations SET amount=4500 WHERE id='{first}';")
    child['allocations'][0]['amount'] = 200
    for term, kind, amount in [(2, 'tuition', 300), (1, 'transport', 100), (2, 'transport', 400)]:
        ob = str(uuid.uuid4())
        f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
              f"VALUES('{ob}','{child['student_id']}','{f.SCHOOL}','{f.YEAR}',{term},'{kind}','{{}}',5000,5000);")
        child['allocations'].append({'obligation_id': ob, 'amount': amount})
    result = json.loads(f.run(f.approve(match, str(uuid.uuid4()), s.payload(match, children)), user=f.ACCOUNTANT))
    collection = result['collections'][0]
    record([35, 36], 'One collection allocates 200/300 tuition and 100/400 transport to both terms',
           [{'term': 1, 'kind': 'transport', 'amount': 100}, {'term': 1, 'kind': 'tuition', 'amount': 200},
            {'term': 2, 'kind': 'transport', 'amount': 400}, {'term': 2, 'kind': 'tuition', 'amount': 300}],
           json.loads(f.run(f"SELECT jsonb_agg(jsonb_build_object('term',b.term,'kind',b.kind,'amount',a.amount) ORDER BY b.term,b.kind) "
                           f"FROM sf_allocations a JOIN sf_obligations b ON b.id=a.obligation_id WHERE a.collection_id='{collection}';")))
    record([37], 'Saved discounted 4,500 tuition remains unchanged; 200 collection leaves 4,300', {'amount': 4500, 'remaining': 4300},
           f.scalar(f"SELECT amount,(_sf_balance(id)->>'remaining')::numeric remaining FROM sf_obligations WHERE id='{first}'"))
    _, _, match, children = s.fixture(100)
    child = children[0]
    prior = str(uuid.uuid4())
    old_year = '77000000-0000-0000-0000-000000000002'
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
          f"VALUES('{prior}','{child['student_id']}','{f.SCHOOL}','{old_year}',1,'tuition','{{}}',700,700);")
    before = f.run(f"SELECT to_jsonb(b) FROM sf_obligations b WHERE id='{prior}';")
    count = f.scalar(f"SELECT count(*) n FROM sf_obligations WHERE student_id='{child['student_id']}'")['n']
    child['allocations'] = [{'obligation_id': prior, 'amount': 100}]
    result = json.loads(f.run(f.approve(match, str(uuid.uuid4()), s.payload(match, children)), user=f.ACCOUNTANT))
    record([38], 'Closed-year collection retains original obligation and year', {'obligation_id': prior, 'year_id': old_year, 'kind': 'previous', 'amount': 100},
           f.scalar(f"SELECT obligation_id,year_id,kind,amount FROM bank_receipt_allocations WHERE collection_id='{result['collections'][0]}'"))
    record([39], 'Repayment of an original historical obligation creates no duplicated debt', count,
           f.scalar(f"SELECT count(*) n FROM sf_obligations WHERE student_id='{child['student_id']}'")['n'])
    record([153], 'Closed-year original fee snapshot remains byte-identical after repayment', before,
           f.run(f"SELECT to_jsonb(b) FROM sf_obligations b WHERE id='{prior}';"))


def settlement():
    day = '2026-12-11'
    tx, _, match, children = s.fixture(value_date=day)
    f.run(f.approve(match, str(uuid.uuid4()), s.payload(match, children)), user=f.ACCOUNTANT)
    preview = f"SELECT bank_settlement_preview('{f.ACCOUNT}','{day}','{day}');"
    missing = json.loads(f.run(preview, user=f.ACCOUNTANT))
    record([110, 111], 'No source never invents opening or closing balance', [False, None, None],
           [missing['coverage_verified'], missing['opening_balance'], missing['closing_balance']])
    f.run(f"SELECT private.bank_mock_statement_register('{f.ACCOUNT}','{day}','{day}',50000,60000,'INCOMPLETE',false);")
    refused([131], 'Application cannot self-certify statement balances',
            f"SELECT private.bank_mock_statement_register('{f.ACCOUNT}','{day}','{day}',50000,60000,'FORGED',true);", contains='permission denied')
    rid = f.run(f"SELECT bank_settlement_save('{f.ACCOUNT}','{day}','{day}');", user=f.ACCOUNTANT)
    refused([111], 'Incomplete statement cannot approve', f"SELECT bank_settlement_decide('{rid}','approve','مراجعة مكتملة');", contains='coverage unverified')
    f.run(f"SELECT private.bank_mock_statement_register('{f.ACCOUNT}','{day}','{day}',50000,60000,'COMPLETE-MOCK',true);")
    complete = json.loads(f.run(preview, user=f.ACCOUNTANT))
    record([108, 109], 'Trusted MOCK contract provides exact opening/closing and account', [True, 500, 600, f.ACCOUNT],
           [complete['coverage_verified'], complete['opening_balance'], complete['closing_balance'], complete['account_id']])
    record([119], 'Settlement observes posted collections without recollecting', [100, 0], [complete['student_collected'], complete['unresolved']])
    f.run(f"SELECT bank_settlement_save('{f.ACCOUNT}','{day}','{day}');", user=f.ACCOUNTANT)
    before = f.counts()
    refused([131], 'Guardian cannot approve a valid complete settlement',
            f"SELECT bank_settlement_decide('{rid}','approve','مراجعة كشف مكتمل');", user=f.GUARDIAN, contains='permission')
    f.run(f"SELECT bank_settlement_decide('{rid}','approve','مراجعة كشف اصطناعي مكتمل');", user=f.ACCOUNTANT)
    record([106, 121], 'Complete reconciled daily statement actually approves', 'approved', f.run(f"SELECT status FROM bank_reconciliations WHERE id='{rid}';"))
    record([119], 'Settlement approval never creates additional collection', before, f.counts())
    original = f.run(f"SELECT snapshot FROM bank_reconciliation_versions WHERE reconciliation_id='{rid}' AND action='approve';")
    f.run("SET request.jwt.claim.sub='" + f.OWNER + "'; INSERT INTO bank_transactions(account_id,direction,source,currency,bank_txn_id,amount,value_date,status) "
          f"VALUES('{f.ACCOUNT}','in','mock','SAR','LATE-{uuid.uuid4()}',25,'{day}','confirmed');")
    late = json.loads(f.run(preview, user=f.ACCOUNTANT))
    record([112, 124], 'Late unmatched movement invalidates coverage', [False, 'late_or_missing_movements', 1],
           [late['coverage_verified'], late['coverage_status'], late['unresolved']])
    refused([123], 'Guardian cannot reopen an approved settlement', f"SELECT bank_settlement_decide('{rid}','reopen','حركة متأخرة');", user=f.GUARDIAN, contains='permission')
    refused([123], 'Revoking only settlement_reopen preserves read/approve but refuses reopen',
            f"BEGIN; DELETE FROM perm_role_grants WHERE role_id='74000000-0000-0000-0000-000000000001' AND action='settlement_reopen'; "
            f"SET request.jwt.claim.sub='{f.ACCOUNTANT}'; SET ROLE authenticated; SELECT bank_settlement_decide('{rid}','reopen','حركة متأخرة');", user=None, contains='permission')
    f.run(f"SELECT bank_settlement_decide('{rid}','reopen','وصلت حركة متأخرة تحتاج مراجعة');", user=f.ACCOUNTANT)
    record([123, 124], 'Authorised explicit reopen succeeds', 'open', f.run(f"SELECT status FROM bank_reconciliations WHERE id='{rid}';"))
    record([122, 125], 'Previous approved snapshot remains byte-identical', original,
           f.run(f"SELECT snapshot FROM bank_reconciliation_versions WHERE reconciliation_id='{rid}' AND action='approve';"))
    refused([120], 'Reopened settlement with unresolved differences cannot approve', f"SELECT bank_settlement_decide('{rid}','approve','مراجعة بعد الحركة');", contains='unresolved')
    refused([137], 'Owner cannot modify sealed reconciliation versions',
            f"UPDATE bank_reconciliation_versions SET reason='changed' WHERE reconciliation_id='{rid}';", user=f.OWNER, contains='permission denied')
    other_day = '2026-12-12'
    s.fixture(value_date=other_day)
    f.run(f"SELECT private.bank_mock_statement_register('{f.ACCOUNT}','{other_day}','{other_day}',0,10000,'COMPLETE-UNRESOLVED',true);")
    unresolved = json.loads(f.run(f"SELECT bank_settlement_preview('{f.ACCOUNT}','{other_day}','{other_day}');", user=f.ACCOUNTANT))
    record([120], 'Complete coverage alone does not resolve an unmatched 100-SAR movement', [True, 1, False],
           [unresolved['coverage_verified'], unresolved['unresolved'], unresolved['can_approve']])
    other_id = f.run(f"SELECT bank_settlement_save('{f.ACCOUNT}','{other_day}','{other_day}');", user=f.ACCOUNTANT)
    refused([120], 'A trusted complete statement with unresolved differences cannot approve',
            f"SELECT bank_settlement_decide('{other_id}','approve','مراجعة كشف مكتمل بفروقات');", contains='unresolved')


def main():
    isolation = json.loads((f.OUT / 'isolation-evidence.json').read_text())
    if not isolation['outboundBlocked'] or not isolation['logicRestoreIdentical']:
        raise RuntimeError('Independent recovery/isolation not verified')
    f.run('UPDATE private.bank_test_environment SET ready=true;')
    prior_payments()
    allocations()
    reversal()
    settlement()


if __name__ == '__main__':
    try:
        main()
    finally:
        f.run('UPDATE private.bank_test_environment SET ready=false;')
        (f.OUT / 'completion-checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2))