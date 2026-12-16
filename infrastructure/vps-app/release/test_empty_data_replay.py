import pathlib,unittest
from empty_data_replay import PINNED,isolated_data_transaction
from policy import ReleaseError,read_sql

ROOT=pathlib.Path(__file__).resolve().parents[3]
class DB:
    def __init__(self,container='rk-release-qa-test',empty=True):self.container=container;self.empty=empty;self.reads=[]
    def json(self,q):self.reads.append(q);return {'closed':True,'empty':self.empty}

class EmptyDataReplayTests(unittest.TestCase):
    def item(self,version):
        path=next((ROOT/'supabase/migrations').glob(version+'*'))
        return {'version':version,'name':path.stem.split('_',1)[1],'sha256':PINNED[version][0]},read_sql(path)
    def test_all_pinned_data_blocks_keep_original_ledger_and_schema(self):
        for version in PINNED:
            with self.subTest(version=version):
                item,source=self.item(version);db=DB();tx=isolated_data_transaction(db,item,source,[])
                self.assertIn(source,tx) # Exact original migration remains in ledger.
                self.assertEqual(tx.count('DO $'+PINNED[version][1]+'$'),1)
                self.assertIn('INSERT INTO supabase_migrations.schema_migrations',tx)
                if version=='20261215095905':self.assertEqual(tx.count('CREATE OR REPLACE FUNCTION public.wf_operations_list'),2)
                self.assertEqual(len(db.reads),1)
    def test_live_database_is_refused_before_any_read(self):
        item,source=self.item('20261215095905');db=DB('supabase-db')
        with self.assertRaisesRegex(ReleaseError,'requires_isolated'):isolated_data_transaction(db,item,source,[])
        self.assertEqual(db.reads,[])
    def test_any_existing_business_data_is_refused(self):
        item,source=self.item('20261215095905')
        with self.assertRaisesRegex(ReleaseError,'requires_empty_closed'):isolated_data_transaction(DB(empty=False),item,source,[])
    def test_changed_migration_or_manifest_hash_is_refused(self):
        item,source=self.item('20261215095905')
        for changed,body in [(item,source+'\n'),({**item,'sha256':'0'*64},source)]:
            db=DB()
            with self.assertRaisesRegex(ReleaseError,'source_changed'):isolated_data_transaction(db,changed,body,[])
            self.assertEqual(db.reads,[])
    def test_unlisted_migrations_are_not_modified(self):
        db=DB();self.assertIsNone(isolated_data_transaction(db,{'version':'unlisted'},'SELECT 1;',[]));self.assertEqual(db.reads,[])