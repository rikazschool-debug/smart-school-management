-- Existing synthetic owner/account and debt only; no login minted and no payment persisted.
DO $t$
DECLARE st uuid := '9c56b95a-dbf8-4573-b974-832c64297d5d'; ob uuid := '15b980c2-0f71-46e4-a928-d4695a547bd1'; cid uuid; before_p jsonb; after_p jsonb;
BEGIN
 PERFORM set_config('request.jwt.claims','{"sub":"fcbafb12-9423-4a3b-8040-b3bc2cd314e6","role":"authenticated"}',true);
 SELECT to_jsonb(p) INTO before_p FROM sf_prices p WHERE id='5cfb3d52-cbab-4987-a607-b950ebc2a1ae';
 PERFORM set_config('role','service_role',true);
 IF (_sf_balance(ob)->>'remaining')::numeric<>1000 THEN RAISE EXCEPTION 'Initial balance is not 1000'; END IF;
 PERFORM set_config('role','authenticated',true);
 cid:=sf_collect(st,gen_random_uuid(),jsonb_build_object('method','cash','paid_at','2026-12-01','allocations',jsonb_build_array(jsonb_build_object('obligation_id',ob,'amount','400.00'))));
 SET CONSTRAINTS ALL IMMEDIATE;
 PERFORM set_config('role','service_role',true);
 SELECT to_jsonb(p) INTO after_p FROM sf_prices p WHERE id='5cfb3d52-cbab-4987-a607-b950ebc2a1ae';
 IF (_sf_balance(ob)->>'remaining')::numeric<>600 THEN RAISE EXCEPTION 'Remaining not 600'; END IF;
 IF (SELECT count(*) FROM sf_receipts WHERE collection_id=cid)<>1 THEN RAISE EXCEPTION 'Receipt count not one'; END IF;
 IF before_p IS DISTINCT FROM after_p THEN RAISE EXCEPTION 'Price changed'; END IF;
 RAISE EXCEPTION 'ROLLBACK-RESULTS: PASS closed-year cash 400; remaining 600; one internal receipt; original price unchanged';
END $t$;