create table public.bank_iban_conflicts(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  school_id uuid not null references schools(id),
  source text not null check (source in ('legacy')),
  legacy_index int,
  conflicting_account uuid references bank_accounts(id),
  iban_last4 text not null,
  reason text not null,
  status text not null default 'held' check (status in ('held')),
  created_at timestamptz not null default now(),
  unique (school_id, source, legacy_index)
);
grant select on public.bank_iban_conflicts to authenticated;
grant all on public.bank_iban_conflicts to service_role;
alter table public.bank_iban_conflicts enable row level security;
create policy "owner reads iban conflicts" on public.bank_iban_conflicts for select to authenticated using (public.is_org_owner(org_id));

create or replace function public._bank_iban_norm(_i text) returns text language sql immutable set search_path=public as $$ select upper(regexp_replace(coalesce(_i,''),'\s','','g')) $$;

create or replace function public._bank_legacy_conflict(_org uuid,_school uuid,_iban text) returns boolean language sql stable security definer set search_path=public as $$
  select public._bank_iban_norm(_iban)<>'' and exists(select 1 from bank_accounts a where a.org_id=_org and a.school_id<>_school and a.is_active and not a.is_synthetic and public._bank_iban_norm(a.iban)=public._bank_iban_norm(_iban))
$$;
revoke execute on function public._bank_legacy_conflict(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public._bank_legacy_conflict(uuid,uuid,text) to service_role;

create or replace function public._bank_iban_school_guard() returns trigger language plpgsql security definer set search_path=public as $$ begin
  if new.is_active and not new.is_synthetic and exists(select 1 from bank_accounts a where a.id<>new.id and a.org_id=new.org_id and a.school_id<>new.school_id and a.is_active and not a.is_synthetic and public._bank_iban_norm(a.iban)=public._bank_iban_norm(new.iban)) then
    raise exception 'bank: iban already approved for another school' using errcode='23505';
  end if; return new; end $$;
create trigger bank_accounts_iban_school before insert or update on public.bank_accounts for each row execute function public._bank_iban_school_guard();

create or replace function public.bank_family_accounts() returns table(
  account_id uuid, org_id uuid, school_id uuid, school_name text, bank_id uuid, bank_code text, bank_name text, bank_name_en text,
  beneficiary text, iban text, account_number_masked text, logo_path text, notes text, currency text, structured boolean, proof_enabled boolean,
  legacy boolean, legacy_index int, review_required boolean
) language plpgsql stable security definer set search_path=public as $$ begin
  if public._bank_family_guardian() is null then raise exception 'not allowed' using errcode='42501'; end if;
  return query
  with eligible as (
    select distinct st.school_id from students st join student_guardians sg on sg.student_id=st.id and sg.verified and sg.can_follow
      join guardians g on g.id=sg.guardian_id and g.user_id=auth.uid()
    where st.status='active' or exists(select 1 from sf_obligations b where b.student_id=st.id and b.status<>'void')
  ), structured_rows as (
    select a.id,a.org_id,a.school_id,s.name school_name,b.id bank_id,b.code bank_code,b.name_ar,b.name_en,a.beneficiary_name,a.iban,
      public._bank_mask_account(a.account_number) account_number_masked,a.bank_logo_path,a.notes,a.currency
    from bank_accounts a join schools s on s.id=a.school_id and s.is_active join organizations o on o.id=a.org_id and o.is_active join banks b on b.id=a.bank_id
    where a.is_active and a.visible_to_guardian and not a.is_synthetic and a.school_id in(select school_id from eligible)
  ), legacy_rows as (
    select fp.org_id,fp.school_id,s.name school_name,j.ordinality-1 legacy_index,j.value
    from fin_branch_pay fp join schools s on s.id=fp.school_id and s.is_active join organizations o on o.id=fp.org_id and o.is_active
      cross join lateral jsonb_array_elements(fp.banks) with ordinality j
    where fp.school_id in(select school_id from eligible)
  )
  select a.id,a.org_id,a.school_id,a.school_name,a.bank_id,a.bank_code,a.name_ar,a.name_en,a.beneficiary_name,a.iban,a.account_number_masked,a.bank_logo_path,a.notes,a.currency,true,true,false,null::int,false from structured_rows a
  union all
  select null,l.org_id,l.school_id,l.school_name,null,null,coalesce(nullif(l.value->>'bank',''),'حساب بنكي'),null,
    nullif(l.value->>'holder',''),nullif(l.value->>'iban',''),null,null,null,'SAR',false,false,true,l.legacy_index::int,true
  from legacy_rows l where coalesce(l.value->>'iban','')<>''
    and not exists(select 1 from structured_rows a where a.school_id=l.school_id and a.iban=l.value->>'iban')
    and not public._bank_legacy_conflict(l.org_id,l.school_id,l.value->>'iban')
    and not exists(select 1 from bank_iban_conflicts c where c.school_id=l.school_id and c.source='legacy' and c.legacy_index=l.legacy_index)
  order by school_name,bank_name,legacy;
end $$;

create or replace function public.family_child(_student uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare st students; sc schools; guardian boolean; self boolean; sec uuid; tt uuid; r jsonb; fa fin_student_accounts; bp fin_branch_pay;
begin
  select * into st from students where id = _student;
  if st.id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  guardian := is_guardian_of(_student); self := is_student_self(_student);
  if not (guardian or self) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into sc from schools where id = st.school_id;
  select en.section_id into sec from enrollments en where en.student_id = st.id and en.status = 'active' order by en.start_date desc nulls last limit 1;
  select t.id into tt from timetables t where t.school_id = st.school_id and t.status = 'published' order by t.version desc limit 1;
  r := jsonb_build_object(
    'student', jsonb_build_object('id', st.id, 'name', st.full_name, 'csmart_no', st.csmart_no, 'school_id', st.school_id, 'school', sc.name,
      'section', (select se.name from sections se where se.id = sec), 'grade', (select gr.name from sections se join grades gr on gr.id = se.grade_id where se.id = sec)),
    'viewer', case when guardian then 'guardian' else 'student' end,
    'room', (select jsonb_build_object('id', sr.id, 'title', sr.title) from section_rooms sr where sr.section_id = sec),
    'timetable', coalesce((select jsonb_agg(jsonb_build_object('day', s.day, 'period', p.name, 'sort', p.sort_order, 'start', p.start_time, 'end', p.end_time,
        'subject', sj.name, 'teacher', te.full_name) order by s.day, p.sort_order)
      from timetable_slots s join periods p on p.id = s.period_id join courses c on c.id = s.course_id join subjects sj on sj.id = c.subject_id
      left join teachers te on te.id = s.teacher_id where s.timetable_id = tt and s.section_id = sec), '[]'::jsonb),
    'classrooms', coalesce((select jsonb_agg(jsonb_build_object('id', cl.id, 'title', cl.title, 'subject', sj.name) order by sj.name)
      from classrooms cl join courses c on c.id = cl.course_id join subjects sj on sj.id = c.subject_id
      where c.section_id = sec and cl.status = 'active'), '[]'::jsonb),
    'visits', case when guardian then coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'status', v.status, 'date', coalesce(v.conf_date, v.slot_date), 'time', coalesce(v.conf_time, v.slot_time), 'source', v.source) order by coalesce(v.conf_date, v.slot_date) desc)
      from gv_visits v where v.student_id = st.id and v.guardian_user = auth.uid()), '[]'::jsonb) end);
  if guardian then
    select * into fa from fin_student_accounts where student_id = st.id;
    select * into bp from fin_branch_pay where school_id = st.school_id;
    r := r || jsonb_build_object('finance', jsonb_build_object(
      'linked', fa.student_id is not null,
      'balance', fa.balance, 'currency', fa.currency, 'synced_at', fa.synced_at,
      'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', p.amount, 'paid_at', p.paid_at, 'ref', p.ref) order by p.paid_at desc) from fin_student_payments p where p.student_id = st.id), '[]'::jsonb),
      'banks', coalesce((select jsonb_agg(j.value order by j.ordinality) from jsonb_array_elements(coalesce(bp.banks,'[]'::jsonb)) with ordinality j
          where not public._bank_legacy_conflict(bp.org_id, bp.school_id, j.value->>'iban')
            and not exists(select 1 from bank_iban_conflicts c where c.school_id=bp.school_id and c.source='legacy' and c.legacy_index=j.ordinality-1)), '[]'::jsonb),
      'links', coalesce(bp.links, '[]'::jsonb), 'note', bp.note));
  end if;
  return r;
end $function$;

do $$ declare r record; cid uuid; begin
  for r in select fp.org_id, fp.school_id, j.ordinality-1 idx, j.value->>'iban' iban,
      (select a.id from bank_accounts a where a.org_id=fp.org_id and a.school_id<>fp.school_id and a.is_active and not a.is_synthetic and public._bank_iban_norm(a.iban)=public._bank_iban_norm(j.value->>'iban') limit 1) acc
    from fin_branch_pay fp cross join lateral jsonb_array_elements(fp.banks) with ordinality j
  loop
    continue when r.acc is null;
    insert into bank_iban_conflicts(org_id,school_id,source,legacy_index,conflicting_account,iban_last4,reason)
      values(r.org_id,r.school_id,'legacy',r.idx,r.acc,right(public._bank_iban_norm(r.iban),4),'full IBAN equals the approved account of another school; hidden from guardians pending owner review')
      on conflict do nothing returning id into cid;
    continue when cid is null;
    insert into bank_events(org_id,school_id,entity,entity_id,action,before_data,after_data,actor)
      values(r.org_id,r.school_id,'legacy_account',cid,'legacy_hidden_conflict',jsonb_build_object('legacy_index',r.idx,'visible',true),jsonb_build_object('legacy_index',r.idx,'visible',false,'conflicting_account',r.acc,'iban_last4',right(public._bank_iban_norm(r.iban),4)),null);
    perform public._notify(m.user_id, r.school_id, 'bank', 'تعارض في الحسابات البنكية', 'أُوقف عرض حساب نصي قديم لأن آيبانه الكامل يطابق حسابًا معتمدًا لمدرسة أخرى. يلزم مراجعتك.', '/app/banking', 'bank-iban-conflict-'||cid)
      from memberships m where m.org_id=r.org_id and m.role='org_owner' and m.is_active;
  end loop;
end $$;