import copy,json,pathlib,tempfile,unittest
from policy import ReleaseError,compare_catalog,preserved_vps_runtime,canonical

class PreservedRuntimeTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name);self.path=self.root/'infrastructure/vps-app/preserved-vps-runtime.json';self.path.parent.mkdir(parents=True)
        self.before={'kind':'function','identity':'public.chat()','hash':'1'*32};self.after={**self.before,'hash':'2'*32};self.extra={'kind':'relation','identity':'public.push_tokens','hash':'3'*32}
        self.grant={'object':'public.push_tokens','grantee':'push_worker','grantor':'postgres','grantable':False,'privilege':'SELECT'}
        self.boundary={'format':1,'source_revision':'a'*40,'restore_roles':['push_worker'],'added_objects':[self.extra],'changed_objects':[{'before':self.before,'after':self.after}],'added_privileges':[self.grant]}
        self.expected={'objects':[self.before],'privileges':[]};self.actual={'objects':[self.after,self.extra],'privileges':[self.grant]};self.save()
    def tearDown(self):self.tmp.cleanup()
    def save(self):self.path.write_text(canonical(self.boundary))
    def test_only_exact_reviewed_state_is_preserved(self):compare_catalog(self.expected,self.actual,preserved_vps_runtime(self.root))
    def test_cloud_comparison_remains_strict(self):
        with self.assertRaisesRegex(ReleaseError,'schema_drift'):compare_catalog(self.expected,self.actual)
    def test_changed_live_integration_is_not_ignored(self):
        self.actual['objects'][1]={**self.extra,'hash':'4'*32}
        with self.assertRaisesRegex(ReleaseError,'schema_drift'):compare_catalog(self.expected,self.actual,self.boundary)
    def test_unknown_live_object_is_not_ignored(self):
        self.actual['objects'].append({'kind':'relation','identity':'public.unknown','hash':'5'*32})
        with self.assertRaisesRegex(ReleaseError,'schema_drift'):compare_catalog(self.expected,self.actual,self.boundary)
    def test_a_new_source_edit_to_a_preserved_function_requires_review(self):
        self.expected['objects'][0]={**self.before,'hash':'6'*32}
        with self.assertRaisesRegex(ReleaseError,'source_changed'):compare_catalog(self.expected,self.actual,self.boundary)
    def test_a_new_source_object_cannot_be_shadowed(self):
        self.expected['objects'].append(self.extra)
        with self.assertRaisesRegex(ReleaseError,'source_collision'):compare_catalog(self.expected,self.actual,self.boundary)
    def test_wider_live_privileges_are_not_ignored(self):
        self.actual['privileges'].append({**self.grant,'privilege':'UPDATE'})
        with self.assertRaisesRegex(ReleaseError,'schema_drift'):compare_catalog(self.expected,self.actual,self.boundary)
    def test_same_source_privilege_requires_review_instead_of_duplicate(self):
        self.expected['privileges'].append(self.grant)
        with self.assertRaisesRegex(ReleaseError,'privilege_collision'):compare_catalog(self.expected,self.actual,self.boundary)
    def test_restore_manifest_never_accepts_credentials_or_role_attributes(self):
        self.boundary['password']='must-not-exist';self.save()
        with self.assertRaisesRegex(ReleaseError,'format_invalid'):preserved_vps_runtime(self.root)
    def test_restore_role_name_is_not_executable_sql(self):
        self.boundary['restore_roles']=['role;DROP ROLE postgres'];self.save()
        with self.assertRaisesRegex(ReleaseError,'role_invalid'):preserved_vps_runtime(self.root)
    def test_duplicate_object_fingerprints_are_rejected(self):
        self.boundary['added_objects']*=2;self.save()
        with self.assertRaisesRegex(ReleaseError,'duplicate_object'):preserved_vps_runtime(self.root)

if __name__=='__main__':unittest.main()
