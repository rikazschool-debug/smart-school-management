-- Banking phase 02 structural tests. Runs in ONE transaction and always ends with an exception, so every synthetic row is rolled back.
-- Run with supabase run_sql on the TEST database only; read the result list from the final error message.
do $$
declare r text[] := '{}'; o1 uuid; o2 uuid; s uuid[] := '{}'; sx uuid; acc uuid[] := '{}'; ax uuid; snb uuid; rj uuid; nb uuid; t1 uuid; t2 uuid; t3 uuid; g uuid; st1 uuid; st2 uuid; stx uuid; gd uuid; m uuid; j jsonb; i int; c uuid;
  ib text[] := array['SA3999000000000000009000','SA1299000000000000009001','SA8299000000000000009002','SA5599000000000000009003','SA2899000000000000009004','SA9899000000000000009005','SA7199000000000000009006','SA4499000000000000009007','SA1799000000000000009008','SA8799000000000000009009'];
begin
  select id into snb from banks where code='SNB'; select id into rj from banks where code='RJHI';
  insert into organizations(name,created_by) values ('اختبار بنكي A',gen_random_uuid()) returning id into o1;
  insert into organizations(name,created_by) values ('اختبار بنكي B',gen_random_uuid()) returning id into o2;
  for i in 1..4 loop insert into schools(org_id,name) values (o1,'مدرسة بنكية '||i) returning id into c; s := s||c; end loop;
  insert into schools(org_id,name) values (o2,'مدرسة خارجية') returning id into sx;
  for i in 1..4 loop
    insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (snb,o1,s[i],'مستفيد '||i,ib[i*2-1]) returning id into c; acc := acc||c;
    insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (rj,o1,s[i],'مستفيد '||i,ib[i*2]) returning id into c; acc := acc||c;
  end loop;
  r := r || format('T1 relations: %s', (select count(*) from bank_accounts a join banks b on b.id=a.bank_id join schools sc on sc.id=a.school_id where sc.org_id=o1 and a.org_id=o1)=8);
  r := r || format('T2 eight accounts (4 SNB + 4 RJHI): %s', (select count(*) filter (where bank_id=snb)=4 and count(*) filter (where bank_id=rj)=4 from bank_accounts where org_id=o1));
  insert into banks(code,name_ar,name_en) values ('TESTNEW','بنك جديد تجريبي','New Test Bank') returning id into nb;
  insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (nb,o2,sx,'مستفيد خارجي',ib[9]) returning id into ax;
  r := r || format('T3 new bank + account: %s', ax is not null);
  begin insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (nb,o2,s[1],'خطأ',ib[10]); r := r||text 'T4a school/org mismatch: FAIL'; exception when others then r := r||text 'T4a school/org mismatch refused: true'; end;
  begin insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (nb,o1,s[1],'خطأ','SA0099000000000000009999'); r := r||text 'T4b bad IBAN: FAIL'; exception when others then r := r||text 'T4b invalid IBAN refused: true'; end;
  begin insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban) values (nb,o1,s[2],'مكرر',ib[1]); r := r||text 'T4c duplicate IBAN: FAIL'; exception when others then r := r||text 'T4c duplicate IBAN refused: true'; end;
  -- transactions
  j := _bank_txn_ingest(acc[1], '{"source":"api","bank_txn_id":"TX-1","bank_ref":"REF-1","amount":"10000.00","value_date":"2026-12-09"}'); t1 := (j->>'id')::uuid;
  j := _bank_txn_ingest(acc[1], '{"source":"statement","source_key":"line-77","bank_txn_id":"TX-1","bank_ref":"REF-1","amount":"10000.00","value_date":"2026-12-09"}');
  r := r || format('T6a same txn from API then statement = one row: %s', (j->>'id')::uuid=t1 and (j->>'duplicate')::boolean and (select count(*) from bank_transactions where account_id=acc[1])=1 and (select count(*) from bank_transaction_sources where transaction_id=t1)=2);
  j := _bank_txn_ingest(acc[1], '{"source":"api","bank_txn_id":"TX-1","amount":"10000.00"}');
  r := r || format('T6b repeated notification ignored: %s', (j->>'duplicate')::boolean and (select count(*) from bank_transactions where account_id=acc[1])=1);
  begin insert into bank_transactions(account_id,org_id,school_id,bank_txn_id,direction,amount,source) values (acc[1],o1,s[1],'TX-1','in',5,'api'); r := r||text 'T6c direct dup: FAIL'; exception when unique_violation then r := r||text 'T6c direct duplicate refused by unique index: true'; end;
  j := _bank_txn_ingest(acc[2], '{"source":"api","bank_txn_id":"TX-1","bank_ref":"REF-1","amount":"10000.00"}');
  r := r || format('T6d same ref on another account/bank is a different txn: %s', (j->>'id')::uuid<>t1 and not (j->>'duplicate')::boolean);
  t2 := (_bank_txn_ingest(acc[1], '{"source":"api","bank_txn_id":"TX-2","bank_ref":"REF-2","amount":"10000.00","value_date":"2026-12-09","payer_name":"محول"}')->>'id')::uuid;
  t3 := (_bank_txn_ingest(acc[1], '{"source":"api","bank_txn_id":"TX-3","bank_ref":"REF-3","amount":"10000.00","value_date":"2026-12-09","payer_name":"محول"}')->>'id')::uuid;
  r := r || format('T7 two different txns same amount/date/payer kept: %s', t2<>t3 and t2<>t1);
  j := _bank_txn_ingest(acc[1], '{"source":"statement","amount":"300.00","value_date":"2026-12-09"}');
  r := r || format('T7b no bank id -> kept for review, not merged: %s', (select needs_review and status='verifying' from bank_transactions where id=(j->>'id')::uuid));
  r := r || format('T8 no academic-year column on bank transactions: %s', not exists (select 1 from information_schema.columns where table_schema='public' and table_name='bank_transactions' and column_name ~ 'year'));
  begin update bank_transactions set amount=1 where id=t1; r := r||text 'T11a amount immutable: FAIL'; exception when others then r := r||text 'T11a original amount immutable: true'; end;
  begin delete from bank_transactions where id=t1; r := r||text 'T11b delete: FAIL'; exception when others then r := r||text 'T11b transaction delete refused: true'; end;
  begin update bank_transactions set status='reversed' where id=t1; update bank_transactions set status='confirmed' where id=t1; r := r||text 'T11c reversed->confirmed: FAIL'; exception when others then r := r||text 'T11c illegal transition reversed->confirmed refused: true'; end;
  -- people
  insert into students(school_id,full_name) values (s[1],'طالب اختبار 1') returning id into st1;
  insert into students(school_id,full_name) values (s[1],'طالب اختبار 2') returning id into st2;
  insert into students(school_id,full_name) values (sx,'طالب خارجي') returning id into stx;
  insert into guardians(school_id,full_name) values (s[1],'ولي أمر اختبار') returning id into gd;
  insert into student_guardians(school_id,student_id,guardian_id,relationship) values (s[1],st1,gd,'father'),(s[1],st2,gd,'father');
  update bank_transactions set status='confirmed' where id=t2;
  insert into bank_receipt_groups(transaction_id,guardian_id,total_amount) values (t2,gd,1) returning id into g;
  r := r || format('T9a group total taken from bank txn: %s', (select total_amount=10000 from bank_receipt_groups where id=g));
  insert into bank_receipt_allocations(group_id,student_id,kind,amount) values (g,st1,'current',5000),(g,st2,'current',3000);
  begin insert into bank_receipt_allocations(group_id,student_id,kind,amount) values (g,st2,'credit',2000.01); r := r||text 'T9b over-allocation: FAIL'; exception when others then r := r||text 'T9b over-allocation refused: true'; end;
  insert into bank_receipt_allocations(group_id,student_id,kind,amount) values (g,st2,'credit',2000);
  r := r || format('T9c 5000+3000+2000 = full, unallocated 0: %s', (select allocated_amount=10000 and unallocated_amount=0 from bank_receipt_groups where id=g));
  begin insert into bank_receipt_allocations(group_id,student_id,kind,amount) values (g,stx,'current',1); r := r||text 'T4d out-of-scope student: FAIL'; exception when others then r := r||text 'T4d student outside org/guardian refused: true'; end;
  begin insert into bank_receipt_groups(transaction_id,total_amount) values (t2,1); r := r||text 'T6e second live group: FAIL'; exception when unique_violation then r := r||text 'T6e second live group for same txn refused: true'; end;
  begin update bank_receipt_groups set status='pending_approval' where id=g; update bank_receipt_groups set status='approved', approved_by=gen_random_uuid(), approved_at=now() where id=g; r := r||text 'T11d approve w/o match+posting: FAIL'; exception when others then r := r||text 'T11d approval without approved match & posted payments refused: true'; end;
  begin update bank_receipt_groups set status='approved', approved_by=gen_random_uuid(), approved_at=now() where id=g; r := r||text 'T11e draft->approved: FAIL'; exception when others then r := r||text 'T11e draft->approved skip refused: true'; end;
  insert into bank_transaction_matches(transaction_id,guardian_id,kind,status) values (t2,gd,'manual','possible') returning id into m;
  begin update bank_transaction_matches set status='approved', reviewed_by=gen_random_uuid(), decided_at=now() where id=m; r := r||text 'T11f possible->approved: FAIL'; exception when others then r := r||text 'T11f match possible->approved skip refused: true'; end;
  update bank_transaction_matches set status='confirmed' where id=m; update bank_transaction_matches set status='pending_approval' where id=m; update bank_transaction_matches set status='approved', reviewed_by=gen_random_uuid(), decided_at=now() where id=m;
  begin insert into bank_transaction_matches(transaction_id,kind,status) values (t2,'manual','possible') returning id into c; update bank_transaction_matches set status='confirmed' where id=c; update bank_transaction_matches set status='pending_approval' where id=c; update bank_transaction_matches set status='approved', reviewed_by=gen_random_uuid(), decided_at=now() where id=c; r := r||text 'T6f double approval: FAIL'; exception when unique_violation then r := r||text 'T6f second approved match for same txn refused: true'; end;
  begin insert into bank_transaction_matches(transaction_id,kind,status) values (t1,'manual','possible') returning id into c; update bank_transaction_matches set status='rejected' where id=c; r := r||text 'T11g reject w/o reason: FAIL'; exception when others then r := r||text 'T11g rejection requires reason: true'; end;
  -- links to existing manual payments (inside this rolled-back transaction only)
  insert into bank_collection_links(collection_id,transaction_id,via) values ('92c41237-93ae-4fbd-9448-739e5277c6f6',t3,'manual_match');
  begin insert into bank_collection_links(collection_id,transaction_id,via) values ('92c41237-93ae-4fbd-9448-739e5277c6f6',t1,'manual_match'); r := r||text 'T10a double link: FAIL'; exception when unique_violation then r := r||text 'T10a one payment linked to two bank txns refused: true'; end;
  update bank_transactions set status='confirmed' where id=t3;
  begin insert into bank_transaction_matches(transaction_id,kind,status,collection_id,reviewed_by,decided_at) values (t3,'manual','approved','6ce73a62-d827-44be-990f-2f8ebac2c243',gen_random_uuid(),now()); r := r||text 'T10b reversed payment link: FAIL'; exception when others then r := r||text 'T10b reversed manual payment cannot be linked: true'; end;
  -- claims
  insert into bank_transfer_claims(guardian_id,school_id,account_id,amount,transfer_date,claimed_ref,request_key) values (gd,s[1],acc[1],1000,'2026-12-09','CL-1',gen_random_uuid()) returning id into c;
  begin insert into bank_transfer_claims(guardian_id,school_id,account_id,amount,transfer_date,claimed_ref,request_key) values (gd,s[1],acc[1],1000,'2026-12-09','CL-1',gen_random_uuid()); r := r||text 'T6g duplicate claim: FAIL'; exception when unique_violation then r := r||text 'T6g duplicate proof for same ref refused: true'; end;
  insert into bank_transfer_claim_students(claim_id,student_id,amount) values (c,st1,600);
  begin insert into bank_transfer_claim_students(claim_id,student_id,amount) values (c,st2,500); r := r||text 'T9d claim split over amount: FAIL'; exception when others then r := r||text 'T9d claim split over transfer amount refused: true'; end;
  begin insert into bank_transfer_claims(guardian_id,school_id,account_id,amount,transfer_date,request_key) values (gd,s[2],acc[1],10,'2026-12-09',gen_random_uuid()); r := r||text 'T4e claim cross-school: FAIL'; exception when others then r := r||text 'T4e claim to another school account refused: true'; end;
  begin update bank_transfer_claims set status='approved' where id=c; r := r||text 'T11h claim submitted->approved: FAIL'; exception when others then r := r||text 'T11h claim cannot jump to approved: true'; end;
  r := r || format('T15 bank functions make no network calls: %s', not exists (select 1 from pg_proc where proname ~ '^_?bank' and prosrc ~* '(net\.|http)'));
  r := r || format('AUDIT status events recorded: %s', (select count(*) from bank_events where entity_id in (t1,t2,g,m))>0);
  r := r || format('NO payments created by bank layer: %s', not exists (select 1 from pg_proc where proname ~ '^_?bank' and prosrc ~* 'sf_collect\(|insert into sf_'));
  raise exception 'BANK_TEST_RESULTS %', array_to_string(r, ' | ');
end $$;
