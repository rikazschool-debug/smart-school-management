"""Compare read-only tool manifests by stable object identity, never by OID or aggregate order."""
import json,re,sys
from pathlib import Path

def manifest(path):
 text=Path(path).read_text()
 functions=[dict(key=m[2],sha256=m[4],acl=m[0],config=m[1],security_definer=m[3]=='true') for m in re.findall(r'map\[acl:(.*?) config:(.*?) key:(.*?) security_definer:(true|false) sha256:([a-f0-9]{64})\]',text,re.S)]
 policies=[dict(key=m[0],sha256=m[1]) for m in re.findall(r'map\[key:(.*?) sha256:([a-f0-9]{64})\]',text,re.S)]
 if not functions or not policies:raise ValueError('Empty protected-definition inventory cannot prove equality')
 for rows in [functions,policies]:
  if len({r['key'] for r in rows})!=len(rows):raise ValueError('Ambiguous protected-definition identity')
 return {'functions':functions,'policies':policies}

if __name__=='__main__':
 before,after,out=sys.argv[1:];a,b=manifest(before),manifest(after);differences=[]
 for kind in ['functions','policies']:
  aa={r['key']:r for r in a[kind]};bb={r['key']:r for r in b[kind]}
  differences.extend({'kind':kind,'key':key} for key in sorted(aa.keys()|bb.keys()) if aa.get(key)!=bb.get(key))
 result={'scope':'same authorized test database before/after package-three changes; not a reconstruction of missing historical phase-two per-object evidence','functions':len(a['functions']),'policies':len(a['policies']),'differences':differences,'verified':not differences}
 Path(out).write_text(json.dumps(result,indent=2));Path(out).with_name('protected-definitions-after.json').write_text(json.dumps(b,indent=2));print('PROTECTED_DEFINITIONS',result['functions'],result['policies'],'SAME' if result['verified'] else 'DIFFERENT');sys.exit(0 if result['verified'] else 1)
