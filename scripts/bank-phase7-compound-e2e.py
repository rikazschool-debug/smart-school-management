"""Compound-claim, pre-approval reversal and live reporting acceptance.

Runs only against the socket-only synthetic database prepared by run-local.
"""
import importlib.util
import json
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('completion', HERE / 'bank-phase7-completion-e2e.py')
if spec is None or spec.loader is None:
    raise RuntimeError('Existing completion fixture missing')
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)
s, f = c.s, c.f
checks = []
OLD_YEAR = '77000000-0000-0000-0000-000000000002'


def record(rows, rule, expected, actual):
    passed = expected == actual
    checks.append({'rows': rows, 'rule': rule, 'expected': expected, 'actual': actual, 'passed': passed})
    print('PASS' if passed else 'FAIL', rows, rule, flush=True)
    if not passed:
        raise AssertionError(f'{rule}: expected {expected}, actual {actual}')


def student():
    value = str(uuid.uuid4())
    f.run(f"INSERT INTO students(id,school_id,full_name,status,created_at,updated_at,display_name_manual) VALUES('{value}','{f.SCHOOL}','طالب مركب اصطناعي','active',now(),now(),false); "
          f"INSERT INTO student_guardians(id,school_id,student_id,guardian_id,relationship,can_follow,can_pickup,verified,created_at,updated_at) "
          f"VALUES(gen_random_uuid(),'{f.SCHOOL}','{value}','{f.PARENT}','father',true,true,true,now(),now());")
    return value


def new_case(tx_amount, claim_amount, matched_amount):
    tx, claim, match, ob = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    sid = student()
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; SET rikaz.bank_action='claim_submit'; "
          f"INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) "
          f"VALUES('{tx}','{f.ACCOUNT}','in','mock','SAR','COMPOUND-{tx}','COMPOUND-{tx}',{tx_amount},'2026-12-09','confirmed'); "
          f"INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,amount,transfer_date,request_key,status,claim_no) "
          f"VALUES('{claim}','{f.PARENT}','{f.SCHOOL}','{f.ACCOUNT}',{claim_amount},'2026-12-09',gen_random_uuid(),'pending_financial','COMPOUND-{claim[:8]}'); "
          f"INSERT INTO bank_transaction_matches(id,transaction_id,claim_id,guardian_id,kind,confidence,evidence,status,matched_amount,classification,reviewed_by,decided_at) "
          f"VALUES('{match}','{tx}','{claim}','{f.PARENT}','auto',100,'{{}}','pending_approval',{matched_amount},'strong','{f.OWNER}',now()); "
          f"INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
          f"VALUES('{ob}','{sid}','{f.SCHOOL}','{f.YEAR}',1,'tuition','{{}}',{claim_amount},{claim_amount}); "
          f"INSERT INTO bank_transfer_claim_students(claim_id,student_id,amount) VALUES('{claim}','{sid}',{claim_amount});")
    child = {'student_id': sid, 'allocations': [{'obligation_id': ob, 'amount': matched_amount}]}
    return tx, claim, match, child


def add_transfer(claim, child, amount):
    tx, match = str(uuid.uuid4()), str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; SET rikaz.bank_action='claim_submit'; "
          f"INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) "
          f"VALUES('{tx}','{f.ACCOUNT}','in','mock','SAR','COMPOUND-{tx}','COMPOUND-{tx}',{amount},'2026-12-09','confirmed'); "
          f"INSERT INTO bank_transaction_matches(id,transaction_id,claim_id,guardian_id,kind,confidence,evidence,status,matched_amount,classification,reviewed_by,decided_at) "
          f"VALUES('{match}','{tx}','{claim}','{f.PARENT}','auto',100,'{{}}','pending_approval',{amount},'strong','{f.OWNER}',now());")
    return tx, match


def add_claim(tx, claim_amount, matched_amount, status='pending_approval', classification='strong'):
    claim, match, ob = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    sid = student()
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; SET rikaz.bank_action='claim_submit'; "
          f"INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,amount,transfer_date,request_key,status,claim_no) "
          f"VALUES('{claim}','{f.PARENT}','{f.SCHOOL}','{f.ACCOUNT}',{claim_amount},'2026-12-09',gen_random_uuid(),'pending_financial','COMPOUND-{claim[:8]}'); "
          f"INSERT INTO bank_transaction_matches(id,transaction_id,claim_id,guardian_id,kind,confidence,evidence,status,matched_amount,classification) "
          f"VALUES('{match}','{tx}','{claim}','{f.PARENT}','auto',100,'{{}}','{status}',{matched_amount},'{classification}'); "
          f"INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
          f"VALUES('{ob}','{sid}','{f.SCHOOL}','{f.YEAR}',1,'tuition','{{}}',{claim_amount},{claim_amount}); "
          f"INSERT INTO bank_transfer_claim_students(claim_id,student_id,amount) VALUES('{claim}','{sid}',{claim_amount});")
    child = {'student_id': sid, 'allocations': [{'obligation_id': ob, 'amount': matched_amount}]}
    return claim, match, child


def approve(match, child):
    return json.loads(f.run(f.approve(match, str(uuid.uuid4()), s.payload(match, [child])), user=f.ACCOUNTANT))


def compound_claim():
    _, claim, first_match, child = new_case(60, 100, 60)
    dashboard_before = json.loads(f.run(f"SELECT sf_dashboard('{f.SCHOOL}','{f.YEAR}');", user=f.OWNER))
    before = f.counts()
    first = approve(first_match, child)
    record([61, 62], 'First 60 of a 100 compound claim stays partial and awaiting the remaining transfer',
           [60, 'partial', 'partial', 'pending_financial'],
           [first['linked_amount'], f.run(f"SELECT financial_decision FROM bank_transaction_matches WHERE id='{first_match}';"),
            f.run(f"SELECT financial_status FROM bank_transfer_claims WHERE id='{claim}';"), f.run(f"SELECT status FROM bank_transfer_claims WHERE id='{claim}';")])
    _, second_match = add_transfer(claim, child, 40)
    child['allocations'][0]['amount'] = 40
    second = approve(second_match, child)
    after = f.counts()
    record([61, 62, 147], 'Second independent 40 transfer completes the same 100 claim with exactly two collections and receipts',
           [40, 2, 2, 'approved', 'approved'],
           [second['linked_amount'], after['collections'] - before['collections'], after['receipts'] - before['receipts'],
            f.run(f"SELECT financial_decision FROM bank_transaction_matches WHERE id='{second_match}';"), f.run(f"SELECT status FROM bank_transfer_claims WHERE id='{claim}';")])
    account = json.loads(f.run(f"SELECT sf_get('{child['student_id']}',NULL);", user=f.GUARDIAN))
    annual = account['summary']['annual']
    record([83, 84, 85, 88, 150], 'Student and guardian account readback shows 100 paid, zero remaining and 100 percent',
           [100.0, 0.0, 100.0, 2], [float(annual['recorded']), float(annual['remaining']), float(annual['collection_percent']), len(account['collections'])])
    dashboard_after = json.loads(f.run(f"SELECT sf_dashboard('{f.SCHOOL}','{f.YEAR}');", user=f.OWNER))
    record([149], 'Current finance dashboard changes by exactly the approved 100 and one fully paid student',
           [100.0, -100.0, 1], [float(dashboard_after['recorded']) - float(dashboard_before['recorded']),
           float(dashboard_after['remaining']) - float(dashboard_before['remaining']), dashboard_after['paid_full'] - dashboard_before['paid_full']])
    family = json.loads(f.run("SELECT sf_family('2026-2027');", user=f.GUARDIAN))
    family_child = next(row for row in family['children'] if row['student']['id'] == child['student_id'])
    record([151], 'Family statement contains the same child collection and zero remaining balance',
           [2, 0.0], [len(family_child['collections']), float(family_child['summary']['annual']['remaining'])])


def one_transfer_many_claims():
    tx, _, first_match, first_child = new_case(100, 40, 40)
    _, second_match, second_child = add_claim(tx, 60, 60)
    _, conflict_match, _ = add_claim(tx, 20, 20, status='possible', classification='conflict')
    before = f.counts()
    error = f.run(f.approve(first_match, str(uuid.uuid4()), s.payload(first_match, [first_child])), user=f.ACCOUNTANT, fail=True)
    record([63], 'Unresolved competing candidate blocks financial approval without side effects', [True, before], ['not financially ready' in error, f.counts()])
    f.run(f"SELECT bank_match_action('{conflict_match}','reject','{json.dumps({'reason': 'استبعاد الطلب المتعارض بعد المراجعة'})}'::jsonb);", user=f.OWNER)
    first = approve(first_match, first_child)
    second = approve(second_match, second_child)
    after = f.counts()
    record([63, 147], 'After conflict resolution one 100 transfer funds two independent claims 40 and 60 in one group',
           [40, 60, 1, 2, 2, 100], [first['linked_amount'], second['linked_amount'], after['groups'] - before['groups'],
           after['collections'] - before['collections'], after['receipts'] - before['receipts'],
           f.scalar(f"SELECT allocated_amount n FROM bank_receipt_groups WHERE transaction_id='{tx}'")['n']])


def reverse_before_approval():
    _, claim, match, children = s.fixture()
    before = f.counts()
    f.run(f"SELECT bank_match_action('{match}','unconfirm','{json.dumps({'reason': 'عكس المطابقة قبل أي اعتماد مالي'})}'::jsonb);", user=f.OWNER)
    record([91], 'Unconfirm before approval returns the claim to review without any financial mutation',
           ['under_review', '', before], [f.run(f"SELECT status FROM bank_transfer_claims WHERE id='{claim}';"),
           f.run(f"SELECT transaction_id FROM bank_transfer_claims WHERE id='{claim}';"), f.counts()])


def carried_previous_reporting():
    _, claim, match, children = s.fixture(100)
    child = children[0]
    current_ob = child['allocations'][0]['obligation_id']
    old_ob, run_id = str(uuid.uuid4()), str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) "
          f"VALUES('{old_ob}','{child['student_id']}','{f.SCHOOL}','{OLD_YEAR}',1,'tuition','{{}}',700,700); "
          f"INSERT INTO sf_carry_runs(id,org_id,request_key,from_key,to_key,scope,reason,actor) VALUES('{run_id}','{f.ORG}',gen_random_uuid(),'2025-2026','2026-2027','{{}}','ترحيل اصطناعي موثق','{f.OWNER}'); "
          f"INSERT INTO sf_carries(org_id,run_id,student_id,obligation_id,source_school_id,source_year_id,to_key,direction,amount) "
          f"VALUES('{f.ORG}','{run_id}','{child['student_id']}','{old_ob}','{f.SCHOOL}','{OLD_YEAR}','2026-2027','debit',700);")
    original = f.run(f"SELECT to_jsonb(b) FROM sf_obligations b WHERE id='{old_ob}';")
    child['allocations'] = [{'obligation_id': old_ob, 'amount': 100}]
    approved = approve(match, child)
    record([40, 153], 'Active promoted student pays 100 of carried 700 while current-year obligation and original closed-year snapshot stay intact',
           [100, 600, 5000, original], [approved['linked_amount'], json.loads(f.run(f"SELECT _sf_balance('{old_ob}');"))['remaining'],
           json.loads(f.run(f"SELECT _sf_balance('{current_ob}');"))['remaining'], f.run(f"SELECT to_jsonb(b) FROM sf_obligations b WHERE id='{old_ob}';")])
    account = json.loads(f.run(f"SELECT sf_get('{child['student_id']}','{f.YEAR}');", user=f.GUARDIAN))
    record([86, 150, 152], 'Student account and previous-balance detail show exactly 600 remaining from the original 700',
           [600.0, old_ob, True], [float(account['previous'][0]['obligation']['balance']['remaining']), account['previous'][0]['obligation']['id'],
           any(row['id'] == approved['collections'][0] for row in account['collections'])])
    staff_previous = json.loads(f.run(f"SELECT sf_previous_detail('{f.SCHOOL}','{f.YEAR}','{child['student_id']}');", user=f.OWNER))
    family_previous = json.loads(f.run(f"SELECT sf_family_previous('2026-2027','{child['student_id']}');", user=f.GUARDIAN))
    record([151, 152], 'Staff and family previous-balance reports agree on the same obligation, payment and 600 remainder',
           [600.0, 600.0, 100.0], [float(staff_previous[0]['balance']['remaining']), float(family_previous[0]['balance']['remaining']),
           float(family_previous[0]['payments'][0]['amount'])])
    dashboard = json.loads(f.run(f"SELECT sf_dashboard('{f.SCHOOL}','{f.YEAR}');", user=f.OWNER))
    record([149, 152], 'Dashboard previous-balance indicators reconcile to 600 remaining and 100 collected',
           [600.0, 100.0], [float(dashboard['previous_remaining']), float(dashboard['previous_collected'])])


def focused_security_review():
    public_names = "'bank_finance_queue','bank_finance_detail','bank_finance_approve','bank_finance_decide','bank_finance_reverse','bank_finance_credit','bank_credit_use','bank_finance_return','bank_settlement_save','bank_settlement_decide','bank_operation_list','bank_operation_detail'"
    reviewed = json.loads(f.run(f"SELECT coalesce(jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'fixed_path',p.proconfig@>ARRAY['search_path=public'],'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE')) ORDER BY p.oid::regprocedure::text),'[]') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN({public_names});"))
    record([9], 'All twelve new authenticated banking RPCs keep a fixed search path and explicit execution grant',
           [12, True], [len(reviewed), all(row['fixed_path'] and row['authenticated'] for row in reviewed)])
    internal = json.loads(f.run("SELECT coalesce(jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'))),'[]') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='public' AND p.proname IN('_bank_fin_gate','_bank_fin_ok','_bank_fin_guard','_bank_fin_revision','_sf_reverse_core','_sf_credit_move_core')) OR (n.nspname='private' AND p.proname='bank_mock_statement_register');"))
    record([9], 'Internal financial and statement-certification helpers remain unavailable to authenticated callers',
           [7, False], [len(internal), any(row['authenticated'] for row in internal)])
    tables = json.loads(f.run("SELECT coalesce(jsonb_agg(jsonb_build_object('table',c.oid::regclass::text,'rls',c.relrowsecurity,'write',has_table_privilege('authenticated',c.oid,'INSERT') OR has_table_privilege('authenticated',c.oid,'UPDATE') OR has_table_privilege('authenticated',c.oid,'DELETE'))),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' AND c.relname IN('bank_financial_operations','sf_collection_returns','sf_collection_return_lines','sf_credit_compensations','bank_return_evidence')) OR (n.nspname='private' AND c.relname='bank_mock_statement_coverage');"))
    record([9], 'New financial, return and statement-authority tables enforce RLS and deny direct authenticated writes',
           [6, True], [len(tables), all(row['rls'] and not row['write'] for row in tables)])
    (f.OUT / 'security-review.json').write_text(json.dumps({'publicRpc': reviewed, 'internalHelpers': internal, 'tables': tables}, ensure_ascii=False, indent=2))


def main():
    isolation = json.loads((f.OUT / 'isolation-evidence.json').read_text())
    if not isolation['outboundBlocked'] or not isolation['logicRestoreIdentical']:
        raise RuntimeError('Isolation not verified')
    f.run('UPDATE private.bank_test_environment SET ready=true;')
    compound_claim()
    one_transfer_many_claims()
    reverse_before_approval()
    carried_previous_reporting()
    focused_security_review()


if __name__ == '__main__':
    try:
        main()
    finally:
        f.run('UPDATE private.bank_test_environment SET ready=false;')
        (f.OUT / 'compound-checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2))
