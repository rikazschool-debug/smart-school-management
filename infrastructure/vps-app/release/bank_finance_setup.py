"""Initialize synthetic acceptance only inside a closed QA database, preserving its marker."""
from policy import ReleaseError

SETUP_SQL="SET request.jwt.claim.sub='71000000-0000-0000-0000-000000000001';SELECT public._test_sandbox_register(id,'isolated-banking-stage2')FROM organizations;UPDATE bank_accounts SET is_synthetic=true;INSERT INTO private.bank_finance_test_scopes(org_id,school_id,account_id,enabled)SELECT org_id,school_id,id,true FROM bank_accounts;INSERT INTO private.bank_test_environment(id,ready)VALUES(true,true) ON CONFLICT(id) DO UPDATE SET ready=excluded.ready;"

def initialize_financial_acceptance(db):
    if not db.container.startswith('rk-release-qa-'):
        raise ReleaseError('financial_acceptance_requires_isolated_container')
    scope=db.json("""SELECT jsonb_build_object('closed',current_database()='postgres' AND session_user='qa_root' AND current_setting('listen_addresses')='' AND current_setting('cron.launch_active_jobs')='off','synthetic',NOT EXISTS(SELECT 1 FROM organizations WHERE id IN('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','916b6457-526a-48d0-b854-85547fb72305')))""")
    if scope!={'closed':True,'synthetic':True}:
        raise ReleaseError('financial_acceptance_requires_closed_synthetic_database')
    db.sql(SETUP_SQL)
