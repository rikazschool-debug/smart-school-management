DO $$ BEGIN IF current_database()<>'postgres' OR to_regprocedure('public._bank_fin_gate()') IS NULL OR EXISTS(SELECT 1 FROM private.bank_test_environment WHERE ready) OR EXISTS(SELECT 1 FROM public.bank_connections WHERE environment='production' AND enabled) THEN RAISE EXCEPTION 'Closed bank schema installation required'; END IF; END $$;
ALTER TABLE private.bank_finance_test_scopes ADD COLUMN owner_authorized boolean NOT NULL DEFAULT false;
ALTER TABLE private.bank_finance_test_scopes ADD COLUMN linked_by uuid;
CREATE OR REPLACE FUNCTION public._bank_fin_scope_school(_school uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM private.bank_finance_test_scopes x JOIN schools s ON s.id=x.school_id AND s.org_id=x.org_id JOIN organizations o ON o.id=x.org_id JOIN bank_accounts a ON a.id=x.account_id AND a.school_id=x.school_id AND a.org_id=x.org_id JOIN banks b ON b.id=a.bank_id WHERE x.school_id=_school AND x.enabled AND s.is_active AND o.is_active AND a.is_active AND a.is_synthetic AND b.code='MOCK' AND ((x.owner_authorized AND current_database()='postgres' AND EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd')) OR (_test_org_is_synthetic(x.org_id) AND EXISTS(SELECT 1 FROM test_sandbox_orgs ts WHERE ts.org_id=x.org_id AND ts.retired_at IS NULL))))
$$;
CREATE FUNCTION public.bank_account_test_path(_account uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.bank_accounts; can_link boolean; BEGIN
 SELECT * INTO a FROM bank_accounts WHERE id=_account;
 IF NOT FOUND OR auth.uid() IS NULL OR NOT is_org_owner(a.org_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE='42501'; END IF;
 can_link:=current_database()='postgres' AND EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd') AND a.is_synthetic AND a.is_active AND EXISTS(SELECT 1 FROM banks WHERE id=a.bank_id AND code='MOCK') AND EXISTS(SELECT 1 FROM schools s JOIN organizations o ON o.id=s.org_id WHERE s.id=a.school_id AND s.org_id=a.org_id AND s.is_active AND o.is_active);
 RETURN jsonb_build_object('eligible',can_link,'linked',EXISTS(SELECT 1 FROM private.bank_finance_test_scopes WHERE account_id=a.id AND school_id=a.school_id AND org_id=a.org_id AND enabled AND owner_authorized));
END $$;
CREATE FUNCTION public.bank_account_test_path_set(_account uuid,_linked boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.bank_accounts; old_link boolean; BEGIN
 SELECT * INTO a FROM bank_accounts WHERE id=_account FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR NOT is_org_owner(a.org_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE='42501'; END IF;
 IF _linked IS NULL OR NOT (bank_account_test_path(_account)->>'eligible')::boolean THEN RAISE EXCEPTION 'Only active MOCK accounts in the authorized test environment may be linked' USING ERRCODE='42501'; END IF;
 SELECT coalesce(enabled AND owner_authorized,false) INTO old_link FROM private.bank_finance_test_scopes WHERE account_id=a.id;
 IF coalesce(old_link,false) IS DISTINCT FROM _linked THEN
 INSERT INTO private.bank_finance_test_scopes(org_id,school_id,account_id,enabled,owner_authorized,linked_by) VALUES(a.org_id,a.school_id,a.id,_linked,true,auth.uid()) ON CONFLICT(account_id) DO UPDATE SET enabled=EXCLUDED.enabled,owner_authorized=true,linked_by=EXCLUDED.linked_by WHERE bank_finance_test_scopes.org_id=EXCLUDED.org_id AND bank_finance_test_scopes.school_id=EXCLUDED.school_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account scope mismatch' USING ERRCODE='42501'; END IF;
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,before_data,after_data,actor) VALUES(a.org_id,a.school_id,'account',a.id,'test_path_set',jsonb_build_object('linked',coalesce(old_link,false)),jsonb_build_object('linked',_linked),auth.uid());
 END IF;
 RETURN bank_account_test_path(_account);
END $$;
REVOKE ALL ON FUNCTION public.bank_account_test_path(uuid),public.bank_account_test_path_set(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bank_account_test_path(uuid),public.bank_account_test_path_set(uuid,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';