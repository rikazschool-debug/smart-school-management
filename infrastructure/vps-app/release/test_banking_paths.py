"""Bank fixes must keep ordinary migrations, cloud history and production gates strict."""
import copy,json,pathlib,tempfile,unittest
from policy import make_manifest,target_migrations,sql_analysis,ReleaseError,read_sql,digest,migration_transaction
from pglast import parse_sql
from banking_paths import configure,FINANCE_VERSIONS,ADMIN_VERSIONS,TEST_AUTH_SOURCES,INSTALL_GUARD,CLOSED_GUARD,INSTALL_PATCH_GUARD,CLOSED_PATCH_GUARD

ROOT=pathlib.Path(__file__).resolve().parents[3]
class BankingPathsTests(unittest.TestCase):
    def test_existing_outer_transaction_body_is_terminated_before_boundary_guard(self):
        source=next((ROOT/'supabase/migrations').glob('20261210115423_*.sql'))
        wrapped=migration_transaction({'version':'20261210115423','name':'existing'},read_sql(source),[])
        self.assertTrue(parse_sql(wrapped))
        self.assertTrue(parse_sql(migration_transaction({'version':'20270101000000','name':'comment'},'BEGIN;SELECT 1;-- last comment\nCOMMIT;',[])))
    def test_role_sql_still_forbidden_outside_explicit_historical_path(self):
        for sql in ['CREATE ROLE rikaz_bank_worker;','GRANT rikaz_bank_worker TO postgres;','ALTER ROLE anon SUPERUSER;']:
            self.assertTrue(sql_analysis(sql)['blocked'])
    def test_all_bank_paths_are_exact_and_targeted(self):
        m=make_manifest(ROOT,'1'*40)
        cloud={x['version']for x in target_migrations(m,'cloud')};vps={x['version']for x in target_migrations(m,'vps')}
        self.assertTrue((FINANCE_VERSIONS|ADMIN_VERSIONS|set(TEST_AUTH_SOURCES))<=cloud)
        self.assertFalse((FINANCE_VERSIONS|ADMIN_VERSIONS|set(TEST_AUTH_SOURCES))&vps)
        self.assertEqual(len(m['migration_lineage']),2)
        for row in m['banking_migration_paths']:
            item=next(x for x in m['migrations']if x['version']==row['version'])
            old=read_sql(ROOT/item['path']);new=read_sql(ROOT/row['replay_path'])
            if row['version']in FINANCE_VERSIONS:self.assertEqual(new,old.replace(INSTALL_GUARD,CLOSED_GUARD).replace(INSTALL_PATCH_GUARD,CLOSED_PATCH_GUARD))
            elif row['version']in TEST_AUTH_SOURCES:self.assertEqual(new,old)
            else:self.assertEqual(new.strip(),'SELECT 1;')
    def test_sync_foundation_precedes_catchup_in_both_targets(self):
        m=make_manifest(ROOT,'1'*40)
        for target in ['cloud','vps']:
            versions=[x['version']for x in target_migrations(m,target)]
            self.assertLess(versions.index('20261210115423'),versions.index('20261210200219'))
            self.assertLess(versions.index('20261210200219'),versions.index('20261210142347'))
    def test_admin_sql_is_not_sent_to_vps_and_no_privilege_guard_is_removed(self):
        m=make_manifest(ROOT,'1'*40)
        for item in target_migrations(m,'vps'):
            if item['version']in m['additions']:self.assertFalse(sql_analysis(read_sql(ROOT/item['path']))['blocked'])
    def test_changed_financial_runtime_is_refused_even_with_updated_hash(self):
        from policy import migration_files
        with tempfile.TemporaryDirectory()as tmp:
            import shutil
            dest=pathlib.Path(tmp)
            for p in ['infrastructure/vps-app/banking-migration-paths.json','infrastructure/vps-app/migration-lineage.json','infrastructure/vps-app/release/fixtures/cloud-data-operation-noop.sql']:
                (dest/p).parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/p,dest/p)
            rules=json.loads((dest/'infrastructure/vps-app/banking-migration-paths.json').read_text())
            files=migration_files(ROOT)
            for item in files:
                (dest/item['path']).parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/item['path'],dest/item['path'])
            row=next(r for r in rules if r['version']=='20261210153333');p=dest/row['replay_path'];p.write_text(read_sql(p).replace("current_database()<>'postgres'","false",1));row['replay_sha256']=digest(read_sql(p))
            (dest/'infrastructure/vps-app/banking-migration-paths.json').write_text(json.dumps(rules))
            with self.assertRaisesRegex(ReleaseError,'runtime_guard_changed'):configure(dest,migration_files(dest),set())
