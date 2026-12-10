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
                    originalRowsImported=0, remoteFallback=False, sourceExecuteAclReplayed=True,
                    uploadedClaimReceiptReadback=True)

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

    def test_mobile_requires_owner_accountant_and_guardian(self):
        self.assertEqual(ledger.browser_acceptance(self.browser('صفحة مدير النظام على الجوال بلا تجاوز أفقي للصفحة'), self.stack()), [])
        rows = ledger.browser_acceptance(self.browser('صفحة مدير النظام على الجوال بلا تجاوز أفقي للصفحة', 'رحلة ولي الأمر على الجوال بلا تجاوز أفقي للصفحة', 'المحاسب على الجوال يسترجع السند المعتمد', 'صفحة المحاسب على الجوال بلا تجاوز أفقي'), self.stack())
        self.assertEqual([row['rows'] for row in rows], [[155]])

    def test_desktop_requires_real_upload_and_approved_receipt(self):
        self.assertEqual(ledger.browser_acceptance(self.browser('ولي الأمر يرفع إثباتًا فعليًا عبر نموذج ركاز المحمي'), self.stack()), [])
        rows = ledger.browser_acceptance(self.browser('مدير النظام يفتح إدارة الربط البنكي من التبويب الرئيسي', 'المحاسب يعتمد الحوالة ويصدر السند من الواجهة', 'ولي الأمر يرفع إثباتًا فعليًا عبر نموذج ركاز المحمي', 'ولي الأمر يرى السند المعتمد لابنه'), self.stack())
        self.assertEqual([row['rows'] for row in rows], [[10], [154]])

    def test_phase6_requires_all_suites_and_measured_replay(self):
        document = {'allPassed': True, 'matrixRows': 100, 'matrixVerified': 100, 'originalFingerprintsEqual': True,
                    'suites': {name: {'passed': count, 'failed': 0} for name, count in {'access': 40, 'phase4': 32, 'phase5': 50, 'engine': 55, 'closure': 23, 'iban': 17}.items()},
                    'performance': {'passed': True, 'processed': 1000, 'claims': 1000, 'rerunNewSuggestions': 0}}
        self.assertEqual([row['rows'] for row in ledger.phase6_acceptance(document)], [[3], [158]])
        document['performance']['rerunNewSuggestions'] = 1
        self.assertEqual(ledger.phase6_acceptance(document), [])

    def test_performance_requires_target_accuracy_and_identical_output(self):
        run = {'size': 1000, 'equalOutput': True, 'runs': [{'mode': 'old'}, {'mode': 'new', 'stableReplay': True, 'first': {'seconds': 59.9}, 'replay': {'seconds': 10}}]}
        accuracy = [{'passed': True, 'stableReplay': True, 'cases': 16} for _ in range(3)]
        self.assertEqual(ledger.performance_acceptance({'runs': [run]}, accuracy)[0]['rows'], [156])
        run['runs'][1]['first']['seconds'] = 60.01
        self.assertEqual(ledger.performance_acceptance({'runs': [run]}, accuracy), [])

    def test_critical_closure_requires_evidence_and_stopped_services(self):
        required = {3, 9, 10, 11, 40, 61, 62, 63, 80, 81, 82, 129, 138, 139, 140, 141, 149, 150, 151, 152, 154, 155, 157, 158}
        cleanup = {'serverStopped': True, 'originalRowsImported': 0}
        self.assertTrue(ledger.critical_closure(required, cleanup))
        self.assertFalse(ledger.critical_closure(required - {154}, cleanup))
        self.assertFalse(ledger.critical_closure(required, {**cleanup, 'serverStopped': False}))

    def test_failed_or_unsafe_run_never_promotes(self):
        browser = self.browser('PDF صالح: receipt')
        for key, value in [('servicesStopped', False), ('outboundBlocked', False), ('remoteFallback', True), ('originalRowsImported', 1), ('sourceExecuteAclReplayed', False)]:
            self.assertEqual(ledger.browser_acceptance(browser, {**self.stack(), key: value}), [])
        self.assertEqual(ledger.browser_acceptance({**browser, 'passed': False}, self.stack()), [])
        desktop = self.browser('مدير النظام يفتح إدارة الربط البنكي من التبويب الرئيسي', 'المحاسب يعتمد الحوالة ويصدر السند من الواجهة', 'ولي الأمر يرفع إثباتًا فعليًا عبر نموذج ركاز المحمي', 'ولي الأمر يرى السند المعتمد لابنه')
        self.assertNotIn([154], [row['rows'] for row in ledger.browser_acceptance(desktop, {**self.stack(), 'uploadedClaimReceiptReadback': False})])


if __name__ == '__main__':
    unittest.main()