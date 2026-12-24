-- Synthetic identities only; this file must NEVER be executed against a remote database.
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Local synthetic database required'; END IF; END $$;
INSERT INTO auth.users(id,email) SELECT ('71000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,'user-'||n||'@phase7.invalid' FROM generate_series(1,9) n;
INSERT INTO public.profiles(id,full_name,email,created_at,updated_at)
 SELECT id,'مستخدم اصطناعي '||substr(id::text,25,12),email,now(),now() FROM auth.users;
UPDATE public.profiles SET full_name='محاسب اصطناعي' WHERE id IN('71000000-0000-0000-0000-000000000002','71000000-0000-0000-0000-000000000003');
INSERT INTO public.organizations(id,name,created_by,is_active,created_at,updated_at) VALUES
 ('72000000-0000-0000-0000-000000000001','مجموعة اصطناعية معزولة','71000000-0000-0000-0000-000000000001',true,now(),now()),
 ('72000000-0000-0000-0000-000000000002','مجموعة أخرى اصطناعية','71000000-0000-0000-0000-000000000006',true,now(),now());
INSERT INTO public.schools(id,org_id,name,is_active,created_at,updated_at,kind) VALUES
 ('73000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','مدرسة الاختبار الأولى',true,now(),now(),'school'),
 ('73000000-0000-0000-0000-000000000002','72000000-0000-0000-0000-000000000001','مدرسة الاختبار الثانية',true,now(),now(),'school'),
 ('73000000-0000-0000-0000-000000000003','72000000-0000-0000-0000-000000000002','مدرسة مجموعة أخرى',true,now(),now(),'school');
INSERT INTO public.memberships(id,user_id,org_id,school_id,role,is_active,created_at,updated_at,branch_suspended)
 SELECT gen_random_uuid(),('71000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,'72000000-0000-0000-0000-000000000001',
 CASE WHEN n=1 THEN null ELSE '73000000-0000-0000-0000-000000000001'::uuid END,
 (CASE n WHEN 1 THEN 'org_owner' WHEN 4 THEN 'principal' WHEN 5 THEN 'guardian' ELSE 'teacher' END)::public.app_role,true,now(),now(),false
 FROM generate_series(1,5) n;
INSERT INTO public.memberships(id,user_id,org_id,school_id,role,is_active,created_at,updated_at,branch_suspended)
 SELECT gen_random_uuid(),('71000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,
 CASE WHEN n=6 THEN '72000000-0000-0000-0000-000000000002'::uuid ELSE '72000000-0000-0000-0000-000000000001'::uuid END,
 CASE WHEN n=6 THEN '73000000-0000-0000-0000-000000000003'::uuid WHEN n=8 THEN '73000000-0000-0000-0000-000000000002'::uuid ELSE '73000000-0000-0000-0000-000000000001'::uuid END,
 CASE WHEN n=7 THEN 'principal'::app_role ELSE 'teacher'::app_role END,true,now(),now(),false FROM generate_series(6,9) n;
INSERT INTO public.perm_roles(id,org_id,name,created_at,updated_at) VALUES
 ('74000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','صلاحيات محاسب الاختبار',now(),now());
INSERT INTO public.perm_assignments(id,org_id,user_id,role_id,school_ids,created_by,created_at)
 SELECT gen_random_uuid(),'72000000-0000-0000-0000-000000000001',('71000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,
 '74000000-0000-0000-0000-000000000001',ARRAY['73000000-0000-0000-0000-000000000001'::uuid],
 '71000000-0000-0000-0000-000000000001',now() FROM unnest(ARRAY[2,3,7]) n;
INSERT INTO public.perm_role_grants(role_id,section,action,scope)
 SELECT '74000000-0000-0000-0000-000000000001','bank_reconciliation',x,'school'
 FROM unnest(ARRAY['financial_view','financial_approve','financial_reject','financial_reverse','settlement_view','settlement_approve','settlement_reopen','match_view','match_run','match_confirm']) x;
INSERT INTO public.perm_role_grants(role_id,section,action,scope) VALUES
 ('74000000-0000-0000-0000-000000000001','student_finance','collect','school'),
 ('74000000-0000-0000-0000-000000000001','student_finance','reverse','school');
INSERT INTO public.bank_match_settings(org_id,auto_run) VALUES ('72000000-0000-0000-0000-000000000001',false);
-- Match the application's row-wise import contract: each AFTER INSERT number registration
-- completes before the next student is allocated. Keep the real uniqueness trigger enabled.
DO $fixture_students$
DECLARE n integer;
BEGIN
 FOR n IN 1..4 LOOP
  INSERT INTO public.students(id,school_id,full_name,status,created_at,updated_at,display_name_manual)
  VALUES (('75000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,
   CASE WHEN n=4 THEN '73000000-0000-0000-0000-000000000002'::uuid ELSE '73000000-0000-0000-0000-000000000001'::uuid END,
   'طالب اصطناعي '||n,'active',now(),now(),false);
 END LOOP;
END $fixture_students$;
INSERT INTO public.guardians(id,school_id,user_id,full_name,created_at,updated_at,display_name_manual) VALUES
 ('76000000-0000-0000-0000-000000000001','73000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000005','ولي أمر اصطناعي',now(),now(),false);
INSERT INTO public.student_guardians(id,school_id,student_id,guardian_id,relationship,can_follow,can_pickup,verified,created_at,updated_at)
 SELECT gen_random_uuid(),'73000000-0000-0000-0000-000000000001',('75000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,
 '76000000-0000-0000-0000-000000000001','father',true,true,true,now(),now() FROM generate_series(1,3) n;
INSERT INTO public.academic_years(id,school_id,name,start_date,end_date,is_current,created_at,updated_at,available,status) VALUES
 ('77000000-0000-0000-0000-000000000001','73000000-0000-0000-0000-000000000001','2026-2027','2026-08-01','2027-07-31',true,now(),now(),true,'current'),
 ('77000000-0000-0000-0000-000000000002','73000000-0000-0000-0000-000000000001','2025-2026','2025-08-01','2026-07-31',false,now(),now(),true,'closed');
-- Only the MOCK bank exists in this isolated database; no actual accounts are copied.
INSERT INTO public.banks(code,name_ar,name_en,integration) VALUES ('MOCK','بنك الاختبار الاصطناعي','Synthetic bank','mock');
INSERT INTO public.bank_accounts(id,bank_id,org_id,school_id,beneficiary_name,iban,created_by)
 SELECT '78000000-0000-0000-0000-000000000001',id,'72000000-0000-0000-0000-000000000001','73000000-0000-0000-0000-000000000001',
 'مستفيد اصطناعي','SA3610000000000000000000','71000000-0000-0000-0000-000000000001' FROM banks WHERE code='MOCK';
