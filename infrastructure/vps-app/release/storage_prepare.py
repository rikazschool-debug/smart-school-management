"""Create the two reviewed private buckets only; never mutate an existing bucket or object."""
import json
from policy import ReleaseError

LIMITS={'au-files':20971520,'org-logos':2097152}
MIMES={'au-files':{'application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},'org-logos':{'image/png','image/jpeg','image/webp','image/svg+xml'}}

def ensure_private_buckets(definitions,request):
    wanted={b['id']:b for b in definitions if b['id']in LIMITS}
    if set(wanted)!=set(LIMITS):raise ReleaseError('reviewed_private_bucket_definitions_missing')
    for name,b in wanted.items():
        if b.get('public')is not False or b.get('file_size_limit')!=LIMITS[name]or set(b.get('allowed_mime_types')or[])!=MIMES[name]:raise ReleaseError('reviewed_private_bucket_definition_changed')
    def listing():
        r=request('/bucket','GET',None)
        if r['status']!=200:raise ReleaseError('storage_bucket_inventory_failed')
        data=json.loads(r['body'])if isinstance(r['body'],str)else r['body']
        if not isinstance(data,list)or any(not isinstance(b,dict)or not isinstance(b.get('id'),str)for b in data):raise ReleaseError('storage_bucket_inventory_invalid')
        return {b['id']:b for b in data}
    def same(actual,expected):
        return actual.get('public')is False and actual.get('file_size_limit')==expected['file_size_limit']and set(actual.get('allowed_mime_types')or[])==set(expected['allowed_mime_types'])
    before=listing()
    # Check every existing target before the first create, so a conflict never causes partial preparation.
    if any(name in before and not same(before[name],b)for name,b in wanted.items()):raise ReleaseError('existing_private_bucket_metadata_conflict')
    created=[]
    for name,b in wanted.items():
        if name in before:continue
        r=request('/bucket','POST',{**b,'name':name})
        if r['status']in[200,201]:created.append(name)
        elif r['status']!=409:raise ReleaseError('private_bucket_create_failed_no_objects_removed')
        current=listing()
        if name not in current or not same(current[name],b):raise ReleaseError('private_bucket_create_verification_failed')
    after=listing()
    if any(after.get(name)!=b for name,b in before.items()):raise ReleaseError('preexisting_storage_bucket_changed')
    return {'passed':True,'created':created,'private_buckets_verified':sorted(wanted),'preexisting_buckets_unchanged':True,'objects_copied_or_deleted':0}
