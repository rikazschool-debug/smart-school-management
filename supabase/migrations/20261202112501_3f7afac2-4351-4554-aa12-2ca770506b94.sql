
-- ===== suppliers =====
create table public.pc_suppliers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  vat_no text,
  activity text,
  phone1 text, phone2 text, phone3 text,
  notes text,
  active boolean not null default true,
  rev int not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, code)
);
create unique index pc_suppliers_name_uq on public.pc_suppliers (org_id, lower(btrim(name)));
grant all on public.pc_suppliers to service_role;
alter table public.pc_suppliers enable row level security;

alter table public.pc_custodies add column if not exists custody_type text check (custody_type in ('sustainable','exceptional')),
  add column if not exists supplier_id uuid references public.pc_suppliers(id),
  add column if not exists supplier_name text, add column if not exists supplier_vat text;
alter table public.pc_expenses add column if not exists supplier_id uuid references public.pc_suppliers(id),
  add column if not exists supplier_vat text, add column if not exists supplier_code text;

-- ===== disbursement requests =====
create table public.pc_disb (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  ref text not null,
  kind text not null check (kind in ('invoice','quote','gov','dues')),
  target text not null check (target in ('branch','owner')),
  school_id uuid references public.schools(id),
  status text not null default 'running' check (status in ('running','approved','cancelled')),
  requested_total numeric not null default 0,
  approved_total numeric,
  created_by uuid not null,
  approved_by uuid, approved_at timestamptz,
  paid_by uuid, paid_at timestamptz, paid_note text,
  rev int not null default 0,
  idem_key uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, ref)
);
create table public.pc_disb_lines (
  id uuid primary key default gen_random_uuid(),
  disb_id uuid not null references public.pc_disb(id) on delete cascade,
  pos int not null,
  payee text not null,
  ref_no text not null,
  amount numeric not null check (amount > 0),
  description text not null,
  due_date date,
  status text not null default 'pending' check (status in ('pending','approved','deleted')),
  approved_by uuid, approved_at timestamptz,
  updated_by uuid, updated_at timestamptz,
  deleted_by uuid, deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index pc_disb_lines_disb on public.pc_disb_lines(disb_id);
create index pc_disb_org on public.pc_disb(org_id, status);
grant all on public.pc_disb, public.pc_disb_lines to service_role;
alter table public.pc_disb enable row level security;
alter table public.pc_disb_lines enable row level security;

-- ===== helpers =====
create or replace function public._pc_sup_manage(_org uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_org_owner(_org) or perm_scope(_org, _uid, 'procurement', 'edit') = 'org' or perm_scope(_org, _uid, 'procurement', 'settings') is not null
$$;
create or replace function public._pc_sup_read(_org uuid, _uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_org_owner(_org) or perm_scope(_org, _uid, 'procurement', 'view') is not null or perm_scope(_org, _uid, 'procurement', 'create') is not null
$$;
create or replace function public._pc_sup_json(s pc_suppliers) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.id, 'code', s.code, 'name', s.name, 'vat_no', s.vat_no, 'activity', s.activity, 'phone1', s.phone1, 'phone2', s.phone2, 'phone3', s.phone3,
    'notes', s.notes, 'active', s.active, 'rev', s.rev,
    'linked', exists(select 1 from pc_custodies c where c.supplier_id=s.id) or exists(select 1 from pc_expenses e where e.supplier_id=s.id))
$$;
-- accountant (org view+export template) / approvers / reviewers / owner may decide payment requests
create or replace function public._pc_disb_reviewer(_org uuid, _uid uuid, _school uuid, _target text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if _uid is null then return false; end if;
  if is_org_owner(_org) then return true; end if;
  if perm_scope(_org, _uid, 'procurement', 'view') = 'org' and perm_scope(_org, _uid, 'procurement', 'export') = 'org' then return true; end if;
  if _target = 'owner' then
    return perm_scope(_org, _uid, 'procurement', 'approve') = 'org' or perm_scope(_org, _uid, 'procurement', 'review') = 'org';
  end if;
  return (perm_scope(_org, _uid, 'procurement', 'approve') is not null and _pc_ok(_org, _uid, 'approve', _school, null, null))
      or (perm_scope(_org, _uid, 'procurement', 'review') is not null and _pc_ok(_org, _uid, 'review', _school, null, null));
end $$;
create or replace function public._pc_bal(_custody uuid) returns numeric
language sql stable security definer set search_path = public as $$ select coalesce(sum(amount),0) from pc_moves where custody_id=_custody $$;

-- ===== supplier RPCs =====
create or replace function public.pc_supplier_list(_org uuid, _q text default null, _all boolean default true) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not _pc_sup_read(_org, auth.uid()) then raise exception 'غير مصرح' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(_pc_sup_json(s) order by s.code) from pc_suppliers s where s.org_id=_org and (_all or s.active)
    and (_q is null or btrim(_q)='' or s.name ilike '%'||btrim(_q)||'%' or s.code ilike '%'||btrim(_q)||'%' or coalesce(s.vat_no,'') ilike '%'||btrim(_q)||'%')), '[]');
end $$;

create or replace function public._pc_sup_check(_org uuid, _id uuid, _d jsonb) returns text
language plpgsql stable security definer set search_path = public as $$
declare n text := btrim(coalesce(_d->>'name','')); v text := nullif(btrim(coalesce(_d->>'vat_no','')),''); c text := nullif(btrim(coalesce(_d->>'code','')),''); p text;
begin
  if length(n) < 2 then return 'اسم المورد مطلوب'; end if;
  if v is not null and v !~ '^[0-9]{15}$' then return 'الرقم الضريبي 15 رقمًا'; end if;
  foreach p in array array[_d->>'phone1', _d->>'phone2', _d->>'phone3'] loop
    if nullif(btrim(coalesce(p,'')),'') is not null and btrim(p) !~ '^\+?[0-9 ]{7,20}$' then return 'رقم تواصل غير صالح: ' || p; end if;
  end loop;
  if exists(select 1 from pc_suppliers where org_id=_org and lower(btrim(name))=lower(n) and id is distinct from _id) then return 'اسم المورد مسجّل مسبقًا'; end if;
  if c is not null and exists(select 1 from pc_suppliers where org_id=_org and code=c and id is distinct from _id) then return 'رقم المورد مسجّل مسبقًا'; end if;
  return null;
end $$;

create or replace function public.pc_supplier_save(_org uuid, _id uuid, _d jsonb, _rev int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s pc_suppliers; err text; c text := nullif(btrim(coalesce(_d->>'code','')),'');
begin
  if not _pc_sup_manage(_org, me) then raise exception 'لا تملك صلاحية إدارة الموردين' using errcode='42501'; end if;
  err := _pc_sup_check(_org, _id, _d); if err is not null then raise exception '%', err; end if;
  if _id is null then
    insert into pc_suppliers(org_id, code, name, vat_no, activity, phone1, phone2, phone3, notes, created_by)
      values (_org, coalesce(c, _pc_ref(_org, 'supplier', 'SP')), btrim(_d->>'name'), nullif(btrim(coalesce(_d->>'vat_no','')),''), nullif(btrim(coalesce(_d->>'activity','')),''),
        nullif(btrim(coalesce(_d->>'phone1','')),''), nullif(btrim(coalesce(_d->>'phone2','')),''), nullif(btrim(coalesce(_d->>'phone3','')),''), nullif(btrim(coalesce(_d->>'notes','')),''), me)
      returning * into s;
    perform _pc_log(_org, 'supplier', s.id, 'create', null, to_jsonb(s), null);
  else
    select * into s from pc_suppliers where id=_id and org_id=_org for update;
    if s.id is null then raise exception 'المورد غير موجود'; end if;
    if s.rev <> _rev then raise exception 'تغيّر السجل؛ حدّث الصفحة'; end if;
    update pc_suppliers set code=coalesce(c, code), name=btrim(_d->>'name'), vat_no=nullif(btrim(coalesce(_d->>'vat_no','')),''), activity=nullif(btrim(coalesce(_d->>'activity','')),''),
      phone1=nullif(btrim(coalesce(_d->>'phone1','')),''), phone2=nullif(btrim(coalesce(_d->>'phone2','')),''), phone3=nullif(btrim(coalesce(_d->>'phone3','')),''),
      notes=nullif(btrim(coalesce(_d->>'notes','')),''), rev=rev+1, updated_at=now() where id=_id;
    perform _pc_log(_org, 'supplier', _id, 'update', to_jsonb(s), (select to_jsonb(x) from pc_suppliers x where id=_id), null);
    select * into s from pc_suppliers where id=_id;
  end if;
  return _pc_sup_json(s);
end $$;

create or replace function public.pc_supplier_set_active(_id uuid, _active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s pc_suppliers;
begin
  select * into s from pc_suppliers where id=_id for update;
  if s.id is null or not _pc_sup_manage(s.org_id, auth.uid()) then raise exception 'غير مصرح' using errcode='42501'; end if;
  update pc_suppliers set active=_active, rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(s.org_id, 'supplier', _id, case when _active then 'activate' else 'deactivate' end, jsonb_build_object('active', s.active), jsonb_build_object('active', _active), null);
end $$;

create or replace function public.pc_supplier_delete(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s pc_suppliers;
begin
  select * into s from pc_suppliers where id=_id for update;
  if s.id is null or not _pc_sup_manage(s.org_id, auth.uid()) then raise exception 'غير مصرح' using errcode='42501'; end if;
  if exists(select 1 from pc_custodies where supplier_id=_id) or exists(select 1 from pc_expenses where supplier_id=_id) then
    raise exception 'المورد مرتبط بعهدة أو فاتورة؛ أوقفه بدل حذفه'; end if;
  perform _pc_log(s.org_id, 'supplier', _id, 'delete', to_jsonb(s), null, null);
  delete from pc_suppliers where id=_id;
end $$;

-- import: _dry=true only validates; otherwise inserts valid new rows (existing code updates are not allowed through import)
create or replace function public.pc_supplier_import(_org uuid, _rows jsonb, _dry boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r jsonb; i int := 0; err text; out jsonb := '[]'; names text[] := '{}'; codes text[] := '{}'; ok int := 0; n text; c text;
begin
  if not _pc_sup_manage(_org, me) then raise exception 'لا تملك صلاحية إدارة الموردين' using errcode='42501'; end if;
  if jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) > 2000 then raise exception 'ملف غير صالح (حتى 2000 صف)'; end if;
  for r in select * from jsonb_array_elements(_rows) loop
    i := i + 1; n := lower(btrim(coalesce(r->>'name',''))); c := nullif(btrim(coalesce(r->>'code','')),'');
    err := _pc_sup_check(_org, null, r);
    if err is null and n = any(names) then err := 'اسم مكرر داخل الملف'; end if;
    if err is null and c is not null and c = any(codes) then err := 'رقم مورد مكرر داخل الملف'; end if;
    names := names || n; if c is not null then codes := codes || c; end if;
    out := out || jsonb_build_object('row', i, 'name', r->>'name', 'error', err);
    if err is null then ok := ok + 1; end if;
  end loop;
  if not _dry then
    if ok <> jsonb_array_length(_rows) then raise exception 'صحّح الصفوف غير الصالحة قبل الاعتماد'; end if;
    for r in select * from jsonb_array_elements(_rows) loop perform pc_supplier_save(_org, null, r, 0); end loop;
  end if;
  return jsonb_build_object('rows', out, 'valid', ok, 'total', jsonb_array_length(_rows), 'applied', not _dry);
end $$;

-- ===== custody edit / top-up / history =====
create or replace function public.pc_custody_update(_id uuid, _d jsonb, _rev int) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c pc_custodies; s pc_suppliers; b jsonb := '{}'; a jsonb := '{}';
  v_type text; v_purpose text; v_due date; v_sup uuid;
begin
  select * into c from pc_custodies where id=_id for update;
  if c.id is null then raise exception 'العهدة غير موجودة'; end if;
  if not ((c.status='draft' and me in (c.created_by, c.holder_id)) or (c.status not in ('closed','rejected','cancelled') and _pc_ok(c.org_id, me, 'edit', c.school_id, null, null) and (is_org_owner(c.org_id) or perm_scope(c.org_id, me, 'procurement','edit') in ('org','branch')))) then
    raise exception 'لا تملك تعديل هذه العهدة' using errcode='42501'; end if;
  if c.rev <> _rev then raise exception 'تغيّر السجل؛ حدّث الصفحة'; end if;
  v_type := case when _d ? 'custody_type' then nullif(_d->>'custody_type','') else c.custody_type end;
  if v_type is not null and v_type not in ('sustainable','exceptional') then raise exception 'نوع العهدة غير صالح'; end if;
  if c.custody_type is not null and v_type is null then raise exception 'نوع العهدة مطلوب'; end if;
  v_purpose := case when _d ? 'purpose' then btrim(_d->>'purpose') else c.purpose end;
  if length(coalesce(v_purpose,'')) < 3 then raise exception 'الغرض مطلوب'; end if;
  v_due := case when _d ? 'settle_due' then (_d->>'settle_due')::date else c.settle_due end;
  if v_due is distinct from c.settle_due and v_due < _pc_today() then raise exception 'موعد التسوية يجب ألا يسبق اليوم'; end if;
  v_sup := case when _d ? 'supplier_id' then nullif(_d->>'supplier_id','')::uuid else c.supplier_id end;
  if v_sup is not null and v_sup is distinct from c.supplier_id then
    select * into s from pc_suppliers where id=v_sup and org_id=c.org_id;
    if s.id is null or not s.active then raise exception 'المورد غير متاح'; end if;
  elsif v_sup is not null then select * into s from pc_suppliers where id=v_sup; end if;
  if v_type is distinct from c.custody_type then b := b || jsonb_build_object('custody_type', c.custody_type); a := a || jsonb_build_object('custody_type', v_type); end if;
  if v_purpose is distinct from c.purpose then b := b || jsonb_build_object('purpose', c.purpose); a := a || jsonb_build_object('purpose', v_purpose); end if;
  if v_due is distinct from c.settle_due then b := b || jsonb_build_object('settle_due', c.settle_due); a := a || jsonb_build_object('settle_due', v_due); end if;
  if v_sup is distinct from c.supplier_id then b := b || jsonb_build_object('supplier', c.supplier_name); a := a || jsonb_build_object('supplier', s.name); end if;
  if a = '{}' then return; end if;
  update pc_custodies set custody_type=v_type, purpose=v_purpose, settle_due=v_due, supplier_id=v_sup,
    supplier_name=case when v_sup is null then null else s.name end, supplier_vat=case when v_sup is null then null else s.vat_no end,
    rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(c.org_id, 'custody', _id, 'edit', b, a, nullif(btrim(coalesce(_d->>'reason','')),''));
end $$;

create or replace function public.pc_custody_topup(_id uuid, _amount numeric, _note text, _key uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c pc_custodies; m pc_moves; bal numeric;
begin
  if _key is null then raise exception 'مفتاح العملية مطلوب'; end if;
  select * into m from pc_moves where idem_key=_key;
  if m.id is not null then
    if m.actor is distinct from me then raise exception 'مفتاح مس��خد��'; end if;
    bal := (select coalesce(sum(amount),0) from pc_moves where custody_id=m.custody_id and (at, id) <= (m.at, m.id));
    return jsonb_build_object('move', m.id, 'before', bal - m.amount, 'after', bal, 'repeat', true);
  end if;
  select * into c from pc_custodies where id=_id for update;
  if c.id is null then raise exception 'العهدة غير موجودة'; end if;
  if not section_enabled(c.org_id, 'finance') or not _pc_ok(c.org_id, me, 'disburse', c.school_id, null, null) or perm_scope(c.org_id, me, 'procurement', 'disburse') is null and not is_org_owner(c.org_id) then
    raise exception 'لا تملك صلاحية تعزيز العهدة' using errcode='42501'; end if;
  if c.holder_id = me then raise exception 'لا يمكنك تعزيز عهدتك'; end if;
  if c.status not in ('disbursed','settling') then raise exception 'التعزيز لعهدة مصروفة مفتوحة فقط'; end if;
  if _amount is null or _amount <= 0 or _amount <> round(_amount, 2) then raise exception 'مبلغ التعزيز غير صالح'; end if;
  bal := _pc_bal(_id);
  insert into pc_moves(org_id, custody_id, kind, amount, ref, method, doc_date, note, actor, idem_key)
    values (c.org_id, _id, 'topup', _amount, c.ref, 'other', _pc_today(), coalesce(nullif(btrim(coalesce(_note,'')),''), 'تعزيز العهدة'), me, _key) returning * into m;
  update pc_custodies set amount = amount + _amount, rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(c.org_id, 'custody', _id, 'topup', jsonb_build_object('balance', bal), jsonb_build_object('balance', bal + _amount, 'amount', _amount, 'move', m.id), _note);
  perform _pc_notify(c.holder_id, c.school_id, 'عُزّزت عهدتك', c.ref || ' — ' || _amount || ' ريال', 'pc-topup:' || m.id);
  return jsonb_build_object('move', m.id, 'before', bal, 'after', bal + _amount, 'repeat', false);
end $$;

create or replace function public.pc_custody_history(_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); c pc_custodies;
begin
  select * into c from pc_custodies where id=_id;
  if c.id is null or not _pc_ok(c.org_id, me, 'view', c.school_id, c.holder_id, c.created_by) then raise exception 'العهدة غير موجودة أو خارج نطاقك' using errcode='42501'; end if;
  return jsonb_build_object(
    'custody_type', c.custody_type, 'supplier_id', c.supplier_id, 'supplier_name', c.supplier_name, 'supplier_vat', c.supplier_vat, 'rev', c.rev,
    'balance', _pc_bal(_id),
    'can_edit', (c.status='draft' and me in (c.created_by, c.holder_id)) or (c.status not in ('closed','rejected','cancelled') and _pc_ok(c.org_id, me, 'edit', c.school_id, null, null) and (is_org_owner(c.org_id) or perm_scope(c.org_id, me, 'procurement','edit') in ('org','branch'))),
    'can_topup', c.status in ('disbursed','settling') and c.holder_id <> me and section_enabled(c.org_id,'finance') and (is_org_owner(c.org_id) or (perm_scope(c.org_id, me, 'procurement','disburse') is not null and _pc_ok(c.org_id, me, 'disburse', c.school_id, null, null))),
    'moves', coalesce((select jsonb_agg(x order by x->>'at', x->>'id') from (
        select jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount, 'note', m.note, 'at', m.at, 'actor', _pc_name(m.actor),
          'after', sum(m.amount) over w, 'before', sum(m.amount) over w - m.amount) x
        from pc_moves m where m.custody_id=_id window w as (order by m.at, m.id)) y), '[]'),
    'edits', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'actor', _pc_name(l.actor), 'action', l.action, 'before', l.before, 'after', l.after, 'reason', l.reason) order by l.at)
        from pc_log l where l.entity='custody' and l.entity_id=_id and l.action in ('edit','create')), '[]'));
end $$;

-- custody supplier at creation goes through pc_custody_update (draft, by creator)

-- purchases: supplier snapshot via the existing extension hook
create or replace function public._pc_expense_supplier(_eid uuid, _d jsonb, _new boolean) returns void
language plpgsql security definer set search_path = public as $$
declare e pc_expenses; s pc_suppliers; v uuid := nullif(_d->>'supplier_id','')::uuid;
begin
  select * into e from pc_expenses where id=_eid;
  if v is null then
    if _new then return; end if;
    update pc_expenses set supplier_id=null, supplier_vat=null, supplier_code=null where id=_eid; return;
  end if;
  select * into s from pc_suppliers where id=v and org_id=e.org_id;
  if s.id is null then raise exception 'المورد غير موجود'; end if;
  if not s.active and v is distinct from e.supplier_id then raise exception 'المورد موقوف'; end if;
  update pc_expenses set supplier_id=s.id, supplier=s.name, supplier_vat=s.vat_no, supplier_code=s.code where id=_eid;
end $$;

create or replace function public._pc_expense_ext(_eid uuid, _d jsonb, _new boolean)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare e pc_expenses; fid uuid; flds jsonb; pr pc_requests; v uuid := nullif(_d->>'purchase_request_id','')::uuid; l jsonb; i int := 0; nl pc_need_lines; q numeric; cat uuid;
begin
  select * into e from pc_expenses where id=_eid;
  if _new then
    select id into fid from pc_forms where org_id=e.org_id and status='published';
    update pc_expenses set form_id=fid where id=_eid;
  else fid := e.form_id; end if;
  select fields into flds from pc_forms where id=fid;
  if v is not null then
    select * into pr from pc_requests where id=v;
    if pr.id is null or pr.org_id <> e.org_id then raise exception 'الطلب المرتبط غير صالح'; end if;
    if pr.kind = 'purchase' then
      if pr.status <> 'approved' or (pr.custody_id is not null and pr.custody_id is distinct from e.custody_id) then raise exception 'طلب الشراء المسبق غير صالح أو غير معتمد'; end if;
    elsif pr.kind = 'need' then
      if pr.status <> 'in_progress' or pr.assigned_to is distinct from e.created_by then raise exception 'طلب الاحتياج ليس مسندًا إليك أو ليس قيد التنفيذ'; end if;
      if e.corrects_id is not null then raise exception 'لا يُربط التصحيح بطلب احتياج'; end if;
      if pr.school_id is distinct from e.benefit_school_id and pr.school_id is distinct from e.school_id then raise exception 'الفاتورة لفرع غير فرع طلب الاحتياج'; end if;
    else raise exception 'الطلب المرتبط غير صالح'; end if;
  end if;
  update pc_expense_lines set need_line_id=null, qty=null, category_id=null where expense_id=_eid;
  if jsonb_typeof(_d->'lines') = 'array' then
    for l in select * from jsonb_array_elements(_d->'lines') loop
      i := i + 1;
      cat := nullif(l->>'category_id','')::uuid; q := nullif(l->>'qty','')::numeric;
      if cat is not null and not exists(select 1 from pc_categories where id=cat and org_id=e.org_id) then raise exception 'تصنيف البند % غير صالح', i; end if;
      if q is not null and (q <= 0 or q <> round(q,2)) then raise exception 'كمية البند % غير صالحة', i; end if;
      if nullif(l->>'need_line_id','') is not null then
        select * into nl from pc_need_lines where id=(l->>'need_line_id')::uuid;
        if nl.id is null or v is null or nl.request_id <> v or pr.kind <> 'need' then raise exception 'البند % مرتبط ببند خارج طلب الاحتياج', i; end if;
        if q is null then raise exception 'كمية البند % مطلوبة لربطه بالاحتياج', i; end if;
        cat := coalesce(cat, nl.category_id);
      end if;
      update pc_expense_lines set need_line_id=nullif(l->>'need_line_id','')::uuid, qty=q, category_id=cat where expense_id=_eid and ord=i;
    end loop;
  end if;
  if pr.kind = 'need' then
    if not exists(select 1 from pc_expense_lines where expense_id=_eid and need_line_id is not null) then raise exception 'اربط بندًا واحدًا على الأقل ببنود طلب الاحتياج'; end if;
    for nl in select n.* from pc_need_lines n where n.request_id=v and n.id in (select need_line_id from pc_expense_lines where expense_id=_eid) loop
      if _pc_need_used_excl(nl.id, _eid) + (select sum(qty) from pc_expense_lines where expense_id=_eid and need_line_id=nl.id) > nl.qty then raise exception 'الكمية لبند «%» تتجاوز المتبقي (% من %)', nl.description, nl.qty - _pc_need_used_excl(nl.id, _eid), nl.qty; end if;
    end loop;
  end if;
  update pc_expenses set custom=_pc_check_answers(flds, coalesce(_d->'custom','{}'), false, _eid), purchase_request_id=v where id=_eid;
  perform _pc_expense_supplier(_eid, _d, _new);
end $function$;

-- ===== payment requests =====
create or replace function public._pc_disb_json(d pc_disb, _uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', d.id, 'ref', d.ref, 'kind', d.kind, 'target', d.target, 'school_id', d.school_id,
    'school', (select name from schools where id=d.school_id), 'status', d.status, 'requested_total', d.requested_total, 'approved_total', d.approved_total,
    'creator', _pc_name(d.created_by), 'created_by', d.created_by, 'created_at', d.created_at, 'approved_by', _pc_name(d.approved_by), 'approved_at', d.approved_at,
    'paid_at', d.paid_at, 'paid_by', _pc_name(d.paid_by), 'rev', d.rev,
    'current_total', (select coalesce(sum(amount),0) from pc_disb_lines where disb_id=d.id and status<>'deleted'),
    'pending', (select count(*) from pc_disb_lines where disb_id=d.id and status='pending'))
$$;

create or replace function public.pc_disb_save(_org uuid, _d jsonb, _key uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d pc_disb; l jsonb; i int := 0; tot numeric := 0; amt numeric; v_target text := _d->>'target'; v_school uuid := nullif(_d->>'school_id','')::uuid;
begin
  if _key is not null then select * into d from pc_disb where idem_key=_key; if d.id is not null then
    if d.created_by <> me then raise exception 'مفتاح مستخدم'; end if; return d.id; end if; end if;
  if not section_enabled(_org, 'finance') then raise exception 'القسم غير مفعّل'; end if;
  if not (_perm_staff(_org, me) or is_org_owner(_org)) then raise exception 'غير مصرح' using errcode='42501'; end if;
  if coalesce(_d->>'kind','') not in ('invoice','quote','gov','dues') then raise exception 'نوع الطلب مطلوب'; end if;
  if coalesce(v_target,'') not in ('branch','owner') then raise exception 'الجهة مطلوبة'; end if;
  if v_target = 'branch' then
    if v_school is null or school_org(v_school) is distinct from _org then raise exception 'اختر الفرع'; end if;
  else v_school := null; end if;
  if jsonb_typeof(_d->'lines') is distinct from 'array' or jsonb_array_length(_d->'lines') = 0 or jsonb_array_length(_d->'lines') > 50 then raise exception 'أضف بندًا واحدًا على الأقل (حتى 50 بندًا)'; end if;
  insert into pc_disb(org_id, ref, kind, target, school_id, created_by, idem_key) values (_org, _pc_ref(_org, 'disb', 'DR'), _d->>'kind', v_target, v_school, me, _key) returning * into d;
  for l in select * from jsonb_array_elements(_d->'lines') loop
    i := i + 1; amt := nullif(l->>'amount','')::numeric;
    if amt is null or amt <= 0 or amt <> round(amt, 2) then raise exception 'مبلغ البند % غير صالح', i; end if;
    if length(btrim(coalesce(l->>'payee',''))) < 1 then raise exception 'رقم المفوتر / البنك مطلوب في البند %', i; end if;
    if length(btrim(coalesce(l->>'ref_no',''))) < 1 then raise exception 'رقم الفاتورة / الآيبان مطلوب في البند %', i; end if;
    if length(btrim(coalesce(l->>'description',''))) < 2 then raise exception 'وصف البند % مطلوب', i; end if;
    insert into pc_disb_lines(disb_id, pos, payee, ref_no, amount, description, due_date)
      values (d.id, i, btrim(l->>'payee'), btrim(l->>'ref_no'), amt, btrim(l->>'description'), nullif(l->>'due_date','')::date);
    tot := tot + amt;
  end loop;
  update pc_disb set requested_total=tot where id=d.id;
  perform _pc_log(_org, 'disb', d.id, 'submit', null, jsonb_build_object('total', tot, 'lines', i), null);
  return d.id;
end $$;

create or replace function public.pc_disb_list(_org uuid, _mine boolean, _status text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not (_perm_staff(_org, me) or is_org_owner(_org)) then raise exception 'غير مصرح' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(_pc_disb_json(d, me) order by d.created_at desc) from pc_disb d where d.org_id=_org
    and (_status is null or d.status=_status)
    and (case when _mine then d.created_by=me else _pc_disb_reviewer(_org, me, d.school_id, d.target) end)), '[]');
end $$;

create or replace function public.pc_disb_get(_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); d pc_disb; rv boolean;
begin
  select * into d from pc_disb where id=_id;
  if d.id is null then raise exception 'الطلب غير موجود' using errcode='42501'; end if;
  rv := _pc_disb_reviewer(d.org_id, me, d.school_id, d.target) and me <> d.created_by;
  if not (rv or d.created_by = me or _pc_disb_reviewer(d.org_id, me, d.school_id, d.target)) then raise exception 'الطلب غير موجود أو خارج نطاقك' using errcode='42501'; end if;
  return _pc_disb_json(d, me) || jsonb_build_object(
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'pos', l.pos, 'payee', l.payee, 'ref_no', l.ref_no, 'amount', l.amount, 'description', l.description,
        'due_date', l.due_date, 'status', l.status, 'approved_by', _pc_name(l.approved_by), 'approved_at', l.approved_at) order by l.pos)
      from pc_disb_lines l where l.disb_id=d.id and (rv or l.status<>'deleted' or true)), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', g.at, 'actor', _pc_name(g.actor), 'action', g.action, 'before', g.before, 'after', g.after, 'reason', g.reason) order by g.at)
      from pc_log g where g.entity='disb' and g.entity_id=d.id), '[]'),
    'can', jsonb_build_object('review', rv and d.status='running', 'pay', d.status='approved' and d.paid_at is null and me <> d.created_by
        and (is_org_owner(d.org_id) or perm_scope(d.org_id, me, 'procurement', 'disburse') is not null and (d.target='owner' and perm_scope(d.org_id, me, 'procurement','disburse')='org' or d.target='branch' and _pc_ok(d.org_id, me, 'disburse', d.school_id, null, null))),
      'cancel', d.status='running' and d.created_by=me and not exists(select 1 from pc_disb_lines where disb_id=d.id and status='approved')));
end $$;

create or replace function public.pc_disb_line_action(_line uuid, _action text, _d jsonb, _rev int) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l pc_disb_lines; d pc_disb; amt numeric;
begin
  select * into l from pc_disb_lines where id=_line for update;
  if l.id is null then raise exception 'البند غير موجود'; end if;
  select * into d from pc_disb where id=l.disb_id for update;
  if not _pc_disb_reviewer(d.org_id, me, d.school_id, d.target) or me = d.created_by then raise exception 'لا تملك مراجعة هذا الطلب' using errcode='42501'; end if;
  if d.status <> 'running' then raise exception 'الطلب ليس جاريًا'; end if;
  if d.rev <> _rev then raise exception 'تغيّر الطلب؛ حدّث الصفحة'; end if;
  if l.status = 'deleted' then raise exception 'البند محذوف'; end if;
  if _action = 'approve' then
    if l.status = 'approved' then raise exception 'البند معتمد مسبقًا'; end if;
    update pc_disb_lines set status='approved', approved_by=me, approved_at=now() where id=_line;
    perform _pc_log(d.org_id, 'disb', d.id, 'line_approve', null, jsonb_build_object('pos', l.pos, 'amount', l.amount), null);
  elsif _action = 'edit' then
    amt := coalesce(nullif(_d->>'amount','')::numeric, l.amount);
    if amt <= 0 or amt <> round(amt, 2) then raise exception 'مبلغ البند غير صالح'; end if;
    if length(btrim(coalesce(_d->>'payee', l.payee))) < 1 or length(btrim(coalesce(_d->>'ref_no', l.ref_no))) < 1 or length(btrim(coalesce(_d->>'description', l.description))) < 2 then raise exception 'بيانات البند ناقصة'; end if;
    update pc_disb_lines set payee=btrim(coalesce(_d->>'payee', payee)), ref_no=btrim(coalesce(_d->>'ref_no', ref_no)), amount=amt,
      description=btrim(coalesce(_d->>'description', description)), due_date=case when _d ? 'due_date' then nullif(_d->>'due_date','')::date else due_date end,
      status='pending', approved_by=null, approved_at=null, updated_by=me, updated_at=now() where id=_line;
    perform _pc_log(d.org_id, 'disb', d.id, 'line_edit',
      jsonb_build_object('pos', l.pos, 'payee', l.payee, 'ref_no', l.ref_no, 'amount', l.amount, 'description', l.description, 'due_date', l.due_date, 'status', l.status),
      (select jsonb_build_object('pos', x.pos, 'payee', x.payee, 'ref_no', x.ref_no, 'amount', x.amount, 'description', x.description, 'due_date', x.due_date, 'status', x.status) from pc_disb_lines x where x.id=_line), null);
  elsif _action = 'delete' then
    update pc_disb_lines set status='deleted', deleted_by=me, deleted_at=now() where id=_line;
    perform _pc_log(d.org_id, 'disb', d.id, 'line_delete', jsonb_build_object('pos', l.pos, 'payee', l.payee, 'ref_no', l.ref_no, 'amount', l.amount, 'description', l.description, 'due_date', l.due_date, 'status', l.status), null, nullif(btrim(coalesce(_d->>'reason','')),''));
  else raise exception 'إجراء غير معروف'; end if;
  update pc_disb set rev=rev+1, updated_at=now() where id=d.id;
end $$;

create or replace function public.pc_disb_finalize(_id uuid, _rev int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d pc_disb; tot numeric;
begin
  select * into d from pc_disb where id=_id for update;
  if d.id is null then raise exception 'الطلب غير موجود'; end if;
  if d.status = 'approved' then raise exception 'اعتُمد الطلب مسبقًا بواسطة % في %', _pc_name(d.approved_by), to_char(d.approved_at at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI'); end if;
  if not _pc_disb_reviewer(d.org_id, me, d.school_id, d.target) or me = d.created_by then raise exception 'لا تملك اعتماد هذا الطلب' using errcode='42501'; end if;
  if d.status <> 'running' then raise exception 'الطلب ليس جاريًا'; end if;
  if d.rev <> _rev then raise exception 'تغيّر الطلب؛ حدّث الصفحة'; end if;
  if exists(select 1 from pc_disb_lines where disb_id=_id and status='pending') then raise exception 'اعتمد أو احذف كل البنود قبل الاعتماد النهائي'; end if;
  select sum(amount) into tot from pc_disb_lines where disb_id=_id and status='approved';
  if tot is null then raise exception 'لا يوجد بند معتمد'; end if;
  update pc_disb set status='approved', approved_total=tot, approved_by=me, approved_at=now(), rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(d.org_id, 'disb', _id, 'approve', jsonb_build_object('status', 'running'), jsonb_build_object('status', 'approved', 'total', tot), null);
  perform _pc_notify(d.created_by, d.school_id, 'اعتُمد طلب الصرف', d.ref || ' — ' || tot || ' ريال', 'pc-disb-ok:' || _id);
  return jsonb_build_object('total', tot);
end $$;

create or replace function public.pc_disb_pay(_id uuid, _note text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d pc_disb;
begin
  select * into d from pc_disb where id=_id for update;
  if d.id is null then raise exception 'الطلب غير موجود'; end if;
  if d.paid_at is not null then raise exception 'سُجّل الدفع مسبقًا'; end if;
  if d.status <> 'approved' then raise exception 'يُسجَّل الدفع بعد الاعتماد النهائي فقط'; end if;
  if me = d.created_by or not (is_org_owner(d.org_id) or perm_scope(d.org_id, me, 'procurement', 'disburse') is not null and (d.target='owner' and perm_scope(d.org_id, me, 'procurement','disburse')='org' or d.target='branch' and _pc_ok(d.org_id, me, 'disburse', d.school_id, null, null))) then
    raise exception 'لا تملك تسجيل الدفع' using errcode='42501'; end if;
  update pc_disb set paid_at=now(), paid_by=me, paid_note=nullif(btrim(coalesce(_note,'')),''), rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(d.org_id, 'disb', _id, 'paid', null, jsonb_build_object('amount', d.approved_total), _note);
end $$;

create or replace function public.pc_disb_cancel(_id uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d pc_disb;
begin
  select * into d from pc_disb where id=_id for update;
  if d.id is null or d.created_by <> me then raise exception 'غير مصرح' using errcode='42501'; end if;
  if d.status <> 'running' or exists(select 1 from pc_disb_lines where disb_id=_id and status='approved') then raise exception 'لا يُلغى الطلب بعد بدء اعتماده'; end if;
  update pc_disb set status='cancelled', rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(d.org_id, 'disb', _id, 'cancel', null, null, _reason);
end $$;

-- ===== overview =====
create or replace function public.pc_overview(_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not (is_org_owner(_org) or perm_scope(_org, me, 'procurement', 'view') is not null) then raise exception 'غير مصرح' using errcode='42501'; end if;
  return jsonb_build_object(
    'custody_balance', (select coalesce(sum(m.amount),0) from pc_moves m join pc_custodies c on c.id=m.custody_id where c.org_id=_org and c.status in ('disbursed','settling') and _pc_ok(_org, me, 'view', c.school_id, c.holder_id, c.created_by)),
    'open_custodies', (select count(*) from pc_custodies c where c.org_id=_org and c.status in ('disbursed','settling') and _pc_ok(_org, me, 'view', c.school_id, c.holder_id, c.created_by)),
    'topups', (select coalesce(sum(m.amount),0) from pc_moves m join pc_custodies c on c.id=m.custody_id where c.org_id=_org and m.kind='topup' and _pc_ok(_org, me, 'view', c.school_id, c.holder_id, c.created_by)),
    'topup_count', (select count(*) from pc_moves m join pc_custodies c on c.id=m.custody_id where c.org_id=_org and m.kind='topup' and _pc_ok(_org, me, 'view', c.school_id, c.holder_id, c.created_by)),
    'purchases', (select coalesce(sum(e.total),0) from pc_expenses e where e.org_id=_org and e.status='approved' and _pc_ok(_org, me, 'view', e.school_id, null, e.created_by)),
    'purchase_count', (select count(*) from pc_expenses e where e.org_id=_org and e.status='approved' and _pc_ok(_org, me, 'view', e.school_id, null, e.created_by)),
    'disb_running', (select count(*) from pc_disb d where d.org_id=_org and d.status='running' and _pc_disb_reviewer(_org, me, d.school_id, d.target)));
end $$;

-- ===== grants =====
revoke all on function public._pc_sup_manage(uuid,uuid), public._pc_sup_read(uuid,uuid), public._pc_sup_json(pc_suppliers), public._pc_disb_reviewer(uuid,uuid,uuid,text),
  public._pc_bal(uuid), public._pc_sup_check(uuid,uuid,jsonb), public._pc_expense_supplier(uuid,jsonb,boolean), public._pc_disb_json(pc_disb,uuid) from public, anon, authenticated;
grant execute on function public._pc_sup_manage(uuid,uuid), public._pc_sup_read(uuid,uuid), public._pc_sup_json(pc_suppliers), public._pc_disb_reviewer(uuid,uuid,uuid,text),
  public._pc_bal(uuid), public._pc_sup_check(uuid,uuid,jsonb), public._pc_expense_supplier(uuid,jsonb,boolean), public._pc_disb_json(pc_disb,uuid) to service_role;
revoke all on function public.pc_supplier_list(uuid,text,boolean), public.pc_supplier_save(uuid,uuid,jsonb,int), public.pc_supplier_set_active(uuid,boolean), public.pc_supplier_delete(uuid),
  public.pc_supplier_import(uuid,jsonb,boolean), public.pc_custody_update(uuid,jsonb,int), public.pc_custody_topup(uuid,numeric,text,uuid), public.pc_custody_history(uuid),
  public.pc_disb_save(uuid,jsonb,uuid), public.pc_disb_list(uuid,boolean,text), public.pc_disb_get(uuid), public.pc_disb_line_action(uuid,text,jsonb,int),
  public.pc_disb_finalize(uuid,int), public.pc_disb_pay(uuid,text), public.pc_disb_cancel(uuid,text), public.pc_overview(uuid) from public, anon;
grant execute on function public.pc_supplier_list(uuid,text,boolean), public.pc_supplier_save(uuid,uuid,jsonb,int), public.pc_supplier_set_active(uuid,boolean), public.pc_supplier_delete(uuid),
  public.pc_supplier_import(uuid,jsonb,boolean), public.pc_custody_update(uuid,jsonb,int), public.pc_custody_topup(uuid,numeric,text,uuid), public.pc_custody_history(uuid),
  public.pc_disb_save(uuid,jsonb,uuid), public.pc_disb_list(uuid,boolean,text), public.pc_disb_get(uuid), public.pc_disb_line_action(uuid,text,jsonb,int),
  public.pc_disb_finalize(uuid,int), public.pc_disb_pay(uuid,text), public.pc_disb_cancel(uuid,text), public.pc_overview(uuid) to authenticated, service_role;
