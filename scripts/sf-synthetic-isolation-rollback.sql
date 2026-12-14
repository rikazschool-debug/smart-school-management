begin;
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6","role":"authenticated"}',true);
create temp table t as select s.id from students s where s.school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' and exists(select 1 from sf_obligations b where b.student_id=s.id) limit 1;
select 'before', sf_dashboard('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427')->>'net', jsonb_array_length(sf_report('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427')->'students');
update students set is_synthetic=true where id in (select id from t);
select 'after', sf_dashboard('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427')->>'net', jsonb_array_length(sf_report('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427')->'students');
rollback;
