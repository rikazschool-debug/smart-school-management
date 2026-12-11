import copy,pathlib,unittest
from banking_paths import observed_empty_history_matches,legacy_registry_query
from policy import make_manifest
ROOT=pathlib.Path(__file__).resolve().parents[3]
class HistoricalCloudLedgerTests(unittest.TestCase):
    def test_only_two_exact_read_only_observations_are_recognized(self):
        m=make_manifest(ROOT,'1'*40)
        for rule in m['historical_cloud_ledger_observations']:
            row={'version':rule['version'],'name':None,'source_md5':None,'ledger_md5':None};item=next(x for x in m['migrations']if x['version']==row['version'])
            self.assertTrue(observed_empty_history_matches(m,'cloud',row,item))
            self.assertFalse(observed_empty_history_matches(m,'vps',row,item))
            for field in ['name','source_md5','ledger_md5']:
                changed={**row,field:'changed'};self.assertFalse(observed_empty_history_matches(m,'cloud',changed,item))
            self.assertFalse(observed_empty_history_matches(m,'cloud',row,{**item,'sha256':'0'*64}))
        self.assertFalse(observed_empty_history_matches(m,'cloud',{'version':'20261201000000'},{'sha256':'0'*64}))
    def test_required_registry_query_is_read_only_and_bounded(self):
        query=legacy_registry_query(ROOT,make_manifest(ROOT,'1'*40))
        self.assertTrue(query.startswith('SELECT '));self.assertIn('LEFT JOIN public.au_source_tables',query);self.assertLess(len(query),20000)
