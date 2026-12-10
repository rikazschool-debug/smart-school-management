"""Compare authoritative matching output under varied synthetic identity factors."""
import importlib.util
import json
from pathlib import Path
import subprocess
import time

spec = importlib.util.spec_from_file_location('performance', Path(__file__).with_name('bank-phase7-performance.py'))
if spec is None or spec.loader is None:
    raise RuntimeError('Performance comparison missing')
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)
checks = []


def main():
    for threshold in (35, 40, 90):
        outputs = []
        for mode in ('old', 'new'):
            database = f'p7_accuracy_{threshold}_{mode}_{time.time_ns()}'
            subprocess.run(['createdb', '-h', p.r.SOCKET, '-p', p.r.PORT, '-U', 'nobody', '-T', 'p7_recovered', database], check=True, capture_output=True)
            p.r.execute(f"""SET request.jwt.claim.sub='{p.OWNER}'; SET rikaz.bank_claim_rpc='on';
              UPDATE bank_match_settings SET strong_min=greatest(strong_min,{threshold}+10), possible_min=greatest(possible_min,{threshold}+5), weak_min={threshold};
              INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,request_key,transfer_date,amount,claimed_ref,payer_name,sender_bank,payer_account_hash,status,claim_no)
              SELECT md5('accuracy-claim-'||i)::uuid,'{p.PARENT}','{p.SCHOOL}','{p.ACCOUNT}',md5('accuracy-key-'||i)::uuid,
                '2026-12-09'::date-(i%3),CASE WHEN i%4=0 THEN 120 ELSE 100 END,
                CASE WHEN i%5=0 THEN null ELSE 'MATCH-'||i END,
                CASE WHEN i%3=0 THEN 'اسم مختلف' ELSE 'اسم المحول الاصطناعي' END,
                CASE WHEN i%2=0 THEN 'بنك المحول الاصطناعي' ELSE null END,
                CASE WHEN i%4=0 THEN decode('0123456789abcdef','hex') ELSE null END,'submitted','ACCURACY-'||i
                FROM generate_series(0,15) i;
              INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,payer_name,payer_account_hash,raw,extra_refs)
              SELECT md5('accuracy-txn-'||i)::uuid,'{p.ACCOUNT}','in','mock','SAR','ACCURACY-T-'||i,
                CASE WHEN i%2=0 THEN 'MATCH-'||i ELSE 'UNMATCHED-'||i END,100,'2026-12-09',
                CASE WHEN i%3=0 THEN 'اسم مختلف' ELSE 'اسم المحول الاصطناعي' END,
                CASE WHEN i%4=0 THEN decode('0123456789abcdef','hex') ELSE null END,
                CASE WHEN i%2=0 THEN jsonb_build_object('sender_bank','بنك المحول الاصطناعي') ELSE '{{}}'::jsonb END,
                CASE WHEN i%3=0 THEN jsonb_build_array('MATCH-'||i) ELSE '[]'::jsonb END
                FROM generate_series(0,15) i;
              ANALYZE bank_transactions; ANALYZE bank_transfer_claims;""", database)
            if mode == 'new':
                for name in ('banking-phase7-performance-availability.sql', 'banking-phase7-performance-bound.sql'):
                    definition = (p.ROOT / 'db' / name).read_text().replace("current_database()<>'p7_synthetic'", f"current_database()<>'{database}'")
                    p.r.execute(definition, database)
            first = p.engine(database)
            before = p.output(database)
            replay = p.engine(database)
            after = p.output(database)
            if first['processed'] != 16 or before != after or replay['new'] != 0:
                raise AssertionError('Accuracy fixture was incomplete or unstable')
            outputs.append(before)
            p.r.execute('UPDATE private.bank_test_environment SET ready=false; UPDATE organizations SET is_active=false; UPDATE schools SET is_active=false;', database)
        passed = outputs[0] == outputs[1]
        checks.append({'weakMin': threshold, 'cases': 16, 'old': outputs[0], 'new': outputs[1], 'passed': passed, 'stableReplay': True})
        if not passed:
            raise AssertionError('Conservative candidate bound changed matching output')
        print('PASS mixed references, extra references, payer hashes, sender banks, names, dates and amounts at threshold', threshold)


if __name__ == '__main__':
    try:
        main()
    finally:
        (p.OUT / 'performance-accuracy.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2))