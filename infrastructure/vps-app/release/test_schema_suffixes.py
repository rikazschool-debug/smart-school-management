"""An immutable cloud operation cannot be smuggled into the VPS schema stream."""
import copy,json,pathlib,tempfile,unittest
from unittest.mock import patch
from policy import (REVIEWED_SCHEMA_SUFFIXES,ReleaseError,canonical,digest,make_manifest,normalized_ast,
                    migration_files,operational_cloud_overlays,read_sql,target_migrations)

ROOT=pathlib.Path(__file__).resolve().parents[3]
class SchemaSuffixTests(unittest.TestCase):
    def test_notify_parser_offsets_do_not_hide_channel_or_payload_changes(self):
        from pglast import parser
        def ast(sql):return normalized_ast(json.loads(parser.parse_sql_json(sql)))
        a=ast("NOTIFY pgrst,'reload schema';")
        self.assertEqual(a,ast("-- moved statement\nNOTIFY pgrst,'reload schema';"))
        self.assertNotEqual(a,ast("NOTIFY other,'reload schema';"))
        self.assertNotEqual(a,ast("NOTIFY pgrst,'other payload';"))
    def test_real_schema_suffixes_are_vps_only_and_ordered_before_consumers(self):
        m=make_manifest(ROOT,'1'*40);cloud={x['version']for x in target_migrations(m,'cloud')};vps=[x['version']for x in target_migrations(m,'vps')]
        for rule in m['operational_cloud_migrations']:
            if rule['version']not in REVIEWED_SCHEMA_SUFFIXES:continue
            self.assertIn(rule['version'],cloud);self.assertNotIn(rule['version'],vps)
            self.assertNotIn(rule['schema_replacement'],cloud);self.assertIn(rule['schema_replacement'],vps)
            order=next(x for x in m['migration_prerequisites']if x['migration']==rule['schema_replacement'])
            self.assertLess(vps.index(order['after']),vps.index(rule['schema_replacement']))
            self.assertLess(vps.index(rule['schema_replacement']),vps.index(order['before']))
            self.assertFalse(any(x in read_sql(ROOT/next(x['path']for x in m['migrations']if x['version']==rule['schema_replacement']))for x in ['DO $reconcile$','isolated_wafeq_test_required']))
    def fixture(self,tmp):
        root=pathlib.Path(tmp);(root/'infrastructure/vps-app').mkdir(parents=True);(root/'supabase/migrations').mkdir(parents=True);(root/'supabase/vps-migrations').mkdir()
        original="DO $$BEGIN RAISE EXCEPTION 'cloud_only';END$$; CREATE FUNCTION public.f()RETURNS int LANGUAGE sql AS $$SELECT 1$$;"
        schema='CREATE FUNCTION public.f()RETURNS int LANGUAGE sql AS $$SELECT 1$$;'
        (root/'supabase/migrations/20260101000000_original.sql').write_text(original)
        (root/'supabase/vps-migrations/20260201000000_schema.sql').write_text(schema)
        rules=[{'version':'20260101000000','source_sha256':digest(original),'schema_replacement':'20260201000000','schema_sha256':digest(schema),'schema_offset':1,'schema_statements':1}]
        path=root/'infrastructure/vps-app/operational-cloud-migrations.json';path.write_text(canonical(rules))
        return root,path,rules,original,schema
    def test_unreviewed_original_is_refused_even_when_registry_hash_matches(self):
        with tempfile.TemporaryDirectory()as t:
            root,_,_,_,_=self.fixture(t)
            with self.assertRaisesRegex(ReleaseError,'reference_invalid'):operational_cloud_overlays(root,migration_files(root),set())
    def test_no_statement_or_guard_change_can_hide_in_the_schema_suffix(self):
        for mutation in ['guard','schema','insert','offset','scope']:
            with self.subTest(mutation=mutation),tempfile.TemporaryDirectory()as t:
                root,path,rules,original,schema=self.fixture(t);pin={'20260101000000':digest(original)}
                if mutation=='guard':
                    original=original.replace('cloud_only','changed');(root/'supabase/migrations/20260101000000_original.sql').write_text(original);rules[0]['source_sha256']=digest(original)
                elif mutation in ['schema','insert']:
                    schema=schema.replace('SELECT 1','SELECT 2')if mutation=='schema'else'DELETE FROM public.users;'
                    (root/'supabase/vps-migrations/20260201000000_schema.sql').write_text(schema);rules[0]['schema_sha256']=digest(schema)
                elif mutation=='offset':rules[0]['schema_offset']=True
                else:
                    (root/'supabase/vps-migrations/20260201000000_schema.sql').rename(root/'supabase/migrations/20260201000000_schema.sql')
                path.write_text(canonical(rules))
                with patch.dict('policy.REVIEWED_SCHEMA_SUFFIXES',pin,clear=True),self.assertRaises(ReleaseError):operational_cloud_overlays(root,migration_files(root),set())
    def test_exact_reviewed_copy_is_accepted_without_the_cloud_operation(self):
        with tempfile.TemporaryDirectory()as t:
            root,_,_,original,_=self.fixture(t);files=migration_files(root)
            with patch.dict('policy.REVIEWED_SCHEMA_SUFFIXES',{'20260101000000':digest(original)},clear=True):operational_cloud_overlays(root,files,set())
            self.assertEqual(files[0]['scope'],'cloud');self.assertEqual(files[1]['scope'],'vps')
