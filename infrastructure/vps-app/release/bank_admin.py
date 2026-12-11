"""Rehearse the separately approved worker administration in a network-none QA DB only."""
def isolated_worker_role(db,root):
    from policy import ReleaseError,read_sql,digest
    if not db.container.startswith('rk-release-qa-'):raise ReleaseError('worker_admin_requires_isolated_rehearsal')
    source=read_sql(root/'ops/banking-vps/worker-role.sql')
    if digest(source)!='f114e99cab88a23db1f75a8831669f1c4205ef19d5b4e00fa6835895d3480f0b':raise ReleaseError('worker_administration_requires_separate_review')
    db.sql('BEGIN;'+source+'COMMIT;')
