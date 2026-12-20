-- VPS parity: local tuition choices only; no Wafeq sending or production data changes.
drop function if exists public.student_import_fees(uuid,uuid,integer[],date,date);

create or replace function public._student_import_fees(
  _student uuid,
  _year uuid,
  _terms integer[],
  _due1 date,
  _due2 date
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  st public.students;
  b record;
  nd date;
  fees integer := 0;
  skipped integer := 0;
begin
  select * into st from public.students where id=_student;
  if st.id is null or not exists(
    select 1 from public.enrollments
    where student_id=st.id and school_id=st.school_id and year_id=_year and status='active'
  ) then raise exception 'الطالب غير مسكّن في هذا العام'; end if;
  if _terms is null or cardinality(_terms)=0 or not _terms <@ array[1,2] then
    raise exception 'حدّد الفصول الدراسية';
  end if;
  if exists(
    select 1 from public.sf_obligations o
    where o.student_id=st.id and o.year_id=_year and o.kind='tuition'
      and (
        o.accounting_confirmed
        or exists(
          select 1 from public.sf_allocations a
          join public.sf_collections c on c.id=a.collection_id
          where a.obligation_id=o.id and c.status<>'reversed'
        )
      )
  ) then raise exception 'لا تُعدّل رسومًا عليها سداد أو مرتبطة محاسبيًا'; end if;

  for b in
    select * from public.sf_obligations
    where student_id=st.id and year_id=_year and kind='tuition' and status='pending'
    order by term for update
  loop
    if not b.term = any(_terms) then
      update public.sf_obligations
      set status='void', amount=0, manual_override=true, updated_at=now()
      where id=b.id;
      perform _sf_event(
        b.school_id, st.id, 'intake_term_skip', b.id,
        jsonb_build_object('status',b.status,'amount',b.amount),
        jsonb_build_object('status','void','amount',0,'term',b.term),
        'الطالب مسجل لفصل واحد عبر الاستيراد'
      );
      skipped := skipped + 1;
    else
      fees := fees + 1;
      nd := case when b.term=1 then _due1 else _due2 end;
      if nd is not null and nd is distinct from b.due_date then
        update public.sf_obligations set due_date=nd, updated_at=now() where id=b.id;
        perform _sf_event(
          b.school_id, st.id, 'due_apply', b.id,
          jsonb_build_object('due_date',b.due_date),
          jsonb_build_object('due_date',nd),
          'تاريخ الاستحقاق المحدد للطالب عبر الاستيراد'
        );
      end if;
    end if;
  end loop;
  return jsonb_build_object('fees',fees,'skipped',skipped);
end $$;

revoke all on function public._student_import_fees(uuid,uuid,integer[],date,date) from public, anon, authenticated;
grant execute on function public._student_import_fees(uuid,uuid,integer[],date,date) to service_role;

comment on function public._student_import_fees(uuid,uuid,integer[],date,date) is
  'Service-only after caller-bound edit/place/enrollment checks; per-student import term/date choices with paid/accounting history protection and audit.';
