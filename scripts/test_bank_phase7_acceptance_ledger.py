"""Offline guards against claiming browser acceptance from incomplete evidence."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('ledger', Path(__file__).with_name('bank-phase7-acceptance-ledger.py'))
if spec is None or spec.loader is None:
    raise RuntimeError('Acceptance ledger missing')
ledger = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ledger)


class AcceptanceEvidenceTest(unittest.TestCase):
    def stack(self):
        return dict(realAuth=True, realPostgrest=True, realStorage=True, realApplication=True,
                    outboundBlocked=True, socketOnlyPostgres=True, servicesStopped=True,
                    originalRowsImported=0, remoteFallback=False, sourceExecuteAclReplayed=True)

    def browser(self, *rules):
        return {'passed': True, 'checks': [{'rule': rule, 'passed': True} for rule in rules]}

    def test_pdf_requires_actual_inspection(self):
        self.assertEqual(ledger.browser_acceptance(self.browser('لقطة guardian'), self.stack()), [])
        rows = ledger.browser_acceptance(self.browser('PDF صالح: receipt'), self.stack())
        self.assertEqual([row['rows'] for row in rows], [[80]])

    def test_excel_requires_reference_and_amount(self):
        self.assertEqual(ledger.browser_acceptance(self.browser('Excel يحتوي المرجع الفعلي'), self.stack()), [])
        rows = ledger.browser_acceptance(self.browser('Excel يحتوي المرجع الفعلي', 'Excel يحتوي الحالة والمبلغ'), self.stack())
        self.assertEqual([row['rows'] for row in rows], [[140]])

    def test_formula_protection_requires_both_checks(self):
        self.assertEqual(ledger.browser_acceptance(self.browser('Excel لا يحتوي أي صيغة'), self.stack()), [])
        rows = ledger.browser_acceptance(self.browser('Excel يحمي المرجع الشبيه بالصيغة', 'Excel لا يحتوي أي صيغة'), self.stack())
        self.assertEqual([row['rows'] for row in rows], [[141]])

    def test_failed_or_unsafe_run_never_promotes(self):
        browser = self.browser('PDF صالح: receipt')
        for key, value in [('servicesStopped', False), ('outboundBlocked', False), ('remoteFallback', True), ('originalRowsImported', 1), ('sourceExecuteAclReplayed', False)]:
            self.assertEqual(ledger.browser_acceptance(browser, {**self.stack(), key: value}), [])
        self.assertEqual(ledger.browser_acceptance({**browser, 'passed': False}, self.stack()), [])


if __name__ == '__main__':
    unittest.main()