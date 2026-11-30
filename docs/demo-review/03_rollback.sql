-- Rollback for 02. Fill the three values from the NOTICE line printed by 02 (old_phone, old_auth_phone) and the guardian id.
begin;
update public.guardians set phone = :'old_phone' where id = :'guardian_id'::uuid;
update auth.users set phone = nullif(:'old_auth_phone','') where id = (select user_id from public.guardians where id = :'guardian_id'::uuid);
commit;
-- Also unset the DEMO_LOGIN_NID and DEMO_LOGIN_CODE environment variables on the server and restart the app to turn the demo login off.
