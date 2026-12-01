-- Test project only: owner/non-owner checks for school_year_structure_add/_rename/_remove and subject_save on real test schools.
-- Every change is undone: the block always ends by raising ROLLBACK-RESULTS with the outcome of each check. Run with the migration-free SQL runner.
DO $t$
DECLARE r text := ''; sch uuid := 'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'; y49 uuid := '59b4d685-e7eb-4005-a695-476ae790bed6'; y51 uuid := '9a4eaf31-1e3e-4043-b255-5ece87aeac9c';
 aj uuid := 'de63e722-3005-4897-8f89-f13c47d94378'; aj49 uuid := '260f0392-0235-4018-8190-55b3e2f2d6da'; st uuid; gr uuid; j jsonb; kg uuid; kg1 uuid; subj uuid;
BEGIN
 PERFORM set_config('request.jwt.claims', json_build_object('sub','d3e704be-32b4-4cce-9b8b-7e459d143783','role','authenticated')::text, true);
 PERFORM set_config('role','authenticated',true);
 BEGIN PERFORM school_year_structure_remove(sch,y49,'stage','e8aeaeed-04ba-4590-97f0-e0b4b08827e0'); r:=r||E'\nT1 FAIL removed used stage'; EXCEPTION WHEN others THEN r:=r||E'\nT1 used stage refused: '||SQLERRM; END;
 BEGIN PERFORM school_year_structure_remove(sch,y51,'grade','a84ca2e2-485d-47c5-b1b4-57f1f79dd57c'); r:=r||E'\nT2 FAIL removed grade with section'; EXCEPTION WHEN others THEN r:=r||E'\nT2 grade with section refused: '||SQLERRM; END;
 BEGIN PERFORM school_year_structure_add(sch,y49,'stage','الابتدائية',NULL,0); r:=r||E'\nT3 FAIL duplicate added'; EXCEPTION WHEN others THEN r:=r||E'\nT3 duplicate refused: '||SQLERRM; END;
 st := school_year_structure_add(sch,y51,'stage','مرحلة تجريبية',NULL,9);
 gr := school_year_structure_add(sch,y51,'grade','صف تجريبي',st,1);
 j := school_year_structure_rename(sch,y51,'grade',gr,'صف تجريبي مصحح'); r:=r||E'\nT4 grade rename mode='||(j->>'mode')||' same id='||(SELECT (name='صف تجريبي مصحح')::text FROM grades WHERE id=gr);
 j := school_year_structure_rename(sch,y51,'stage',st,'مرحلة مصححة'); r:=r||E'\nT5 stage rename mode='||(j->>'mode')||' structure shows='||(SELECT string_agg(e->>'name',',') FROM jsonb_array_elements(school_year_structure(sch,y51)->'stages') e WHERE e->>'id'=st::text);
 BEGIN PERFORM school_year_structure_remove(sch,y51,'stage',st); r:=r||E'\nT6 FAIL removed stage with grade'; EXCEPTION WHEN others THEN r:=r||E'\nT6 stage with grade refused: '||SQLERRM; END;
 PERFORM school_year_structure_remove(sch,y51,'grade',gr); PERFORM school_year_structure_remove(sch,y51,'stage',st);
 r:=r||E'\nT7 empty items removed; still listed='||(SELECT count(*) FROM jsonb_array_elements(school_year_structure(sch,y51)->'stages') e WHERE e->>'id'=st::text)||' definition kept='||(SELECT count(*) FROM stages WHERE id=st);
 j := school_year_structure_rename(sch,y51,'stage','2beee09a-6fa5-4e42-a59b-58920a18d215','��يا�� أطفال');
 r:=r||E'\nT8 shared rename mode='||(j->>'mode')||' 1451='||(SELECT e->>'name' FROM jsonb_array_elements(school_year_structure(sch,y51)->'stages') e WHERE e->>'id'='2beee09a-6fa5-4e42-a59b-58920a18d215')||' 1449='||(SELECT e->>'name' FROM jsonb_array_elements(school_year_structure(sch,y49)->'stages') e WHERE e->>'id'='2beee09a-6fa5-4e42-a59b-58920a18d215')||' definition='||(SELECT name FROM stages WHERE id='2beee09a-6fa5-4e42-a59b-58920a18d215');
 SELECT (e->>'id')::uuid INTO kg FROM jsonb_array_elements(school_year_structure(aj,aj49)->'stages') e LIMIT 1;
 SELECT (e->>'id')::uuid INTO kg1 FROM jsonb_array_elements(school_year_structure(aj,aj49)->'grades') e WHERE e->>'name'='KG1';
 r:=r||E'\nT9 Ajyal 1449 stages='||(SELECT string_agg(e->>'name',',') FROM jsonb_array_elements(school_year_structure(aj,aj49)->'stages') e)||' grades='||(SELECT string_agg(e->>'name',',') FROM jsonb_array_elements(school_year_structure(aj,aj49)->'grades') e);
 subj := subject_save(aj,aj49,kg,kg1,NULL,'الحلقة (اختبار)',NULL,NULL); r:=r||E'\nT10 KG course saved='||(subj IS NOT NULL);
 BEGIN PERFORM subject_save(aj,aj49,'e8aeaeed-04ba-4590-97f0-e0b4b08827e0','a84ca2e2-485d-47c5-b1b4-57f1f79dd57c',NULL,'مقرر خاطئ',NULL,NULL); r:=r||E'\nT11 FAIL foreign stage accepted'; EXCEPTION WHEN others THEN r:=r||E'\nT11 other school stage refused: '||SQLERRM; END;
 BEGIN PERFORM subject_save(aj,aj49,kg,'a84ca2e2-485d-47c5-b1b4-57f1f79dd57c',subj,'الحلقة (اختبار)',NULL,NULL); r:=r||E'\nT12 FAIL edit with foreign grade accepted'; EXCEPTION WHEN others THEN r:=r||E'\nT12 edit with foreign grade refused: '||SQLERRM; END;
 PERFORM set_config('request.jwt.claims', json_build_object('sub',gen_random_uuid(),'role','authenticated')::text, true);
 BEGIN PERFORM school_year_structure_rename(sch,y51,'stage','2beee09a-6fa5-4e42-a59b-58920a18d215','x'); r:=r||E'\nT13 FAIL non-owner renamed'; EXCEPTION WHEN others THEN r:=r||E'\nT13 non-owner refused: '||SQLERRM; END;
 BEGIN PERFORM school_year_structure_remove(sch,y51,'stage','2beee09a-6fa5-4e42-a59b-58920a18d215'); r:=r||E'\nT14 FAIL non-owner removed'; EXCEPTION WHEN others THEN r:=r||E'\nT14 non-owner refused: '||SQLERRM; END;
 RAISE EXCEPTION 'ROLLBACK-RESULTS:%', r;
END $t$;
