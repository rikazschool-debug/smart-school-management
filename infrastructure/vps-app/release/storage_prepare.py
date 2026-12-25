"""Create the two reviewed private buckets only; never mutate an existing bucket or object."""
import hashlib,json,re,subprocess
from policy import ReleaseError

LIMITS={'au-files':20971520,'org-logos':2097152}
MIMES={'au-files':{'application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},'org-logos':{'image/png','image/jpeg','image/webp','image/svg+xml'}}

# The public proxy deliberately blocks bucket administration. Execute only the
# fixed Storage API request inside the pinned container's loopback namespace.
STORAGE_IMAGE = 'supabase/storage-api@sha256:8526956cb462e9f7d392e9848ec77133b2769982ed614e9753cc687e8e4339a6'
_CLIENT = r"""
import {createHash} from 'node:crypto';
import {request} from 'node:http';
let input = '';
for await (const chunk of process.stdin) input += chunk;
const {fingerprint, method, body} = JSON.parse(input);
const key = process.env.SERVICE_KEY;
if (!key || createHash('sha256').update(key).digest('hex') !== fingerprint) process.exit(2);
const payload = body === null ? '' : JSON.stringify(body);
const req = request({
  hostname: '127.0.0.1', port: 5000, path: '/bucket', method, agent: false,
  signal: AbortSignal.timeout(10000),
  headers: {Authorization: 'Bearer '+key, apikey: key, 'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)}
}, res => {
  let data = '';
  res.setEncoding('utf8');
  res.on('data', chunk => {
    data += chunk;
    if (data.length > 1048576) process.exit(3);
  });
  res.on('end', () => {
    // node:http never follows redirects. No provider errors or headers leave the container.
    const status = res.statusCode;
    const body = status === 200 && method === 'GET' ? JSON.parse(data) : null;
    process.stdout.write(JSON.stringify({status,body}));
  });
});
req.on('error', () => process.exit(4));
req.end(payload);
"""


def bucket_transport(key, *, container='supabase-storage'):
    if not key or not (container == 'supabase-storage' or re.fullmatch(r'rk-storage-api-[a-f0-9]{12}', container)):
        raise ReleaseError('storage_target_or_credential_invalid')
    # Bind all calls to one immutable ID. A replacement cannot inherit this request.
    fmt = '{{.Id}} {{.Config.Image}} {{.State.Running}} {{.HostConfig.NetworkMode}}'
    try:
        info = subprocess.run(['docker','inspect','--type','container','--format',fmt,container],
                              capture_output=True,timeout=10,check=True).stdout.decode().strip()
        cid, image, running, network = info.split()
    except (ValueError, OSError, subprocess.SubprocessError):
        raise ReleaseError('storage_identity_unavailable') from None
    if (not re.fullmatch('[a-f0-9]{64}',cid) or image != STORAGE_IMAGE or running != 'true'
            or network in ('host','default','bridge') or
            (container == 'supabase-storage' and network != 'rikaz-supabase_default') or
            (container != 'supabase-storage' and not network.startswith('container:'))):
        raise ReleaseError('storage_identity_mismatch')
    fingerprint = hashlib.sha256(key.encode()).hexdigest()

    def call(route, method, body):
        if route != '/bucket' or method not in ('GET','POST') or (method == 'GET' and body is not None):
            raise ReleaseError('storage_operation_not_allowed')
        if method == 'POST':
            name = body.get('id') if isinstance(body,dict) else None
            if (not isinstance(name,str) or name not in LIMITS or body.get('name') != name
                    or set(body) != {'name','id','public','file_size_limit','allowed_mime_types'}
                    or body['public'] is not False or body['file_size_limit'] != LIMITS[name]
                    or set(body['allowed_mime_types']) != MIMES[name]):
                raise ReleaseError('storage_operation_not_allowed')
        message = json.dumps(dict(fingerprint=fingerprint,method=method,body=body)).encode()
        try:
            p = subprocess.run(['docker','exec','-i',cid,'node','--input-type=module','-e',_CLIENT],
                               input=message,capture_output=True,timeout=15,check=True)
            reply = json.loads(p.stdout)
        except (ValueError, OSError, subprocess.SubprocessError):
            raise ReleaseError('storage_private_request_failed') from None
        if not isinstance(reply,dict) or not isinstance(reply.get('status'),int) or 300 <= reply['status'] < 400:
            raise ReleaseError('storage_private_response_refused')
        return reply
    return call


def ensure_private_buckets(definitions,request,*,existing_ids=None):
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
    if existing_ids is not None and set(before) != set(existing_ids):
        raise ReleaseError('storage_bucket_inventory_mismatch')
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
