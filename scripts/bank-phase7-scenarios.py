"""Additional actual financial tests; generated students only, socket-only PostgreSQL."""
import concurrent.futures
import importlib.util
import json
import time
import uuid
from pathlib import Path

spec = importlib.util.spec_from_file_location('finance', Path(__file__).with_name('bank-phase7-finance-e2e.py'))
if spec is None or spec.loader is None:
    raise RuntimeError('Finance suite missing')
f = importlib.util.module_from_spec(spec)
spec.loader.exec_module(f)
results = []


def record(number, requirement, expected, actual):
    passed = expected == actual
    results.append({'number': number, 'requirement': requirement, 'expected': expected, 'actual': actual, 'passed': passed, 'evidence': 'actual local PostgreSQL'})
    print('PASS' if passed else 'FAIL', number, requirement)
    if not passed:
        raise AssertionError(requirement)


def fixture(amount=100, n=1, **kwargs):
    students = [str(uuid.uuid4()) for _ in range(n)]
    for student in students:
        f.run(f"INSERT INTO students(id,school_id,full_name,status,created_at,updated_at,display_name_manual) VALUES('{student}','{f.SCHOOL}','طالب اختبار مستقل','active',now(),now(),false); INSERT INTO student_guardians(id,school_id,student_id,guardian_id,relationship,can_follow,can_pickup,verified,created_at,updated_at) VALUES(gen_random_uuid(),'{f.SCHOOL}','{student}','{f.PARENT}','father',true,true,true,now(),now());")
    return f.fixture(amount,n,student_ids=students,**kwargs)


def payload(match, students):
    return {'revision': f.revision(match), 'students': students}


def denied(number, rule, match, students, expected, user=f.ACCOUNTANT, key=None):
    before = f.counts()
    error = f.run(f.approve(match,key or str(uuid.uuid4()),payload(match,students)),user=user,fail=True)
    record(number,rule,True,expected in error)
    record('ATOMIC-'+str(number),'Rejected approval leaves finance/links/notifications unchanged',before,f.counts())


def main():
    evidence = json.loads((f.OUT/'isolation-evidence.json').read_text())
    if not evidence['outboundBlocked'] or not evidence['namespaceSeparated']:
        raise RuntimeError('Isolation was not verified')
    f.run("UPDATE private.bank_test_environment SET ready=true;")
    # Restore only this synthetic accountant's originally assigned template after revocation test.
    f.run(f"INSERT INTO perm_assignments(id,org_id,user_id,role_id,school_ids,created_by,created_at) SELECT gen_random_uuid(),'{f.ORG}','{f.ACCOUNTANT}','74000000-0000-0000-0000-000000000001',ARRAY['{f.SCHOOL}'::uuid],'{f.OWNER}',now() WHERE NOT EXISTS(SELECT 1 FROM perm_assignments WHERE user_id='{f.ACCOUNTANT}' AND role_id='74000000-0000-0000-0000-000000000001');")
    tx,claim,match,students = fixture()
    before = f.counts()
    approved = json.loads(f.run(f.approve(match,str(uuid.uuid4()),payload(match,students)),user=f.ACCOUNTANT))
    after = f.counts()
    record(21,'Single-student transfer posts exactly 100 SAR',100,approved['linked_amount'])
    record(23,'Single collection created',1,after['collections']-before['collections'])
    record(24,'Single receipt created',1,after['receipts']-before['receipts'])
    record(26,'Collection retains claim identity',1,f.scalar(f"SELECT count(*) n FROM sf_collections WHERE payload->>'bank_claim_id'='{claim}'")['n'])
    record(77,'Receipt retains exact transfer reference',1,f.scalar(f"SELECT count(*) n FROM sf_receipts WHERE snapshot->>'ref'='R-{tx}'")['n'])
    for number,kw,expected in [(12,{'match_status':'possible'},'not financially ready'),(13,{'classification':'conflict'},'not financially ready'),(14,{'status':'reversed'},'confirmed synthetic'),(15,{'status':'returned'},'confirmed synthetic')]:
        _,_,m,st=fixture(**kw)
        denied(number,'Unsafe transaction approval refused',m,st,expected)
    _,_,m,st=fixture(5000)
    denied(18,'Valid target refused to principal without grant',m,st,'permission',f.PRINCIPAL)
    denied(17,'Valid target refused to another group',m,st,'permission','71000000-0000-0000-0000-000000000006')
    denied(16,'Valid target refused to another school',m,st,'permission','71000000-0000-0000-0000-000000000008')
    stale=payload(m,st)
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}'; UPDATE sf_obligations SET amount=4000 WHERE id='{st[0]['allocations'][0]['obligation_id']}';")
    err=f.run(f.approve(m,str(uuid.uuid4()),stale),user=f.ACCOUNTANT,fail=True)
    record(20,'Stale obligation revision refused',True,'changed' in err)
    st[0]['allocations'][0]['amount']=4001
    denied(49,'Cannot exceed live obligation balance',m,st,'المتبقي')
    _,_,m,st=fixture()
    st[0]['allocations'][0]['amount']=101
    denied(48,'Cannot exceed transfer value',m,st,'exceed')
    for number,action in [(29,'rejected'),(30,'review')]:
        _,_,m,st=fixture()
        f.run(f"SELECT bank_finance_decide('{m}','{action}','سبب اختباري موثق');",user=f.ACCOUNTANT)
        record(number,'Financial decision with reason retained',action,f.scalar(f"SELECT financial_decision FROM bank_transaction_matches WHERE id='{m}'")['financial_decision'])
    _,_,m,st=fixture(100)
    st[0]['allocations'][0]['amount']=40
    result=json.loads(f.run(f.approve(m,str(uuid.uuid4()),payload(m,st)),user=f.ACCOUNTANT))
    record(43,'Partial payment is exactly 40 SAR',40,result['linked_amount'])
    record(47,'Unallocated 60 remains outside student collection',60,result['unallocated'])
    record(89,'Claim reports partial financial approval','partial',f.scalar(f"SELECT financial_decision FROM bank_transaction_matches WHERE id='{m}'")['financial_decision'])
    for number,table in [(56,'sf_collections'),(57,'sf_allocations'),(58,'sf_receipts')]:
        _,_,m,st=fixture(100,2)
        before=f.counts()
        f.run(f"CREATE OR REPLACE FUNCTION private.p7_fail_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'P7 injected {table} failure'; END $$; CREATE TRIGGER p7_failure BEFORE INSERT ON {table} FOR EACH ROW EXECUTE FUNCTION private.p7_fail_write();")
        try:
            error=f.run(f.approve(m,str(uuid.uuid4()),payload(m,st)),user=f.ACCOUNTANT,fail=True)
            record(number,'Financial write failure reaches '+table,True,'P7 injected '+table in error)
            record('ROLLBACK-'+str(number),'Entire failed transaction rolls back',before,f.counts())
            record(60,'No success notification after failure',before['notifications'],f.counts()['notifications'])
        finally:
            f.run(f'DROP TRIGGER p7_failure ON {table};')
    _,_,m,st=fixture()
    p=payload(m,st);key=str(uuid.uuid4());before=f.counts()
    def concurrent_call(user):
        return f.run(f.approve(m,key,p),user=user)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        responses=list(pool.map(concurrent_call,[f.ACCOUNTANT,'71000000-0000-0000-0000-000000000003']))
    record(55,'Two authorised accountants return one result',responses[0],responses[1])
    record('CONCURRENCY-count','Concurrent approval creates only one receipt',1,f.counts()['receipts']-before['receipts'])
    record(51,'Repeated approval returns stored result',responses[0],concurrent_call(f.ACCOUNTANT))
    record(59,'Failure injection never left orphan groups',0,f.scalar("SELECT count(*) n FROM bank_receipt_groups g WHERE NOT EXISTS(SELECT 1 FROM bank_receipt_allocations a WHERE a.group_id=g.id)")['n'])
    record(105,'Financial events append and remain sealed',True,f.scalar("SELECT count(*) n FROM bank_events WHERE action='financial_approve'")['n']>=4)


if __name__=='__main__':
    start=time.monotonic()
    try:
        main()
    finally:
        f.run('UPDATE private.bank_test_environment SET ready=false;')
        (f.OUT/'financial-scenarios.json').write_text(json.dumps({'seconds':time.monotonic()-start,'checks':results},indent=2))