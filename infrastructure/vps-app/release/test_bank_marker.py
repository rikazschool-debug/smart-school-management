"""The marker must never target a live DB or open the financial test gate."""
import unittest
from bank_admin import isolated_closed_bank_marker
from policy import ReleaseError,sql_analysis

class FakeDatabase:
    def __init__(self,container):self.container=container;self.queries=[]
    def sql(self,query):self.queries.append(query)

class BankMarkerTests(unittest.TestCase):
    item={'version':'20261215081021','sha256':'f405f3364a3486eee07dcdb6dcb22f2ddaaf66f81ac575a30d11b32e96e54dcb'}
    def test_closed_marker_only_in_isolated_replay(self):
        db=FakeDatabase('rk-release-qa-test')
        isolated_closed_bank_marker(db,self.item)
        self.assertEqual(len(db.queries),1)
        self.assertIn("VALUES(true,false,'czoaudsfbinpkwqsmhrd')",db.queries[0])
        self.assertIn('WHERE ready',db.queries[0])
        self.assertIn("environment='production' AND enabled",db.queries[0])
        self.assertFalse(sql_analysis(db.queries[0])['blocked'])
    def test_live_and_changed_source_refused_before_sql(self):
        for container,item in [('supabase-db',self.item),('rk-release-qa-test',{**self.item,'sha256':'0'*64})]:
            db=FakeDatabase(container)
            with self.assertRaises(ReleaseError):isolated_closed_bank_marker(db,item)
            self.assertEqual(db.queries,[])