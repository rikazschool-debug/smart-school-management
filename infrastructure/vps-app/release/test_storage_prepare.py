import copy,json,pathlib,unittest
from policy import ReleaseError
from storage_prepare import ensure_private_buckets

class StoragePreparationTests(unittest.TestCase):
    def setUp(self):
        self.definitions=json.loads((pathlib.Path(__file__).resolve().parents[1]/'storage-buckets.json').read_text());self.rows={b['id']:copy.deepcopy(b)for b in self.definitions[:6]};self.calls=[]
    def request(self,path,method,body):
        self.calls.append((path,method));self.assertEqual(path,'/bucket')
        if method=='GET':return {'status':200,'body':list(copy.deepcopy(self.rows).values())}
        self.assertEqual(method,'POST');self.assertIn(body['id'],['au-files','org-logos']);self.rows[body['id']]=copy.deepcopy(body);return {'status':201,'body':{}}
    def test_create_once_preserves_all_existing_metadata(self):
        before=copy.deepcopy(self.rows);r=ensure_private_buckets(self.definitions,self.request);self.assertEqual(r['created'],['au-files','org-logos']);self.assertEqual({k:self.rows[k]for k in before},before);self.assertEqual(ensure_private_buckets(self.definitions,self.request)['created'],[]);self.assertEqual(sum(m=='POST'for _,m in self.calls),2)
    def test_existing_metadata_conflict_blocks_before_any_creation(self):
        self.rows['org-logos']={**self.definitions[-1],'public':True}
        with self.assertRaisesRegex(ReleaseError,'metadata_conflict'):ensure_private_buckets(self.definitions,self.request)
        self.assertNotIn(('/bucket','POST'),self.calls)
    def test_unreviewed_public_or_size_changes_refused(self):
        for key,value in [('public',True),('file_size_limit',999999999)]:
            d=copy.deepcopy(self.definitions);d[-1][key]=value
            with self.assertRaisesRegex(ReleaseError,'definition_changed'):ensure_private_buckets(d,self.request)
        self.assertEqual(self.calls,[])
    def test_inventory_failure_never_writes(self):
        with self.assertRaisesRegex(ReleaseError,'inventory_failed'):ensure_private_buckets(self.definitions,lambda *args:{'status':403,'body':None})
