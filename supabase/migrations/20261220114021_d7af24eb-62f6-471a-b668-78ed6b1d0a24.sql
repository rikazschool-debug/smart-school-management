grant insert,update on public.sf_payers to authenticated;
create policy payer_finance_insert on public.sf_payers for insert to authenticated with check(public._sf_ok(school_id,'collect') and exists(select 1 from public.students s where s.id=student_id and s.school_id=sf_payers.school_id));
create policy payer_finance_update on public.sf_payers for update to authenticated using(public._sf_ok(school_id,'collect')) with check(public._sf_ok(school_id,'collect') and exists(select 1 from public.students s where s.id=student_id and s.school_id=sf_payers.school_id));
alter function public.sf_payers_for(uuid) security invoker;
alter function public.sf_payer_save(uuid,text) security invoker;