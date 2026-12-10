"""Phase 8.1: two optimized engine runs started at the same time on one synthetic
1000x1000 fixture must produce exactly the sequential canonical output (no duplicates)."""
import importlib.util, json, subprocess, sys, threading, time
from pathlib import Path
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('perf', HERE / 'bank-phase7-performance.py')
p = importlib.util.module_from_spec(spec); spec.loader.exec_module(p)
r = p.r
REFERENCE = json.loads((HERE.parent / 'docs/banking-phase7-evidence/engineering-performance.json').read_text())
EXPECTED = next(e for e in REFERENCE if e['size'] == 1000)['runs'][1]['output']
DB = 'p8_concurrency_1000'

def main():
    if r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{DB}';", 'postgres').stdout.strip() == '1':
        r.execute(f'ALTER DATABASE {DB} RENAME TO {DB}_attempt_{time.time_ns()};', 'postgres')
    subprocess.run(['createdb', '-h', r.SOCKET, '-p', r.PORT, '-U', 'nobody', '-T', 'p7_recovered', DB], check=True, capture_output=True)
    size = 1000
    r.execute(f"""SET request.jwt.claim.sub='{p.OWNER}'; SET rikaz.bank_claim_rpc='on';
      INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,request_key,transfer_date,amount,claimed_ref,payer_name,status,claim_no)
       SELECT md5('claim-'||i)::uuid,'{p.PARENT}','{p.SCHOOL}','{p.ACCOUNT}',md5('key-'||i)::uuid,'2026-12-09',100,'PERF-'||(i/2),'محول الأداء','submitted','P7-PERF-'||i FROM generate_series(0,{size-1}) i;
      INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,payer_name)
       SELECT md5('txn-'||i)::uuid,'{p.ACCOUNT}','in','mock','SAR','P7-PERF-'||i,'PERF-'||(i/2),100,'2026-12-09','محول الأداء' FROM generate_series(0,{size-1}) i;
      ANALYZE bank_transactions; ANALYZE bank_transfer_claims;""", DB)
    for artifact in ('banking-phase7-performance-availability.sql', 'banking-phase7-performance-bound.sql'):
        r.execute((p.ROOT / 'db' / artifact).read_text().replace("current_database()<>'p7_synthetic'", f"current_database()<>'{DB}'"), DB)
    results, errors = [], []
    def worker():
        try: results.append(p.engine(DB))
        except Exception as exc: errors.append(str(exc)[:500])
    threads = [threading.Thread(target=worker) for _ in range(2)]
    start = time.monotonic(); [t.start() for t in threads]; [t.join() for t in threads]
    out = p.output(DB)
    dupes = r.execute("SELECT count(*) FROM (SELECT transaction_id,claim_id FROM bank_transaction_matches GROUP BY 1,2 HAVING count(*)>1) d;", DB).stdout.strip()
    evidence = {'workers': 2, 'seconds': time.monotonic() - start, 'runs': results, 'errors': errors, 'output': out, 'expected': EXPECTED,
                'equalToSequential': out == EXPECTED, 'duplicatePairs': int(dupes.splitlines()[-1])}
    evidence['passed'] = evidence['equalToSequential'] and evidence['duplicatePairs'] == 0
    r.execute('UPDATE private.bank_test_environment SET ready=false; UPDATE organizations SET is_active=false; UPDATE schools SET is_active=false;', DB)
    (p.OUT / 'concurrency-checks.json').write_text(json.dumps(evidence, indent=2, ensure_ascii=False))
    print(json.dumps({k: evidence[k] for k in ('seconds', 'errors', 'equalToSequential', 'duplicatePairs', 'passed')}))
    if not evidence['passed']: raise AssertionError('Concurrent engine runs diverged or duplicated matches')

if __name__ == '__main__': main()
