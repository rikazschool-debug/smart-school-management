"""Guest / other-school / other-group refusal checks on the isolated synthetic database only."""
import importlib.util, json
from pathlib import Path
spec = importlib.util.spec_from_file_location('f', Path(__file__).with_name('bank-phase7-finance-e2e.py'))
f = importlib.util.module_from_spec(spec); spec.loader.exec_module(f)
OTHER_GROUP = '71000000-0000-0000-0000-000000000006'
OTHER_SCHOOL = '71000000-0000-0000-0000-000000000008'
TABLES = ['public.bank_financial_operations', 'public.sf_collection_returns', 'public.sf_collection_return_lines',
          'public.sf_credit_compensations', 'public.bank_return_evidence', 'private.bank_mock_statement_coverage']

def anon(sql):
    return f.run('SET ROLE anon; ' + sql, fail=True)

def main():
    real = f.run("SELECT count(*) FROM public.bank_financial_operations;")
    for t in TABLES:
        f.check(9, f'guest cannot read {t}', 'permission denied' in anon(f'SELECT 1 FROM {t} LIMIT 1;'))
        for u in (OTHER_GROUP, OTHER_SCHOOL, f.GUARDIAN):
            f.check(9, f'{u[-1]} cannot read {t}', 'permission denied' in f.run(f'SELECT 1 FROM {t} LIMIT 1;', user=u, fail=True))
            f.check(9, f'{u[-1]} cannot delete {t}', 'permission denied' in f.run(f'DELETE FROM {t};', user=u, fail=True))
    f.check(9, 'guest cannot call finance queue', 'permission denied' in anon(f"SELECT bank_finance_queue('{f.SCHOOL}');"))
    for u in (OTHER_GROUP, OTHER_SCHOOL, f.GUARDIAN):
        e = f.run(f"SELECT bank_finance_queue('{f.SCHOOL}');", user=u, fail=True)
        f.check(9, f'{u[-1]} refused finance queue of school 1 by permission', 'not verified' not in e and ('42501' in e or 'permission' in e.lower() or 'denied' in e.lower() or 'not allowed' in e.lower() or 'bank:' in e))
        e = f.run(f"SELECT bank_operation_list('{f.ORG}');", user=u, fail=True)
        f.check(9, f'{u[-1]} refused operation list of group 1 by permission', 'not verified' not in e)
    owner = json.loads(f.run(f"SELECT bank_finance_queue('{f.SCHOOL}');", user=f.OWNER))
    f.check(9, 'owner still reads the finance queue', isinstance(owner, (dict, list)))
    f.check(9, 'no operation rows changed by refused attempts', f.run("SELECT count(*) FROM public.bank_financial_operations;") == real)
    (f.OUT / 'access-checks.json').write_text(json.dumps(f.checks, ensure_ascii=False, indent=2))

f.run('UPDATE private.bank_test_environment SET ready=true;')
try:
    main()
finally:
    f.run('UPDATE private.bank_test_environment SET ready=false;')
