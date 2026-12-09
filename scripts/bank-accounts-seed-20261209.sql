-- Ops-only seed for the four school bank accounts that used to sit inside
-- supabase/migrations/20261209071813_c6c60349-e11e-4b35-9e29-0befd2a2046f.sql.
-- Those rows are production tenant data for one organisation: the bank_id, org_id and
-- school_id values below exist only in production, so the migration failed the cloud
-- schema replay with a foreign key violation on bank_accounts_bank_id_fkey.
-- Run once, by hand, against production, only after those banks, the organisation and
-- the schools exist. Not part of the release pipeline. Idempotent: a row is skipped
-- when the organisation already has that IBAN.

begin;
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,legacy_fin_pay_index,is_synthetic,key_version)
  select '8bc476fe-e2f7-4bd7-bb23-6724420059f7','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','مدرسة الضاحية الأهلية للبنات','SA7280000365608011077772','SAR',true,true,'not_connected',0,false,0
  where not exists(select 1 from bank_accounts where org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' and iban='SA7280000365608011077772');
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,is_synthetic,key_version)
  select '8288f53b-d002-4b40-b03d-30d994182a98','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','94274676-8c78-497b-8ea5-b762403c0e48','مدرسة الضاحية الأهلية','SA8110000001400005331307','SAR',true,true,'not_connected',false,0
  where not exists(select 1 from bank_accounts where org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' and iban='SA8110000001400005331307');
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,is_synthetic,key_version)
  select '8288f53b-d002-4b40-b03d-30d994182a98','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','cea2f42d-1d29-4218-9200-4d0ff11fc6ef','مدرسة قناديل الشرق الأهلية','SA1510000001400003450210','SAR',true,true,'not_connected',false,0
  where not exists(select 1 from bank_accounts where org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' and iban='SA1510000001400003450210');
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,is_synthetic,key_version)
  select '8288f53b-d002-4b40-b03d-30d994182a98','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','de63e722-3005-4897-8f89-f13c47d94378','مدرسة أجيال المعالي الأهلية','SA1210000017900000149402','SAR',true,true,'not_connected',false,0
  where not exists(select 1 from bank_accounts where org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' and iban='SA1210000017900000149402');
commit;
