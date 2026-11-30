create or replace function public._withdraw_student_status() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update students set status='withdrawn' where id=new.student_id and status='active'
    and not exists(select 1 from enrollments e where e.student_id=new.student_id and e.status='active' and e.id<>new.enrollment_id);
  return new;
end $$;