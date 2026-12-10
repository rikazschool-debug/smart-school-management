"""Compute per-requirement acceptance from explicit evidence, never assertion counts."""
import collections
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / 'docs/banking-phase7-evidence'
BASELINE = EVIDENCE / 'acceptance-160.json'

# These rows have complete new tests for the literal requirement; broader rows
# remain partial even when their narrower supporting assertion passes.
FULL = {8, 35, 36, 38, 44, 45, 46, 52, 65, 66, 67, 68, 69, 70, 71, 72, 73,
        92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 106, 107, 108, 109,
        113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 130, 131, 134}
FULL |= {37, 39, 64, 74, 75, 83, 84, 85, 87, 88, 104, 124, 130, 153}
PARTIAL = {156}
# Row 2 (full Auth/Vault/provider restore) is formally deferred to phase 8 and blocks publish/live operation.
DEFERRED = {2}


def browser_acceptance(browser, stack):
    """Promote only inspected documents, never a whole journey from a screenshot."""
    if not browser.get('passed') or not stack.get('servicesStopped'):
        return []
    if not all(stack.get(key) for key in ('realAuth', 'realPostgrest', 'realStorage', 'realApplication', 'outboundBlocked', 'socketOnlyPostgres', 'sourceExecuteAclReplayed')):
        return []
    if stack.get('originalRowsImported') != 0 or stack.get('remoteFallback') is not False:
        return []
    passed = {check['rule'] for check in browser.get('checks', []) if check.get('passed')}
    requirements = {
        80: {'PDF صالح: receipt'},
        81: {'طباعة سند القبض تعرض رقمه الفعلي'},
        82: {'PDF صالح: family-summary'},
        10: {'مدير النظام يفتح إدارة الربط البنكي من التبويب الرئيسي'},
        138: {'السجل المركزي يعرض الحوالة المعتمدة', 'طباعة سجل العمليات تعرض المرجع الفعلي'},
        139: {'السجل المركزي يعرض الحوالة المعتمدة', 'Excel يحتوي المرجع الفعلي', 'Excel يحتوي الحالة والمبلغ'},
        154: {'مدير النظام يفتح إدارة الربط البنكي من التبويب الرئيسي', 'المحاسب يعتمد الحوالة ويصدر السند من الواجهة', 'ولي الأمر يرفع إثباتًا فعليًا عبر نموذج ركاز المحمي', 'ولي الأمر يرى السند المعتمد لابنه'},
        155: {'صفحة مدير النظام على الجوال بلا تجاوز أفقي للصفحة', 'رحلة ولي الأمر على الجوال بلا تجاوز أفقي للصفحة', 'المحاسب على الجوال يسترجع السند المعتمد', 'صفحة المحاسب على الجوال بلا تجاوز أفقي'},
        140: {'Excel يحتوي المرجع الفعلي', 'Excel يحتوي الحالة والمبلغ'},
        141: {'Excel يحمي المرجع الشبيه بالصيغة', 'Excel لا يحتوي أي صيغة'},
    }
    return [{'rows': [number], 'rule': '; '.join(sorted(rules)), 'expected': True, 'actual': True,
             'passed': True, 'source': 'browser-checks.json; fullstack-checks.json'}
            for number, rules in requirements.items() if rules <= passed and (number != 154 or stack.get('uploadedClaimReceiptReadback') is True)]


def phase6_acceptance(document):
    expected = {'access': 40, 'phase4': 32, 'phase5': 50, 'engine': 55, 'closure': 23, 'iban': 17}
    suites = document.get('suites', {})
    valid = (document.get('allPassed') is True and document.get('matrixRows') == 100 and document.get('matrixVerified') == 100
             and document.get('originalFingerprintsEqual') is True
             and all(suites.get(name, {}).get('passed') == count and suites.get(name, {}).get('failed') == 0 for name, count in expected.items()))
    performance = document.get('performance', {})
    valid = valid and performance.get('passed') is True and performance.get('processed') == 1000 and performance.get('claims') == 1000 and performance.get('rerunNewSuggestions') == 0
    if not valid:
        return []
    return [{'rows': [3], 'rule': 'Phase-six 100-row matrix updated after six successful synthetic regression suites and measured resume/replay', 'expected': True, 'actual': True, 'passed': True},
            {'rows': [158], 'rule': 'Previous banking phases 40/40, 32/32, 50/50 and phase-six 55/55, 23/23, 17/17 plus 1000x1000 replay', 'expected': True, 'actual': True, 'passed': True}]


def performance_acceptance(document, accuracy):
    sizes = document if isinstance(document, list) else document.get('runs', [])
    run = next((item for item in sizes if item.get('size') == 1000), None)
    if not run or not run.get('equalOutput') or len(run.get('runs', [])) != 2:
        return []
    new = run['runs'][1]
    valid = (new.get('mode') == 'new' and new.get('stableReplay') is True
             and max(new['first']['seconds'], new['replay']['seconds']) <= 60
             and len(accuracy) == 3 and all(item.get('passed') and item.get('stableReplay') and item.get('cases') == 16 for item in accuracy))
    if not valid:
        return []
    return [{'rows': [156], 'rule': 'Optimized 1000x1000 first/replay <=60s with identical canonical output and 48 mixed accuracy cases', 'expected': True,
             'actual': {'firstSeconds': new['first']['seconds'], 'replaySeconds': new['replay']['seconds'], 'accuracyCases': 48}, 'passed': True}]


def critical_closure(full, cleanup):
    critical = {3, 9, 10, 11, 40, 61, 62, 63, 80, 81, 82, 129, 138, 139, 140, 141, 149, 150, 151, 152, 154, 155, 157, 158}
    return critical <= set(full) and cleanup.get('serverStopped') is True and cleanup.get('originalRowsImported') == 0


def implementation(number):
    if number in (3, 158):
        return 'Previous banking test suites; phase6-prior-matrix100.md', 'scripts/bank-phase6-* and bank-access/phase4/phase5 synthetic regressions'
    if number == 4:
        return 'Isolated financial, document and permission acceptance', 'run-local + fullstack + phase-six regression; all critical checks passed'
    if number in (10, 138, 139, 154, 155):
        return 'src/components/banking/financial-workspace.tsx', 'scripts/bank-phase7-browser.py; bank-phase7-fullstack.py; upload readback for row 154'
    if number in (11, 41, 42, 50, 129, 157):
        return 'db/banking-phase7.sql', 'scripts/bank-phase7-final-e2e.py'
    if number in (9, 40, 61, 62, 63, 86, 91, 147, 149, 150, 151, 152):
        return 'db/banking-phase7.sql; db/banking-phase7-credit-returns.sql', 'scripts/bank-phase7-compound-e2e.py'
    if number in (80, 81, 82, 140, 141):
        return 'src/components/banking/financial-workspace.tsx', 'scripts/bank-phase7-browser.py (authenticated isolated document inspection)'
    if number in (44, 45, 46, 52, 83, 84, 85, 86, 87, 88, 97, 100, 101, 102, 104, 130):
        return 'db/banking-phase7-credit-returns.sql', 'scripts/bank-phase7-credit-return-e2e.py'
    if number in (134, 138, 139):
        return 'db/banking-phase7-observability.sql', 'scripts/bank-phase7-audit-e2e.py'
    if number in (107, 113, 114, 115, 116, 117, 118, 124):
        return 'db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql', 'scripts/bank-phase7-settlement-e2e.py'
    if number <= 10 or number in (146, 148, 159, 160):
        return 'scripts/bank-phase7-run-local.py', 'scripts/bank-phase7-preflight.py'
    if number <= 75:
        return 'db/banking-phase7.sql', 'scripts/bank-phase7-completion-e2e.py'
    if number <= 90 or number in (140, 141, 149, 150, 151, 154, 155):
        return 'src/components/banking/financial-workspace.tsx', 'Authenticated isolated browser/document journey still required'
    if number <= 105:
        return 'db/banking-phase7.sql', 'scripts/bank-phase7-completion-e2e.py'
    if number <= 125:
        return 'db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql', 'scripts/bank-phase7-settlement-e2e.py'
    if number <= 145:
        return 'db/banking-phase7.sql; db/banking-phase7-observability.sql', 'scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py'
    if number == 156:
        return 'scripts/bank-phase7-performance.py', 'New faster candidate and identical-output comparison still required'
    return 'scripts/bank-phase7-scenarios.py', 'Remaining financial/regression acceptance still required'


def main():
    baseline = json.loads(BASELINE.read_text())
    checks = json.loads((EVIDENCE / 'completion-checks.json').read_text())
    for filename in ('credit-return-checks.json', 'settlement-checks.json', 'audit-checks.json', 'compound-checks.json'):
        additional = json.loads((EVIDENCE / filename).read_text())
        if not additional:
            raise RuntimeError(f'Empty evidence file: {filename}')
        checks += additional
    if not checks or any(not check['passed'] for check in checks):
        raise RuntimeError('A failed or empty run cannot promote acceptance')
    proved = {row for check in checks for row in check['rows']}
    if not FULL <= proved:
        raise RuntimeError('Explicit acceptance mapping lacks a supporting check')
    browser_path = EVIDENCE / 'browser-checks.json'
    stack_path = EVIDENCE / 'fullstack-checks.json'
    browser_checks = browser_acceptance(json.loads(browser_path.read_text()), json.loads(stack_path.read_text())) if browser_path.exists() and stack_path.exists() else []
    checks += browser_checks
    final_path = EVIDENCE / 'final-checks.json'
    final_checks = json.loads(final_path.read_text()) if final_path.exists() else []
    if not final_checks or any(not check.get('passed') for check in final_checks):
        final_checks = []
    checks += final_checks
    final_full = {11, 41, 42, 50, 129, 157} & {number for check in final_checks for number in check['rows']}
    compound_full = {9, 40, 61, 62, 63, 86, 91, 147, 149, 150, 151, 152} & {number for check in checks for number in check.get('rows', [])}
    full = FULL | final_full | compound_full | {number for check in browser_checks for number in check['rows']}
    phase6_path = EVIDENCE / 'phase6-regression.json'
    phase6_checks = phase6_acceptance(json.loads(phase6_path.read_text())) if phase6_path.exists() else []
    checks += phase6_checks
    full |= {number for check in phase6_checks for number in check['rows']}
    performance_path = EVIDENCE / 'engineering-performance.json'
    accuracy_path = EVIDENCE / 'performance-accuracy.json'
    performance_checks = performance_acceptance(json.loads(performance_path.read_text()), json.loads(accuracy_path.read_text())) if performance_path.exists() and accuracy_path.exists() else []
    checks += performance_checks
    full |= {156 for check in performance_checks}
    cleanup_path = EVIDENCE / 'completion-cleanup.json'
    cleanup = json.loads(cleanup_path.read_text()) if cleanup_path.exists() else {}
    if critical_closure(full, cleanup):
        full.add(4)
        checks.append({'rows': [4], 'rule': 'Critical security, compound-finance, document, isolation, cleanup and phase-six evidence all passed', 'expected': True, 'actual': True, 'passed': True})
    rows = []
    for previous in baseline['rows']:
        number = previous['number']
        supporting = [check for check in checks if number in check['rows']]
        status = 'DEFERRED_PHASE8' if number in DEFERRED else 'VERIFIED' if number in full else 'PARTIAL' if number in PARTIAL else previous['status']
        file, test = implementation(number)
        evidence_file = ('phase6-regression.json' if number in (3, 158) and number in full
                         else 'completion-cleanup.json; phase6-regression.json; fullstack-checks.json' if number == 4 and number in full
                         else 'engineering-performance.json; performance-accuracy.json' if number == 156 and number in full
                         else 'final-checks.json' if number in final_full
                         else 'compound-checks.json' if number in (9, 40, 61, 62, 63, 86, 91, 147, 149, 150, 151, 152) and supporting
                         else 'browser-checks.json; fullstack-checks.json' if number in (10, 80, 81, 82, 138, 139, 140, 141, 154, 155) and number in full
                         else 'credit-return-checks.json' if number in (44, 45, 46, 52, 83, 84, 85, 86, 87, 88, 97, 100, 101, 102, 104, 130)
                         else 'settlement-checks.json' if number in (107, 113, 114, 115, 116, 117, 118, 124)
                         else 'audit-checks.json' if number in (134, 138, 139)
                         else 'completion-checks.json')
        rows.append({**previous, 'previousStatus': previous['status'], 'status': status,
                     'implementation': file, 'test': test, 'expected': previous['originalRequirement'],
                     'work': '; '.join(check['rule'] for check in supporting) if supporting else 'Earlier evidence preserved; remaining work not executed in this continuation.',
                     'actual': [{'rule': check['rule'], 'expected': check['expected'], 'actual': check['actual']} for check in supporting],
                     'evidence': evidence_file if supporting else previous['evidence']})
    if len(rows) != 160 or len({row['number'] for row in rows}) != 160:
        raise RuntimeError('Exactly 160 independent requirements are required')
    counts = {'VERIFIED': 0, 'DEFERRED_PHASE8': 0, 'PARTIAL': 0, 'UNVERIFIED': 0}
    counts.update(collections.Counter(row['status'] for row in rows))
    (EVIDENCE / 'acceptance-160-final-completion.json').write_text(json.dumps({'counts': counts, 'rows': rows}, ensure_ascii=False, indent=2))
    lines = ['# Phase-seven final-completion implementation and evidence ledger', '',
             'Each row is one original acceptance requirement, not one assertion. Previous VERIFIED rows retain historical evidence; this is not a claim that the complete prior-phase suite was rerun.', '',
             f"**{counts['VERIFIED']} verified, {counts['DEFERRED_PHASE8']} formally deferred to phase 8 (blocks publish), {counts['PARTIAL']} partial, {counts['UNVERIFIED']} unverified = 160.**", '',
             '| # | Requirement / expected result | Previous | Current | Implementation | Test / actual evidence |',
             '|---:|---|---|---|---|---|']
    for row in rows:
        lines.append(f"| {row['number']} | {row['originalRequirement']} | {row['previousStatus']} | {row['status']} | {row['implementation']} | {row['test']} — {row['evidence']} |")
    (ROOT / 'docs/RIKAZ-PHASE-07-IMPLEMENTATION-LEDGER.md').write_text('\n'.join(lines) + '\n')
    print(json.dumps(counts))


if __name__ == '__main__':
    main()