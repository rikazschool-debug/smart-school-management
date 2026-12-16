"""Rehearse the separately approved worker administration in a network-none QA DB only."""
def isolated_worker_role(db,root):
    from policy import ReleaseError,read_sql,digest
    if not db.container.startswith('rk-release-qa-'):raise ReleaseError('worker_admin_requires_isolated_rehearsal')
    source=read_sql(root/'ops/banking-vps/worker-role.sql')
    if digest(source)!='f114e99cab88a23db1f75a8831669f1c4205ef19d5b4e00fa6835895d3480f0b':raise ReleaseError('worker_administration_requires_separate_review')
    db.sql('BEGIN;'+source+'COMMIT;')

def isolated_closed_bank_marker(db,item):
    """Model test-install identity in QA only, without enabling financial execution."""
    from policy import ReleaseError
    if not db.container.startswith('rk-release-qa-'):
        raise ReleaseError('bank_marker_requires_isolated_rehearsal')
    if item.get('version')!='20261215081021' or item.get('sha256')!='f405f3364a3486eee07dcdb6dcb22f2ddaaf66f81ac575a30d11b32e96e54dcb':
        raise ReleaseError('bank_marker_source_changed')
    db.sql("""DO $qa_marker$ BEGIN
      IF current_database()<>'postgres' OR to_regclass('private.bank_test_environment') IS NULL
        OR EXISTS(SELECT 1 FROM private.bank_test_environment WHERE ready)
        OR EXISTS(SELECT 1 FROM public.bank_connections WHERE environment='production' AND enabled)
      THEN RAISE EXCEPTION 'Closed isolated bank marker required'; END IF;
      INSERT INTO private.bank_test_environment(id,ready,project_ref)
        VALUES(true,false,'czoaudsfbinpkwqsmhrd') ON CONFLICT(id) DO NOTHING;
    END $qa_marker$;""")
