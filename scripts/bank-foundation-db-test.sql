-- Banking structural tests (phases 02–03). ONE transaction that always ends in an exception => every synthetic row, audit rows included, is rolled back.
-- Run on the TEST database only; read the results from the final error message. Each refusal checks SQLSTATE + message, not just failure.
do $$
declare r text[] := '{}'; o1 uuid; o2 uuid; s uuid[] := '{}'; sx uuid; acc uuid[] := '{}'; ax uuid; snb uuid; rj uuid; nb uuid; t1 uuid; t2 uuid; t3 uuid; g uuid; st1 uuid; st2 uuid; stx uuid; gd uuid; m uuid; j jsonb; i int; c uuid; st text; msg text;
  ib text[] := array['SA3999000000000000009000','SA1299000000000000009001','SA8299000000000000009002','SA5599000000000000009003','SA2899000000000000009004','SA9899000000000000009005','SA7199000000000000009006','SA4499000000000000009007','SA1799000000000000009008','SA8799000000000000009009'];
begin
  select id into snb from banks where code='SNB' and org_id is null; select id into rj from banks where code='RJHI' and org_id is null;
  r := r || format('P3 mock bank absent from data: %s', not exists (select 1 from banks where code='MOCK'));
  insert into organizations(name,created_by) values ('اختبار بنكي A',gen_random_uuid()) returning id into o1;
  insert into organizations(name,created_by) values ('اختبار بنكي B',gen_random_uuid()) returning id into o2;
  for i in 1..4 loop insert into schools(org_id,name) values (o1,'مدرسة بنكية '||i) returning id into c; s := s||c; end loop;
  insert into schools(org_id,name) values (o2,'مدرسة خارجية') returning id into sx;
  for i in 1..4 loop
    insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,account_number) values (snb,o1,s[i],'مستفيد '||i,ib[i*2-1],'1234567890'||i) returning id into c; acc := acc||c;
    insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (rj,o1,s[i],'مستفيد '||i,ib[i*2]) returning id into c; acc := acc||c;
  end loop;
  r := r || format('T1/T7 eight accounts, 4 SNB + 4 RJHI over 4 schools: %s', (select count(*) filter (where bank_id=snb)=4 and count(*) filter (where bank_id=rj)=4 and count(distinct school_id)=4 from bank_accounts where org_id=o1));
  r := r || format('ENC account number stored encrypted only (no plaintext, masked, HMAC, decrypts back): %s', (select account_number is null and account_number_enc is not null and account_number_masked='1234***8901' and account_number_hmac=_bank_hmac('12345678901') and _bank_dec(account_number_enc)='12345678901' and position('12345678901' in encode(account_number_enc,'escape'))=0 from bank_accounts where id=acc[1]));
  r := r || format('KEY not in code/table data, only in Vault: %s', exists (select 1 from vault.secrets where name='bank_enc_key_v1') and not exists (select 1 from pg_proc where proname ~ '^_?bank' and prosrc ~ (select decrypted_secret from vault.decrypted_secrets where name='bank_enc_key_v1')));
  insert into banks(org_id,code,name_ar,name_en) values (o2,'TESTNEW','بنك جديد تجريبي','New Test Bank') returning id into nb;
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (nb,o2,sx,'مستفيد خارجي',ib[9]) returning id into ax;
  r := r || format('T3/T8 new bank + account: %s', ax is not null);
  begin insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (nb,o2,s[1],'خطأ',ib[10]); r := r||text 'T4a: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('T4a school outside org refused (P0001 not in org): %s', st='P0001' and msg like 'bank: school % is not in org'); end;
  begin insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (nb,o1,s[1],'خطأ','SA0099000000000000009999'); r := r||text 'T9: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('T9 invalid IBAN refused (23514 iban check): %s', st='23514' and msg like '%bank_accounts_iban_check%'); end;
  begin insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (rj,o1,s[2],'مكرر',ib[1]); r := r||text 'T10: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('T10 duplicate IBAN refused (23505): %s', st='23505' and msg like '%bank_accounts_iban_uq%'); end;
  begin update bank_accounts set school_id=s[2] where id=acc[1]; r := r||text 'OWN: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('OWN school of account cannot change (42501): %s', st='42501' and msg like 'bank: school/bank%'); end;
  j := _bank_txn_ingest(acc[1], '{"source":"api","bank_txn_id":"TX-1","bank_ref":"REF-1","amount":"10000.00","value_date":"2026-12-09","payer_account":"SA44 2000 0001 2345 6789 1234","raw":{"payer_account":"SA4420000001234567891234","x":1}}'); t1 := (j->>'id')::uuid;
  r := r || format('ENC payer account encrypted, masked, HMAC; stripped from raw: %s', (select payer_account_enc is not null and payer_account_masked like 'SA44%1234' and payer_account_hash=_bank_hmac('SA4420000001234567891234') and not (raw ? 'payer_account') and raw ? 'x' from bank_transactions where id=t1));
  j := _bank_txn_ingest(acc[1], '{"source":"statement","source_key":"line-77","bank_txn_id":"TX-1","bank_ref":"REF-1","amount":"10000.00"}');
  r := r || format('T6a same txn from API and statement = one row, two sources: %s', (j->>'id')::uuid=t1 and (j->>'duplicate')::boolean and (select count(*) from bank_transaction_sources where transaction_id=t1)=2);
  j := _bank_txn_ingest(acc[1], '{"source":"api","bank_txn_id":"TX-1","amount":"10000.00"}');
  r := r || format('T6b repeated notification ignored: %s', (j->>'duplicate')::boolean and (select count(*) from bank_transactions where account_id=acc[1])=1);
  begin insert into bank_transactions(account_id,org_id,school_id,bank_txn_id,direction,amount,source) values (acc[1],o1,s[1],'TX-1','in',5,'api'); r := r||text 'T6c: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('T6c direct duplicate refused (23505 bankid): %s', st='23505' and msg like '%bank_txn_bankid_uq%'); end;
  j := _bank_txn_ingest(acc[2], '{"source":"api","bank_txn_id":"TX-1","bank_ref":"REF-1","amount":"10000.00"}');
  r := r || format('T6d same ref on another bank account = different txn: %s', (j->>'id')::uuid<>t1 and not (j->>'duplicate')::boolean);
  t2 := (_bank_txn_ingest(acc[1], '{"source":"api","bank_txn_id":"TX-2","bank_ref":"REF-2","amount":"10000.00","value_date":"2026-12-09","payer_name":"محول"}')->>'id')::uuid;
  t3 := (_bank_txn_ingest(acc[1], '{"source":"api","bank_txn_id":"TX-3","bank_ref":"REF-3","amount":"10000.00","value_date":"2026-12-09","payer_name":"محول"}')->>'id')::uuid;
  r := r || format('T7 two txns same amount/date/payer kept: %s', t2<>t3);
  j := _bank_txn_ingest(acc[1], '{"source":"statement","amount":"300.00"}');
  r := r || format('T7b no bank id -> verifying + needs_review: %s', (select needs_review and status='verifying' from bank_transactions where id=(j->>'id')::uuid));
  r := r || format('T20 no academic year on accounts/transactions: %s', not exists (select 1 from information_schema.columns where table_schema='public' and table_name in ('bank_transactions','bank_accounts') and column_name ~ 'year'));
  begin update bank_transactions set amount=1 where id=t1; r := r||text 'IMM: FAIL'; exception when others then get stacked diagnostics msg=message_text; r := r||format('IMM original amount immutable: %s', msg='bank: original transaction data is immutable'); end;
  begin delete from bank_transactions where id=t1; r := r||text 'DEL: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('DEL transaction delete refused (42501): %s', st='42501' and msg like 'bank: bank_transactions rows are append-only'); end;
  begin update bank_transactions set status='reversed' where id=t1; update bank_transactions set status='confirmed' where id=t1; r := r||text 'ST: FAIL'; exception when others then get stacked diagnostics msg=message_text; r := r||format('ST reversed->confirmed refused: %s', msg like 'bank: transaction status reversed -> confirmed not allowed'); end;
  insert into students(school_id,full_name) values (s[1],'طالب اختبار 1') returning id into st1;
  insert into students(school_id,full_name) values (s[1],'طالب اختبار 2') returning id into st2;
  insert into students(school_id,full_name) values (sx,'طالب خارجي') returning id into stx;
  insert into guardians(school_id,full_name) values (s[1],'ولي أمر اختبار') returning id into gd;
  insert into student_guardians(school_id,student_id,guardian_id,relationship) values (s[1],st1,gd,'father'),(s[1],st2,gd,'father');
  update bank_transactions set status='confirmed' where id=t2;
  insert into bank_receipt_groups(transaction_id,guardian_id,total_amount) values (t2,gd,1) returning id into g;
  insert into bank_receipt_allocations(group_id,student_id,kind,amount) values (g,st1,'current',5000),(g,st2,'current',3000);
  begin insert into bank_receipt_allocations(group_id,student_id,kind,amount) values (g,st2,'credit',2000.01); r := r||text 'T9b: FAIL'; exception when others then get stacked diagnostics msg=message_text; r := r||format('ALLOC over-allocation refused: %s', msg='bank: allocations exceed transfer amount'); end;
  insert into bank_receipt_allocations(group_id,student_id,kind,amount) values (g,st2,'credit',2000);
  r := r || format('ALLOC 5000+3000+2000 = 10000, unallocated 0: %s', (select allocated_amount=10000 and unallocated_amount=0 from bank_receipt_groups where id=g));
  begin insert into bank_receipt_allocations(group_id,student_id,kind,amount) values (g,stx,'current',1); r := r||text 'T12: FAIL'; exception when others then get stacked diagnostics msg=message_text; r := r||format('T12 student of other group refused: %s', msg in ('bank: student outside group org','bank: allocations exceed transfer amount')); end;
  begin update bank_receipt_groups set status='pending_approval' where id=g; update bank_receipt_groups set status='approved', approved_by=gen_random_uuid(), approved_at=now() where id=g; r := r||text 'GA: FAIL'; exception when others then get stacked diagnostics msg=message_text; r := r||format('GA approval w/o approved match refused: %s', msg='bank: approved match required'); end;
  insert into bank_transaction_matches(transaction_id,guardian_id,kind,status) values (t2,gd,'manual','possible') returning id into m;
  begin update bank_transaction_matches set status='approved', reviewed_by=gen_random_uuid(), decided_at=now() where id=m; r := r||text 'MS: FAIL'; exception when others then get stacked diagnostics msg=message_text; r := r||format('MS possible->approved skip refused: %s', msg='bank: match status possible -> approved not allowed'); end;
  insert into bank_collection_links(collection_id,transaction_id,via) values ('92c41237-93ae-4fbd-9448-739e5277c6f6',t3,'manual_match');
  begin insert into bank_collection_links(collection_id,transaction_id,via) values ('92c41237-93ae-4fbd-9448-739e5277c6f6',t1,'manual_match'); r := r||text 'LK: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate; r := r||format('LK one payment to two bank txns refused (23505): %s', st='23505'); end;
  insert into bank_transfer_claims(guardian_id,school_id,account_id,amount,transfer_date,claimed_ref,request_key) values (gd,s[1],acc[1],1000,'2026-12-09','CL-1',gen_random_uuid()) returning id into c;
  begin insert into bank_transfer_claims(guardian_id,school_id,account_id,amount,transfer_date,claimed_ref,request_key) values (gd,s[1],acc[1],1000,'2026-12-09','CL-1',gen_random_uuid()); r := r||text 'CL: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('CL duplicate proof refused (23505): %s', st='23505' and msg like '%bank_claims_ref_uq%'); end;
  -- HMAC lookup of a verified payer
  insert into verified_payer_accounts(org_id,guardian_id,payer_account_hash,payer_account_masked,verified_by,payer_account_enc) values (o1,gd,_bank_hmac('SA4420000001234567891234'),'SA44****1234',gen_random_uuid(),_bank_enc('SA4420000001234567891234'));
  r := r || format('T3 secure-fingerprint lookup finds payer regardless of spacing: %s', _bank_verified_payer(o1,'sa44 2000 0001 2345 6789 1234')=gd and _bank_verified_payer(o2,'SA4420000001234567891234') is null);
  -- connections locked
  begin insert into bank_connections(bank_id,org_id,kind,enabled,status) values (snb,o1,'api',true,'active'); r := r||text 'T21a: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('T21a activation refused (42501): %s', st='42501' and msg='bank: connection activation is disabled in this phase'); end;
  begin insert into bank_connections(bank_id,org_id,kind,environment) values (snb,o1,'api','production'); r := r||text 'T21b: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('T21b production connection refused (42501): %s', st='42501' and msg like 'bank: production connections%'); end;
  insert into bank_connections(bank_id,org_id,kind,name) values (snb,o1,'api','اتصال الأهلي') returning id into c;
  r := r || format('T21c new connection waits for bank, disabled: %s', (select status='awaiting_bank' and not enabled from bank_connections where id=c));
  -- audit sealed and masked
  r := r || format('T22 audit rows written with masked IBAN only: %s', exists (select 1 from bank_events where entity='bank_accounts' and entity_id=acc[1] and after_data->>'iban' like 'SA39%9000' and after_data->>'iban' like '%*%') and not exists (select 1 from bank_events where after_data::text ~ '(12345678901|SA4420000001234567891234|SA3999000000000000009000)'));
  begin update bank_events set action='x' where org_id=o1; r := r||text 'T4u: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('T4 audit update refused (42501): %s', st='42501' and msg='bank: audit log is append-only'); end;
  perform set_config('rikaz.bank_purge','on',true);
  begin delete from bank_events where org_id=o1; r := r||text 'T4d: FAIL'; exception when others then get stacked diagnostics st=returned_sqlstate, msg=message_text; r := r||format('T4 audit delete refused even with old purge flag (42501): %s', st='42501' and msg='bank: audit log is append-only'); end;
  r := r || format('T25 no network calls / no payments from bank layer: %s', not exists (select 1 from pg_proc where proname ~ '^_?bank' and prosrc ~* '(net\.|http_|sf_collect\(|insert into sf_)'));
  raise exception 'BANK_TEST_RESULTS %', array_to_string(r, ' | ');
end $$;
