"""Offline regression tests for the actual recovery failure and overload retention."""
import unittest
from bank_phase7_dependencies import apply_catalog_types, function_key


class RecoveryTests(unittest.TestCase):
    def test_enum_array_preserved(self):
        schema = {'tables': {'attendance_policies': {'columns': [{'name': 'approver_roles', 'type': 'text'}]}}}
        apply_catalog_types(schema, {'columns': [{'table_name': 'attendance_policies', 'column_name': 'approver_roles', 'sql_type': 'public.app_role[]'}]})
        self.assertEqual(schema['tables']['attendance_policies']['columns'][0]['type'], 'public.app_role[]')

    def test_overloads_do_not_replace_each_other(self):
        a = function_key('CREATE FUNCTION public.check(_id uuid) RETURNS boolean AS $$ SELECT false $$ LANGUAGE sql;')
        b = function_key('CREATE FUNCTION public.check(_id uuid, _roles public.app_role[]) RETURNS boolean AS $$ SELECT false $$ LANGUAGE sql;')
        self.assertEqual(len({a, b}), 2)
        self.assertEqual(b, 'public.check(uuid,app_role[])')

    def test_default_does_not_change_signature(self):
        self.assertEqual(function_key("CREATE FUNCTION public.check(_id uuid, _p jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$ SELECT _p $$;"), 'public.check(uuid,jsonb)')

    def test_missing_column_fails_closed(self):
        with self.assertRaises(ValueError):
            apply_catalog_types({'tables': {}}, {'columns': [{'table_name': 'missing', 'column_name': 'role', 'sql_type': 'app_role'}]})


if __name__ == '__main__':
    unittest.main()