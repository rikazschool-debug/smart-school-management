"""Lossless catalog deltas keep every migration prefix without retaining gigabytes of copies."""
from policy import ReleaseError,canonical,digest

FIELDS=('objects','publications','privileges','default_privileges','owners')

def row_key(field,row):
    return canonical([row['kind'],row['identity']])if field=='objects'else digest(canonical(row))

def normalize(catalog):
    if set(catalog)!=set(FIELDS):raise ReleaseError('catalog_fields_changed')
    return {field:sorted(catalog[field]or[],key=canonical)for field in FIELDS}

class CatalogStates:
    def __init__(self):self.states={};self.previous=None;self.rows={field:{}for field in FIELDS}
    def append(self,key,versions,catalog):
        if key in self.states:raise ReleaseError('duplicate_catalog_state')
        current=normalize(catalog);delta={};next_rows={}
        for field in FIELDS:
            rows={row_key(field,row):row for row in current[field]}
            if len(rows)!=len(current[field]):raise ReleaseError('duplicate_catalog_row')
            previous=self.rows[field]
            deleted=sorted(set(previous)-set(rows));changed=[row for k,row in rows.items()if previous.get(k)!=row]
            if deleted or changed:delta[field]={'delete':deleted,'set':changed}
            next_rows[field]=rows
        self.states[key]={'versions':list(versions),'parent':self.previous,'delta':delta,'catalog_sha256':digest(canonical(current))}
        self.previous=key;self.rows=next_rows

def state_catalog(proof,key):
    states=proof['states']
    if key not in states:raise ReleaseError('catalog_state_missing')
    if 'catalog'in states[key]:return states[key]['catalog'] # reviewed historical format
    chain=[];seen=set();cursor=key
    while cursor is not None:
        if cursor in seen or cursor not in states or len(chain)>3000:raise ReleaseError('catalog_state_chain_invalid')
        seen.add(cursor);state=states[cursor];chain.append(state);cursor=state['parent']
    rows={field:{}for field in FIELDS}
    for state in reversed(chain):
        for field,change in state['delta'].items():
            if field not in FIELDS or set(change)!={'delete','set'}:raise ReleaseError('catalog_delta_invalid')
            for k in change['delete']:
                if k not in rows[field]:raise ReleaseError('catalog_delta_delete_missing')
                del rows[field][k]
            for row in change['set']:rows[field][row_key(field,row)]=row
    result={field:sorted(rows[field].values(),key=canonical)for field in FIELDS}
    if digest(canonical(result))!=states[key]['catalog_sha256']:raise ReleaseError('catalog_state_digest_mismatch')
    return result
