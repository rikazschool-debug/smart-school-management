-- Authorized test project only; every write is rolled back by the final exception.
DO $t$
DECLARE sch uuid:='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'; closed uuid:='ea65dcb3-2aa6-43a0-987e-89c585ec0aaf';
 current_year uuid:='59b4d685-e7eb-4005-a695-476ae790bed6'; next_year uuid:='9a4eaf31-1e3e-4043-b255-5ece87aeac9c';
 p uuid:='b7a5cc52-7339-429f-a4d6-f80ee47791db'; transport uuid:='a34daf3b-18ba-45fd-bcd6-19a5778948e5';
 d uuid; dp jsonb; row record; g uuid; stage uuid; v uuid; j jsonb; n int; r text:='';
BEGIN
 PERFORM set_config('request.jwt.claims','{"sub":"d3e704be-32b4-4cce-9b8b-7e459d143783","role":"authenticated"}',true);
 PERFORM set_config('role','authenticated',true);
 BEGIN PERFORM sf_setup_save(sch,'price',jsonb_build_object('id',p,'term1',1,'term2',2,'status','draft')); RAISE EXCEPTION 'FAIL closed tuition edited';
 EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%العام مغلق%' THEN RAISE; END IF; r:=r||E'\n1 PASS closed tuition edit refused'; END;
 BEGIN PERFORM sf_setup_save(sch,'price',jsonb_build_object('id',transport,'term1',1,'term2',2,'status','draft')); RAISE EXCEPTION 'FAIL closed transport edited';
 EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%العام مغلق%' THEN RAISE; END IF; r:=r||E'\n2 PASS closed transport edit refused'; END;
 BEGIN PERFORM sf_price_due_save(p,current_date,current_date); RAISE EXCEPTION 'FAIL closed due edited';
 EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%العام مغلق%' THEN RAISE; END IF; r:=r||E'\n3 PASS closed price due refused'; END;
 BEGIN PERFORM sf_copy_prices(sch,next_year,closed); RAISE EXCEPTION 'FAIL copy into closed';
 EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%العام مغلق%' THEN RAISE; END IF; r:=r||E'\n4 PASS copy into closed refused even empty source'; END;
 n:=sf_copy_prices(sch,closed,next_year); IF n<>12 THEN RAISE EXCEPTION 'FAIL closed source copied % not 12',n; END IF;
 r:=r||E'\n5 PASS closed source copied 12 draft prices to preparing year';
 dp:=jsonb_build_object('year_key','العام الدراسي 1448/1449','name','LOCK-QA','value_type','percent','value',10,'starts','2020-01-01','ends','2099-12-31','kind','tuition','school_ids',jsonb_build_array(sch));
 BEGIN PERFORM sf_setup_save(sch,'discount',dp); RAISE EXCEPTION 'FAIL closed discount inserted';
 EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%العام مغلق%' THEN RAISE; END IF; r:=r||E'\n6 PASS closed discount creation refused'; END;
 d:=sf_setup_save(sch,'discount',dp||jsonb_build_object('year_key','1449/1450'));
 PERFORM set_config('role','service_role',true);
 UPDATE academic_years SET status='closed',is_current=false WHERE id=current_year;
 BEGIN UPDATE sf_prices SET term1=1 WHERE school_id=sch AND year_id=closed; RAISE EXCEPTION 'FAIL bulk closed update';
 EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%العام مغلق%' THEN RAISE; END IF; r:=r||E'\n7 PASS bulk closed update refused'; END;
 BEGIN UPDATE sf_discounts SET school_ids='{}',active=false WHERE id=d; RAISE EXCEPTION 'FAIL closed discount scope bypass';
 EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%العام مغلق%' THEN RAISE; END IF; r:=r||E'\n8 PASS old discount scope frozen'; END;
 -- One school closing the shared year cannot be bypassed via another open school.
 BEGIN INSERT INTO sf_discounts(org_id,year_key,name,value_type,value,starts,ends,kind,school_ids)
 VALUES(school_org(sch),'1449/1450','LOCK-SHARED','percent',10,'2020-01-01','2099-12-31','tuition','{}'); RAISE EXCEPTION 'FAIL shared closed discount';
 EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%العام م��لق%' THEN RAISE; END IF; r:=r||E'\n9 PASS shared discount cannot change closed school'; END;
 UPDATE academic_years SET status='current',is_current=true WHERE id=current_year;
 PERFORM set_config('role','authenticated',true);
 FOR row IN SELECT * FROM (VALUES(sch,current_year),(sch,next_year),('de63e722-3005-4897-8f89-f13c47d94378'::uuid,'260f0392-0235-4018-8190-55b3e2f2d6da'::uuid),('de63e722-3005-4897-8f89-f13c47d94378'::uuid,'9d3259d2-2d18-4a7e-9c2c-468df7087fba'::uuid)) x(s,y)
 LOOP
  SELECT (e->>'id')::uuid INTO g FROM jsonb_array_elements(school_year_structure(row.s,row.y)->'grades') e LIMIT 1;
  IF g IS NULL THEN
   stage:=school_year_structure_add(row.s,row.y,'stage','رياض الأطفال',NULL,0);
   g:=school_year_structure_add(row.s,row.y,'grade','KG1',stage,1);
  END IF;
  j:=sf_setup(row.s);
  SELECT (e->>'id')::uuid INTO v FROM jsonb_array_elements(j->'prices') e WHERE e->>'year_id'=row.y::text AND e->>'grade_id'=g::text AND e->>'kind'='tuition';
  v:=sf_setup_save(row.s,'price',jsonb_build_object('id',v,'year_id',row.y,'kind','tuition','grade_id',g,'term1',1234,'term2',5678,'status','draft'));
  j:=sf_setup(row.s);
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j->'prices') e WHERE e->>'id'=v::text AND (e->>'term1')::numeric=1234 AND (e->>'term2')::numeric=5678 AND e->>'year_id'=row.y::text) THEN RAISE EXCEPTION 'Tuition readback mismatch'; END IF;
  SELECT (e->>'id')::uuid INTO v FROM jsonb_array_elements(j->'prices') e WHERE e->>'year_id'=row.y::text AND e->>'transport_type'='outbound';
  v:=sf_setup_save(row.s,'price',jsonb_build_object('id',v,'year_id',row.y,'kind','transport','transport_type','outbound','term1',234,'term2',345,'status','draft'));
  d:=sf_setup_save(row.s,'discount',jsonb_build_object('year_key',(SELECT name FROM academic_years WHERE id=row.y),'name','LOCK-PARITY-'||row.s,'value_type','percent','value',7,'starts','2020-01-01','ends','2099-12-31','kind','tuition','school_ids',jsonb_build_array(row.s)));
  j:=sf_setup(row.s);
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j->'prices') e WHERE e->>'id'=v::text AND (e->>'term1')::numeric=234 AND (e->>'term2')::numeric=345) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j->'discounts') e WHERE e->>'id'=d::text AND (e->>'value')::numeric=7) THEN RAISE EXCEPTION 'Transport/discount readback mismatch'; END IF;
  r:=r||E'\nPASS tuition 1234/5678 transport 234/345 discount 7 readback: '||row.s||' / '||row.y;
 END LOOP;
 RAISE EXCEPTION 'ROLLBACK-RESULTS:%',r;
END $t$;