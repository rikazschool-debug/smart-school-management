"""Central operation search and unified audit acceptance, local synthetic data only."""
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


def search(filters, user=f.OWNER):
    return json.loads(f.run(f"SELECT bank_operation_list('{f.ORG}',NULL,'{json.dumps(filters)}'::jsonb);", user=user))


def main():
    f.run('UPDATE private.bank_test_environment SET ready=true;')
    day = '2026-12-24'
    tx, _, match, children = scenarios.fixture(value_date=day)
    obligation = children[0]['allocations'][0]['obligation_id']
    children[0]['allocations'][0]['amount'] = 100
    approved = json.loads(f.run(f.approve(match, str(uuid.uuid4()), scenarios.payload(match, children)), user=f.ACCOUNTANT))
    collection = approved['collections'][0]
    receipt_number = f.run(f"SELECT number FROM sf_receipts WHERE collection_id='{collection}';")
    for query in (receipt_number, 'طالب اختبار مستقل', 'ولي أمر اصطناعي', 'محاسب اصطناعي'):
        result = search({'q': query})
        record([138, 139], f'Historical search finds the operation by {query}', True,
               any(row['id'] == tx for row in result['rows']))
    filtered = search({'from': day, 'to': day, 'min': 100, 'max': 100, 'bank': 'MOCK', 'direction': 'in'})
    record([138], 'Date, exact amount, bank and direction filters identify the same operation', True,
           any(row['id'] == tx for row in filtered['rows']))
    detail = json.loads(f.run(f"SELECT bank_operation_detail('{tx}');", user=f.OWNER))
    record([138], 'Unified file contains the claim child, collection, receipt and match reviewer', [1, collection, receipt_number, 'محاسب اصطناعي'],
           [len(detail['claims'][0]['students']), detail['collections'][0]['id'], detail['collections'][0]['receipt']['number'], detail['matches'][0]['reviewed_by_name']])
    actions = {event['action'] for event in detail['timeline']}
    record([138], 'Timeline combines bank approval and original finance events', True,
           {'financial_approve', 'collection_record'}.issubset(actions))
    serialized = json.dumps(detail, ensure_ascii=False)
    record([138, 141], 'Unified operation file never exposes raw or encrypted payer fields', False,
           any(field in serialized for field in ('payer_account_enc', 'payer_account_hash', '"raw"')))

    returned = str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status,reversal_of) "
          f"VALUES('{returned}','{f.ACCOUNT}','return','mock','SAR','AUDIT-RET-{returned}','AUDIT-RET-{returned}',40,'{day}','confirmed','{tx}');")
    payload = {'reason': 'ارتجاع جزئي للملف الرقابي', 'evidence_ids': [returned], 'lines': [{'obligation_id': obligation, 'amount': 40}]}
    f.run(f"SELECT bank_finance_return('{approved['group_id']}',gen_random_uuid(),'{json.dumps(payload)}'::jsonb);", user=f.ACCOUNTANT)
    detail_after = json.loads(f.run(f"SELECT bank_operation_detail('{tx}');", user=f.OWNER))
    record([97, 104, 138], 'Receipt search readback includes the 40-SAR return and its finance timeline event', [40, 60, True],
           [detail_after['collections'][0]['returned'], detail_after['collections'][0]['amount'] - detail_after['collections'][0]['returned'],
            any(event['action'] == 'collection_return' for event in detail_after['timeline'])])
    listed = search({'q': receipt_number})
    record([104, 139], 'Central operation total subtracts the partial return without duplicating collection', 60, listed['rows'][0]['collected'])

    f.run(f"UPDATE organizations SET is_active=false WHERE id='{f.ORG}';")
    archived = search({'q': receipt_number})
    record([134], 'Retired organization disappears from operational central search while audit rows remain sealed', [0, True],
           [archived['total'], f.scalar("SELECT count(*)>0 n FROM bank_events")['n']])
    f.run(f"UPDATE organizations SET is_active=true WHERE id='{f.ORG}';")


if __name__ == '__main__':
    try:
        main()
    finally:
        f.run('UPDATE private.bank_test_environment SET ready=false;')
        (f.OUT / 'audit-checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2))
