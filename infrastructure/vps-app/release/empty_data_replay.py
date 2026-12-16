"""Keep historical test-data reconciliation out of an EMPTY network-none schema replay.
The live migration and its original ledger bytes are never rewritten.
"""
import re
from policy import ReleaseError,digest,migration_transaction

PINNED={
 '20261215095905':('afc6ffb61eb561a567b419ade26f4076349330b3148a9b001e4201690bcc9248','reconcile'),
 '20261216082553':('cae17ecc3ca8412531943375ca7a36a7a76adf9faec63a650fce8bfc92e8ef9c','cleanup'),
 '20261216083317':('fbb537fde0cc590a22f9d978fb2985ac95d330d76412490f7a4ca9a474cdb06c','setup'),
 '20261216084142':('22b20a475ac6aaae4ce879250edb873bfe4f618d502559034bd730ba76a0b5a1','verified_setup'),
 '20261216084649':('afb76826b8129eeade5c566bc0aa7781332f27b4a9495b5802a7a85a8a2408fb','fictional_setup'),
 '20261216085254':('2fe1033c53f68abd83a7c9918bfdcedd34bc3c0478142ff0e2bb2ebf77d6f1dd','synthetic_placements'),
 '20261216085537':('eb5e610a06c355da7d55b5804a9c95063367fafc7d993931d5e212dc09a875b5','synthetic_academic_plan'),
 '20261216085718':('06c16e40d21b51f9adf8a3728c58f0d7ac6cb5f8d1f3122290e2e6d7b07714fa','start_verified_generation'),
 '20261216090011':('2e26202ac1e8cb90e4631bc8725aafeec17701f562da17a91c7f50c383b36de5','apply_verified_solver'),
}

def isolated_data_transaction(db,item,source,versions):
    pin=PINNED.get(item['version'])
    if pin is None:return None
    if not db.container.startswith('rk-release-qa-'):
        raise ReleaseError('empty_data_overlay_requires_isolated_replay')
    if digest(source)!=pin[0] or item['sha256']!=pin[0]:
        raise ReleaseError('empty_data_overlay_source_changed')
    scope=db.json("""SELECT jsonb_build_object(
      'closed',current_database()='postgres' AND current_setting('cron.launch_active_jobs')='off' AND current_setting('listen_addresses')='',
      'empty',NOT EXISTS(SELECT 1 FROM schools) AND NOT EXISTS(SELECT 1 FROM students)
        AND NOT EXISTS(SELECT 1 FROM wf_connections) AND NOT EXISTS(SELECT 1 FROM wf_operations))""")
    if scope!={'closed':True,'empty':True}:
        raise ReleaseError('empty_data_overlay_requires_empty_closed_database')
    tag=re.escape('$'+pin[1]+'$')
    blocks=re.findall(r'\bDO\s+'+tag+r'.*?'+tag+r'\s*;',source,re.S|re.I)
    if len(blocks)!=1:raise ReleaseError('empty_data_overlay_block_changed')
    transaction=migration_transaction(item,source,versions)
    # Exactly one execution copy and one ORIGINAL ledger copy. Replace execution only.
    if transaction.count(blocks[0])!=2:raise ReleaseError('empty_data_overlay_ledger_boundary_changed')
    return transaction.replace(blocks[0],'-- Pinned historical test-data block omitted in empty isolated replay only.\n',1)