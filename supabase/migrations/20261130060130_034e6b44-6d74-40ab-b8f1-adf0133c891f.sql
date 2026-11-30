create or replace function public._withdraw_student_status() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update students set status='withdrawn' where id=new.student_id and status='active'
    and not exists(select 1 from enrollments e where e.student_id=new.student_id and e.status='active');
  return new;
end $$;
revoke all on function public._withdraw_student_status() from public, anon, authenticated;
create trigger student_withdrawals_status after insert on public.student_withdrawals for each row execute function public._withdraw_student_status();