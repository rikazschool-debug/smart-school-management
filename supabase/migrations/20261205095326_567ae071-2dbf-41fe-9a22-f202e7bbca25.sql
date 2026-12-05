alter table public.pc_disb_lines add column if not exists kind text;
update public.pc_disb_lines l set kind = d.kind from public.pc_disb d where d.id = l.disb_id and l.kind is null;
alter table public.pc_disb_lines alter column kind set not null;
alter table public.pc_disb_lines drop constraint if exists pc_disb_lines_kind_check;
alter table public.pc_disb_lines add constraint pc_disb_lines_kind_check check (kind in ('invoice','quote','gov','dues'));
alter table public.pc_disb add column if not exists pay_date date, add column if not exists commissioned_by uuid, add column if not exists commissioned_at timestamptz;

create or replace function public._pc_disb_json(d pc_disb, _uid uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('id', d.id, 'ref', d.ref, 'kind', d.kind, 'target', d.target, 'school_id', d.school_id,
    'school', (select name from schools where id=d.school_id), 'other_place', d.other_place, 'status', d.status, 'requested_total', d.requested_total, 'approved_total', d.approved_total,
    'creator', _pc_name(d.created_by), 'created_by', d.created_by, 'created_at', d.created_at, 'approved_by', _pc_name(d.approved_by), 'approved_at', d.approved_at,
    'pay_date', d.pay_date, 'commissioned_by', _pc_name(d.commissioned_by), 'commissioned_at', d.commissioned_at,
    'kinds', (select coalesce(jsonb_agg(distinct kind), '[]') from pc_disb_lines where disb_id=d.id and status<>'deleted'),
    'paid_at', d.paid_at, 'paid_by', _pc_name(d.paid_by), 'rev', d.rev,
    'current_total', (select coalesce(sum(amount),0) from pc_disb_lines where disb_id=d.id and status<>'deleted'),
    'pending', (select count(*) from pc_disb_lines where disb_id=d.id and status='pending'),
    'rejected', (select count(*) from pc_disb_lines where disb_id=d.id and status='rejected'),
    'approved_lines', (select count(*) from pc_disb_lines where disb_id=d.id and status='approved'),
    'active_lines', (select count(*) from pc_disb_lines where disb_id=d.id and status<>'deleted'))
$$;

create or replace function public.pc_disb_save(_org uuid, _d jsonb, _key uuid) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); d pc_disb; l jsonb; i int := 0; tot numeric := 0; amt numeric; lk text; first_kind text; v_target text := _d->>'target'; v_school uuid := nullif(_d->>'school_id','')::uuid; v_other text := nullif(btrim(coalesce(_d->>'other_place','')),'');
begin
  if _key is not null then select * into d from pc_disb where idem_key=_key; if d.id is not null then
    if d.created_by <> me then raise exception 'مفتاح مستخدم'; end if; return d.id; end if; end if;
  if not section_enabled(_org, 'finance') then raise exception 'القسم غير مفعّل'; end if;
  if not (_perm_staff(_org, me) or is_org_owner(_org)) then raise exception 'غير مصرح' using errcode='42501'; end if;
  if coalesce(v_target,'') not in ('branch','owner') then raise exception 'الجهة مطلوبة'; end if;
  if v_target = 'branch' then
    if v_school is not null then
      if school_org(v_school) is distinct from _org then raise exception 'اختر الفرع'; end if;
      if v_other is not null then raise exception 'اختر فرعًا مسجلًا أو اكتب مكانًا آخر، لا كليهما'; end if;
    elsif v_other is null or length(v_other) < 2 or length(v_other) > 200 then raise exception 'اختر الفرع أو اكتب المكان الآخر (حتى 200 حرف)'; end if;
  else v_school := null; v_other := null; end if;
  if jsonb_typeof(_d->'lines') is distinct from 'array' or jsonb_array_length(_d->'lines') = 0 or jsonb_array_length(_d->'lines') > 50 then raise exception 'أضف بندًا واحدًا على الأقل (حتى 50 بندًا)'; end if;
  for l in select * from jsonb_array_elements(_d->'lines') loop
    i := i + 1; lk := coalesce(nullif(l->>'kind',''), nullif(_d->>'kind',''));
    if coalesce(lk,'') not in ('invoice','quote','gov','dues') then raise exception 'نوع البند % مطلوب', i; end if;
    first_kind := coalesce(first_kind, lk);
  end loop;
  insert into pc_disb(org_id, ref, kind, target, school_id, other_place, created_by, idem_key) values (_org, _pc_ref(_org, 'disb', 'DR'), first_kind, v_target, v_school, v_other, me, _key) returning * into d;
  i := 0;
  for l in select * from jsonb_array_elements(_d->'lines') loop
    i := i + 1; amt := nullif(l->>'amount','')::numeric; lk := coalesce(nullif(l->>'kind',''), nullif(_d->>'kind',''));
    if amt is null or amt <= 0 or amt <> round(amt, 2) then raise exception 'مبلغ البند % غير صالح', i; end if;
    if length(btrim(coalesce(l->>'payee',''))) < 1 then raise exception 'رقم المفوتر / البنك مطلوب في البند %', i; end if;
    if length(btrim(coalesce(l->>'ref_no',''))) < 1 then raise exception 'رقم الفاتورة / الآيبان مطلوب في البند %', i; end if;
    if length(btrim(coalesce(l->>'description',''))) < 2 then raise exception 'وصف البند % مطلوب', i; end if;
    insert into pc_disb_lines(disb_id, pos, kind, payee, ref_no, amount, description, due_date)
      values (d.id, i, lk, btrim(l->>'payee'), btrim(l->>'ref_no'), amt, btrim(l->>'description'), nullif(l->>'due_date','')::date);
    tot := tot + amt;
  end loop;
  update pc_disb set requested_total=tot where id=d.id;
  perform _pc_log(_org, 'disb', d.id, 'submit', null, jsonb_build_object('total', tot, 'lines', i), null);
  return d.id;
end $$;

drop function if exists public.pc_disb_finalize(uuid, integer);
create or replace function public.pc_disb_finalize(_id uuid, _rev integer, _pay_date date) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); d pc_disb; tot numeric;
begin
  select * into d from pc_disb where id=_id for update;
  if d.id is null then raise exception 'الطلب غير موجود'; end if;
  if d.status = 'approved' then raise exception 'اعتُمد الطلب مسبقًا بواسطة % في %', _pc_name(d.approved_by), to_char(d.approved_at at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI'); end if;
  if not (is_org_owner(d.org_id) or is_platform_admin()) or (me = d.created_by and not is_platform_admin()) then raise exception 'الاعتماد لمدير النظام' using errcode='42501'; end if;
  if d.status <> 'running' then raise exception 'الطلب ليس جاريًا'; end if;
  if d.rev <> _rev then raise exception 'تغيّر الطلب؛ حدّث الصفحة'; end if;
  if _pay_date is null then raise exception 'تاريخ الصرف مطلوب'; end if;
  select sum(amount) into tot from pc_disb_lines where disb_id=_id and status='approved';
  if tot is null then raise exception 'لا يوجد بند معتمد'; end if;
  update pc_disb set status='approved', approved_total=tot, approved_by=me, approved_at=now(), pay_date=_pay_date, rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(d.org_id, 'disb', _id, 'approve', jsonb_build_object('status', 'running'), jsonb_build_object('status', 'approved', 'total', tot, 'pay_date', _pay_date), null);
  perform _pc_notify(d.created_by, d.school_id, 'اعتُمد طلب الصرف', d.ref || ' — ' || tot || ' ريال', 'pc-disb-ok:' || _id);
  return jsonb_build_object('total', tot, 'pay_date', _pay_date);
end $$;
revoke all on function public.pc_disb_finalize(uuid, integer, date) from public, anon;
grant execute on function public.pc_disb_finalize(uuid, integer, date) to authenticated;

create or replace function public._pc_disb_can_commission(d pc_disb, _uid uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select d.status='approved' and d.commissioned_at is null and _uid is not null
    and (_pc_disb_reviewer(d.org_id, _uid, d.school_id, d.target) or _pc_disb_payer(d.org_id, _uid, d.school_id, d.target))
    and ((_uid <> d.approved_by and _uid <> d.created_by) or is_platform_admin())
$$;
revoke all on function public._pc_disb_can_commission(pc_disb, uuid) from public, anon, authenticated;
grant execute on function public._pc_disb_can_commission(pc_disb, uuid) to service_role;

create or replace function public.pc_disb_commission(_id uuid, _rev integer) returns void language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); d pc_disb;
begin
  select * into d from pc_disb where id=_id for update;
  if d.id is null then raise exception 'الطلب غير موجود'; end if;
  if d.commissioned_at is not null then raise exception 'عُمّد الطلب مسبقًا بواسطة %', _pc_name(d.commissioned_by); end if;
  if d.status <> 'approved' then raise exception 'يُعمَّد الطلب بعد اعتماد مدير النظام'; end if;
  if not _pc_disb_can_commission(d, me) then raise exception 'لا تملك تعميد هذا الطلب' using errcode='42501'; end if;
  if d.rev <> _rev then raise exception 'تغيّر الطلب؛ حدّث الصفحة'; end if;
  update pc_disb set commissioned_by=me, commissioned_at=now(), rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(d.org_id, 'disb', _id, 'commission', null, jsonb_build_object('total', d.approved_total, 'pay_date', d.pay_date), null);
end $$;
revoke all on function public.pc_disb_commission(uuid, integer) from public, anon;
grant execute on function public.pc_disb_commission(uuid, integer) to authenticated;

create or replace function public.pc_disb_get(_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); d pc_disb; rv boolean;
begin
  select * into d from pc_disb where id=_id;
  if d.id is null then raise exception 'الطلب غير موجود' using errcode='42501'; end if;
  rv := _pc_disb_reviewer(d.org_id, me, d.school_id, d.target) and (me <> d.created_by or is_platform_admin());
  if not (rv or d.created_by = me or _pc_disb_reviewer(d.org_id, me, d.school_id, d.target) or d.status = 'approved' and _pc_disb_payer(d.org_id, me, d.school_id, d.target)) then raise exception 'الطلب غير موجود أو خارج نطاقك' using errcode='42501'; end if;
  return _pc_disb_json(d, me) || jsonb_build_object(
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'pos', l.pos, 'kind', l.kind, 'payee', l.payee, 'ref_no', l.ref_no, 'amount', l.amount, 'description', l.description,
        'due_date', l.due_date, 'status', l.status, 'approved_by', _pc_name(l.approved_by), 'approved_at', l.approved_at) order by l.pos)
      from pc_disb_lines l where l.disb_id=d.id), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', g.at, 'actor', _pc_name(g.actor), 'action', g.action, 'before', g.before, 'after', g.after, 'reason', g.reason) order by g.at)
      from pc_log g where g.entity='disb' and g.entity_id=d.id), '[]'),
    'can', jsonb_build_object('review', rv and d.status='running',
      'approve', d.status='running' and (is_org_owner(d.org_id) or is_platform_admin()) and (me <> d.created_by or is_platform_admin()),
      'commission', _pc_disb_can_commission(d, me),
      'pay', d.status='approved' and d.paid_at is null and (me <> d.created_by or is_platform_admin())
        and (is_org_owner(d.org_id) or perm_scope(d.org_id, me, 'procurement', 'disburse') is not null and (d.target='owner' and perm_scope(d.org_id, me, 'procurement','disburse')='org' or d.target='branch' and _pc_ok(d.org_id, me, 'disburse', d.school_id, null, null))),
      'cancel', d.status='running' and d.created_by=me and not exists(select 1 from pc_disb_lines where disb_id=d.id and status='approved')));
end $$;

create or replace function public.pc_disb_line_action(_line uuid, _action text, _d jsonb, _rev integer) returns void language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); l pc_disb_lines; d pc_disb; amt numeric; lk text;
begin
  select * into l from pc_disb_lines where id=_line for update;
  if l.id is null then raise exception 'البند غير موجود'; end if;
  select * into d from pc_disb where id=l.disb_id for update;
  if not _pc_disb_reviewer(d.org_id, me, d.school_id, d.target) or (me = d.created_by and not is_platform_admin()) then raise exception 'لا تملك مراجعة هذا الطلب' using errcode='42501'; end if;
  if d.status <> 'running' then raise exception 'الطلب ليس جاريًا'; end if;
  if d.rev <> _rev then raise exception 'تغيّر الطلب؛ حدّث الصفحة'; end if;
  if l.status = 'deleted' then raise exception 'البند محذوف'; end if;
  if _action = 'approve' then
    if l.status = 'approved' then raise exception 'البند معتمد مسبقًا'; end if;
    update pc_disb_lines set status='approved', approved_by=me, approved_at=now() where id=_line;
    perform _pc_log(d.org_id, 'disb', d.id, 'line_approve', null, jsonb_build_object('pos', l.pos, 'amount', l.amount), null);
  elsif _action = 'reject' then
    if l.status = 'rejected' then raise exception 'البند غير معتمد مسبقًا'; end if;
    update pc_disb_lines set status='rejected', approved_by=me, approved_at=now() where id=_line;
    perform _pc_log(d.org_id, 'disb', d.id, 'line_reject', null, jsonb_build_object('pos', l.pos, 'amount', l.amount), nullif(btrim(coalesce(_d->>'reason','')),''));
  elsif _action = 'edit' then
    amt := coalesce(nullif(_d->>'amount','')::numeric, l.amount);
    lk := coalesce(nullif(_d->>'kind',''), l.kind);
    if lk not in ('invoice','quote','gov','dues') then raise exception 'نوع البند غير صالح'; end if;
    if amt <= 0 or amt <> round(amt, 2) then raise exception 'مبلغ البند غير صالح'; end if;
    if length(btrim(coalesce(_d->>'payee', l.payee))) < 1 or length(btrim(coalesce(_d->>'ref_no', l.ref_no))) < 1 or length(btrim(coalesce(_d->>'description', l.description))) < 2 then raise exception 'بيانات البند ناقصة'; end if;
    update pc_disb_lines set kind=lk, payee=btrim(coalesce(_d->>'payee', payee)), ref_no=btrim(coalesce(_d->>'ref_no', ref_no)), amount=amt,
      description=btrim(coalesce(_d->>'description', description)), due_date=case when _d ? 'due_date' then nullif(_d->>'due_date','')::date else due_date end,
      status='pending', approved_by=null, approved_at=null, updated_by=me, updated_at=now() where id=_line;
    perform _pc_log(d.org_id, 'disb', d.id, 'line_edit',
      jsonb_build_object('pos', l.pos, 'kind', l.kind, 'payee', l.payee, 'ref_no', l.ref_no, 'amount', l.amount, 'description', l.description, 'due_date', l.due_date, 'status', l.status),
      (select jsonb_build_object('pos', x.pos, 'kind', x.kind, 'payee', x.payee, 'ref_no', x.ref_no, 'amount', x.amount, 'description', x.description, 'due_date', x.due_date, 'status', x.status) from pc_disb_lines x where x.id=_line), null);
  elsif _action = 'delete' then
    update pc_disb_lines set status='deleted', deleted_by=me, deleted_at=now() where id=_line;
    perform _pc_log(d.org_id, 'disb', d.id, 'line_delete', jsonb_build_object('pos', l.pos, 'kind', l.kind, 'payee', l.payee, 'ref_no', l.ref_no, 'amount', l.amount, 'description', l.description, 'due_date', l.due_date, 'status', l.status), null, nullif(btrim(coalesce(_d->>'reason','')),''));
  else raise exception 'إجراء غير معروف'; end if;
  update pc_disb set rev=rev+1, updated_at=now() where id=d.id;
end $$;