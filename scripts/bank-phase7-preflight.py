"""Functional permission preflight against real synthetic targets; never enables readiness."""
import importlib.util
import json
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('isolated_finance', HERE / 'bank-phase7-finance-e2e.py')
if spec is None or spec.loader is None:
    raise RuntimeError('Local finance test module missing')
finance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(finance)


def main():
    results = []
    def assert_rule(identifier, expected, sql, user=None):
        start = time.monotonic()
        actual = finance.run(sql, user=user)
        passed = actual == expected
        results.append({'id': identifier, 'expected': expected, 'actual': actual,
                        'passed': passed, 'seconds': time.monotonic() - start})
        if not passed:
            raise AssertionError(identifier + ': ' + actual)

    try:
        assert_rule('PF01-enum-array', 'app_role[]', "SELECT format_type(atttypid,atttypmod) FROM pg_attribute WHERE attrelid='attendance_policies'::regclass AND attname='approver_roles';")
        assert_rule('PF02-original-signature', 't', "SELECT to_regprocedure('public._perm_has_role(uuid,uuid,public.app_role[])') IS NOT NULL;")
        assert_rule('PF03-permission-helper-not-public', 'f', "SELECT has_function_privilege('authenticated','public._perm_has_role(uuid,uuid,public.app_role[])','EXECUTE');")
        assert_rule('PF14-retired-unique-index', 't', "SELECT to_regclass('public.bank_claims_ref_uq') IS NULL;")
        for identifier, user, school, expected in [
            ('PF04-owner', finance.OWNER, finance.SCHOOL, 'true'),
            ('PF05-accountant', finance.ACCOUNTANT, finance.SCHOOL, 'true'),
            ('PF06-unauthorised-accountant', '71000000-0000-0000-0000-000000000009', finance.SCHOOL, 'false'),
            ('PF07-principal-no-grant', finance.PRINCIPAL, finance.SCHOOL, 'false'),
            ('PF08-principal-granted', '71000000-0000-0000-0000-000000000007', finance.SCHOOL, 'true'),
            ('PF09-guardian', finance.GUARDIAN, finance.SCHOOL, 'false'),
            ('PF10-other-school', finance.ACCOUNTANT, '73000000-0000-0000-0000-000000000002', 'false'),
            ('PF11-other-group', '71000000-0000-0000-0000-000000000006', finance.SCHOOL, 'false'),
        ]:
            assert_rule(identifier, expected, f"SELECT to_json(perm_allows('{school}','bank_reconciliation','financial_approve'));", user)
        # Revocation exercises the same valid target, with an explicit local transaction rollback.
        assert_rule('PF12-current-revocation', 'false', f"BEGIN; DELETE FROM perm_assignments WHERE user_id='{finance.ACCOUNTANT}'; SET request.jwt.claim.sub='{finance.ACCOUNTANT}'; SET ROLE authenticated; SELECT to_json(perm_allows('{finance.SCHOOL}','bank_reconciliation','financial_approve')); ROLLBACK;")
        assert_rule('PF13-finance-collect-chain', 'true', f"SELECT to_json(perm_allows('{finance.SCHOOL}','student_finance','collect'));", finance.ACCOUNTANT)
        print('Preflight:', len(results), 'passed')
    finally:
        finance.OUT.mkdir(parents=True, exist_ok=True)
        (finance.OUT / 'functional-preflight.json').write_text(json.dumps(results, indent=2))


if __name__ == '__main__':
    main()