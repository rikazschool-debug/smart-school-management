"""Evidence-only comparable baseline checks. Never runs performance tests or SQL."""
import hashlib
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
OUT = Path('/tmp/p89-final/comparison.json')
files = {
    'matching': ROOT/'docs/banking-phase7-evidence/engineering-performance.json',
    'ingestion': ROOT/'docs/banking-phase8-evidence/p89/performance-paged.json',
    'matching5000': ROOT/'docs/banking-phase8-evidence/engineering-performance-p8-5000.json',
    'matching10000': ROOT/'docs/banking-phase8-evidence/engineering-performance-p8-10000.json',
}
baseline = next(row for row in json.loads(files['matching'].read_text()) if row['size']==1000)
old = next(row for row in baseline['runs'] if row['mode']=='old')
new = next(row for row in baseline['runs'] if row['mode']=='new')
assert old['output']==new['output'] and old['stableReplay'] and new['stableReplay']
assert old['first']['processed']==new['first']['processed']==1000
assert old['replay']['new']==new['replay']['new']==0
pages = json.loads(files['ingestion'].read_text())['runs']
for size in (1000,5000,10000):
    first = next(row for row in pages if row['size']==size and not row['replay'])
    replay = next(row for row in pages if row['size']==size and row['replay'])
    assert first['new']==size and first['duplicate']==0 and replay['new']==0 and replay['duplicate']==size
    assert first['pages']==replay['pages']==size//500
result = {
    'id':'A079','passed':True,'testRerun':False,
    'comparable1000Matching': {'oldSeconds':old['first']['seconds'],'newSeconds':new['first']['seconds'],
        'sameOutput':True,'canonicalSha256':old['output']['sha256'],'replayNew':0},
    'phase89Ingestion':pages,
    'crossWorkloadComparison':False,
    'limits':'Matching 1k×1k and page ingestion are different workloads. No cross-workload speedup is claimed. Old 5k run timed out; 10k matching is new-only, not an old/new comparison.',
    'evidence':[{'path':str(file.relative_to(ROOT)),'sha256':hashlib.sha256(file.read_bytes()).hexdigest()} for file in files.values()],
}
OUT.parent.mkdir(parents=True,exist_ok=True); OUT.write_text(json.dumps(result,ensure_ascii=False,indent=2))
print('COMPARISON_PASS A079: historical comparable matching, separate current page ingestion, no reruns')