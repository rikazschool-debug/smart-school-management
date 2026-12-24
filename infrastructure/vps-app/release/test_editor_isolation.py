import pathlib,unittest
from policy import ReleaseError,TEXT_EDITOR_CLOUD_ONLY,migration_files,scope_text_editor,target_migrations

class EditorIsolation(unittest.TestCase):
    def setUp(self):
        self.items=migration_files(pathlib.Path(__file__).resolve().parents[3])
        self.pair=[m for m in self.items if m['version'] in TEXT_EDITOR_CLOUD_ONLY]
        self.assertEqual(len(self.pair),2)

    def test_only_the_two_editor_files_move(self):
        previous={m['version'] for m in target_migrations({'migrations':self.items},'vps')}
        scope_text_editor(self.items,set())
        for target in ('vps','cloud'):
            versions={m['version'] for m in target_migrations({'migrations':self.items},target)}
            if target=='vps':
                self.assertEqual(previous-versions,set(TEXT_EDITOR_CLOUD_ONLY))
                self.assertIn('20261224150000',versions)
            else:
                self.assertTrue(set(TEXT_EDITOR_CLOUD_ONLY)<=versions)
                self.assertNotIn('20261224150000',versions)

    def test_incomplete_frozen_or_modified_sources_stop(self):
        with self.assertRaises(ReleaseError):scope_text_editor(self.pair[:1],set())
        with self.assertRaises(ReleaseError):scope_text_editor(self.pair,{self.pair[0]['version']})
        self.pair[-1]['sha256']='0'*64
        with self.assertRaises(ReleaseError):scope_text_editor(self.pair,set())
        self.assertTrue(all('scope' not in item for item in self.pair))
