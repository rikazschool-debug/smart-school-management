import copy,unittest
from catalog_states import CatalogStates,state_catalog,normalize
from policy import ReleaseError

def catalog():return {'objects':[{'kind':'table','identity':'public.test','hash':'first'}],'publications':[],'privileges':[],'default_privileges':[],'owners':[{'owner':'postgres','relations':1}]}
class CatalogStateTests(unittest.TestCase):
    def test_every_prefix_reconstructs_exact_objects_and_permissions(self):
        store=CatalogStates();original=catalog();store.append('a',['1'],original)
        changed=copy.deepcopy(original);changed['objects'][0]['hash']='new';changed['privileges']=[{'object':'public.test','grantee':'authenticated','privilege':'SELECT'}];store.append('b',['1','2'],changed)
        removed=copy.deepcopy(changed);removed['objects']=[];removed['privileges']=[];store.append('c',['1','2','3'],removed)
        proof={'states':store.states}
        for key,value in [('a',original),('b',changed),('c',removed)]:self.assertEqual(state_catalog(proof,key),normalize(value))
    def test_a_changed_delta_does_not_hide_schema_drift(self):
        store=CatalogStates();store.append('a',['1'],catalog());store.states['a']['delta']['objects']['set'][0]['hash']='tampered'
        with self.assertRaisesRegex(ReleaseError,'digest_mismatch'):state_catalog({'states':store.states},'a')
    def test_cycle_or_missing_parent_is_refused(self):
        for parent in ['missing','a']:
            store=CatalogStates();store.append('a',['1'],catalog());store.states['a']['parent']=parent
            with self.assertRaisesRegex(ReleaseError,'chain_invalid'):state_catalog({'states':store.states},'a')
    def test_identical_catalog_does_not_repeat_all_objects(self):
        store=CatalogStates();data=catalog();store.append('a',['1'],data);store.append('b',['1','2'],data)
        self.assertEqual(store.states['b']['delta'],{})
    def test_historical_full_catalog_artifact_is_still_readable(self):
        self.assertEqual(state_catalog({'states':{'a':{'catalog':catalog()}}},'a'),catalog())
