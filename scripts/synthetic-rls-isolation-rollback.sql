begin;
select u from (select m.user_id u from memberships m where m.school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' and m.is_active and m.role='principal' limit 1) x \gset
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',:'u','role','authenticated')::text,true);
select 'staff', count(*) filter (where is_synthetic), count(*) from students where school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6","role":"authenticated"}',true);
select 'owner', count(*) filter (where is_synthetic), count(*) from students where school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
rollback;
