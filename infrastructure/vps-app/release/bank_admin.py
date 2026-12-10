"""Rehearse the separately approved worker administration in a network-none QA DB only."""
def isolated_worker_role(db,root):
    from policy import ReleaseError,read_sql
    if not db.container.startswith('rk-release-qa-'):raise ReleaseError('worker_admin_requires_isolated_rehearsal')
    db.sql('BEGIN;'+read_sql(root/'ops/banking-vps/worker-role.sql')+'COMMIT;')
