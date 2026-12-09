"""Compute per-requirement acceptance from explicit evidence, never assertion counts."""
import collections
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / 'docs/banking-phase7-evidence'
BASELINE = EVIDENCE / 'acceptance-160.json'

# These rows have complete new tests for the literal requirement; broader rows
# remain partial even when their narrower supporting assertion passes.
FULL = {8, 35, 36, 38, 65, 66, 67, 68, 69, 70, 71, 72, 73,
        92, 93, 94, 95, 96, 98, 99, 103, 106, 108, 109, 119, 120, 121, 122, 123, 125, 131}
PARTIAL = {37, 39, 64, 74, 75, 124, 130, 153}


def implementation(number):
    if number <= 10 or number in (146, 148, 159, 160):
        return 'scripts/bank-phase7-run-local.py', 'scripts/bank-phase7-preflight.py'
    if number <= 75:
        return 'db/banking-phase7.sql', 'scripts/bank-phase7-completion-e2e.py'
    if number <= 90 or number in (138, 139, 140, 141, 149, 150, 151, 154, 155):
        return 'src/components/banking/financial-workspace.tsx', 'Authenticated isolated browser/document journey still required'
    if number <= 105:
        return 'db/banking-phase7.sql', 'scripts/bank-phase7-completion-e2e.py'
    if number <= 125:
        return 'db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql', 'scripts/bank-phase7-completion-e2e.py'
    if number <= 145:
        return 'db/banking-phase7.sql; db/banking-phase7-observability.sql', 'scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py'
    if number == 156:
        return 'scripts/bank-phase7-performance.py', 'New faster candidate and identical-output comparison still required'
    return 'scripts/bank-phase7-scenarios.py', 'Remaining financial/regression acceptance still required'


def main():
    baseline = json.loads(BASELINE.read_text())
    checks = json.loads((EVIDENCE / 'completion-checks.json').read_text())
    if not checks or any(not check['passed'] for check in checks):
        raise RuntimeError('A failed or empty run cannot promote acceptance')
    proved = {row for check in checks for row in check['rows']}
    if not FULL | PARTIAL <= proved:
        raise RuntimeError('Explicit acceptance mapping lacks a supporting check')
    rows = []
    for previous in baseline['rows']:
        number = previous['number']
        supporting = [check for check in checks if number in check['rows']]
        status = 'VERIFIED' if number in FULL else 'PARTIAL' if number in PARTIAL else previous['status']
        file, test = implementation(number)
        rows.append({**previous, 'previousStatus': previous['status'], 'status': status,
                     'implementation': file, 'test': test, 'expected': previous['originalRequirement'],
                     'work': '; '.join(check['rule'] for check in supporting) if supporting else 'Earlier evidence preserved; remaining work not executed in this continuation.',
                     'actual': [{'rule': check['rule'], 'expected': check['expected'], 'actual': check['actual']} for check in supporting],
                     'evidence': 'completion-checks.json' if supporting else previous['evidence']})
    if len(rows) != 160 or len({row['number'] for row in rows}) != 160:
        raise RuntimeError('Exactly 160 independent requirements are required')
    counts = dict(collections.Counter(row['status'] for row in rows))
    (EVIDENCE / 'acceptance-160-final-completion.json').write_text(json.dumps({'counts': counts, 'rows': rows}, ensure_ascii=False, indent=2))
    lines = ['# Phase-seven final-completion implementation and evidence ledger', '',
             'Each row is one original acceptance requirement, not one assertion. Previous VERIFIED rows retain historical evidence; this is not a claim that the complete prior-phase suite was rerun.', '',
             f"**{counts['VERIFIED']} verified, {counts['PARTIAL']} partial, {counts['UNVERIFIED']} unverified = 160.**", '',
             '| # | Requirement / expected result | Previous | Current | Implementation | Test / actual evidence |',
             '|---:|---|---|---|---|---|']
    for row in rows:
        lines.append(f"| {row['number']} | {row['originalRequirement']} | {row['previousStatus']} | {row['status']} | {row['implementation']} | {row['test']} — {row['evidence']} |")
    (ROOT / 'docs/RIKAZ-PHASE-07-IMPLEMENTATION-LEDGER.md').write_text('\n'.join(lines) + '\n')
    print(json.dumps(counts))


if __name__ == '__main__':
    main()