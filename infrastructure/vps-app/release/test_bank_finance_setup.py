import unittest
from unittest.mock import Mock
from bank_finance_setup import initialize_financial_acceptance,SETUP_SQL
from policy import ReleaseError

class FinancialAcceptanceSetupTests(unittest.TestCase):
    def database(self,scope=None):
        d=Mock();d.container='rk-release-qa-unit';d.json.return_value=scope or {'closed':True,'synthetic':True};return d
    def test_refuses_non_qa_container_before_access(self):
        d=self.database();d.container='supabase-db'
        with self.assertRaisesRegex(ReleaseError,'isolated_container'):initialize_financial_acceptance(d)
        d.json.assert_not_called();d.sql.assert_not_called()
    def test_refuses_open_or_populated_database_without_write(self):
        for scope in [{'closed':False,'synthetic':True},{'closed':True,'synthetic':False}]:
            d=self.database(scope)
            with self.assertRaisesRegex(ReleaseError,'closed_synthetic'):initialize_financial_acceptance(d)
            d.sql.assert_not_called()
    def test_reuses_existing_install_marker_instead_of_second_insert(self):
        d=self.database();initialize_financial_acceptance(d)
        d.sql.assert_called_once_with(SETUP_SQL)
        self.assertIn('ON CONFLICT(id) DO UPDATE SET ready=excluded.ready',SETUP_SQL)
    def test_does_not_rewrite_project_identity_or_runtime_authority(self):
        self.assertNotIn('project_ref=',SETUP_SQL);self.assertNotIn('CREATE FUNCTION',SETUP_SQL)
