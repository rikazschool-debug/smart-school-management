ALTER TABLE public.pc_disb ADD COLUMN other_place text;
ALTER TABLE public.pc_custodies ADD COLUMN benefit_other text;

CREATE OR REPLACE FUNCTION public.pc_me(_org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); caps jsonb; s text; ds text; own boolean := is_org_owner(_org);
begin
  if not own and not exists(select 1 from memberships where org_id=_org and user_id=me and is_active) then raise exception 'forbidden' using errcode='42501'; end if;
  select jsonb_object_agg(a, case when own then to_jsonb('org'::text) else to_jsonb(perm_scope(_org, me, 'procurement', a)) end) into caps
    from unnest(array['view','create','edit','review','approve','disburse','cancel','export','settings']) a;
  s := caps->>'create'; ds := caps->>'disburse';
  return jsonb_build_object(
    'enabled', section_enabled(_org, 'finance'), 'is_owner', own,
    'caps', caps, 'limit', _pc_limit(_org, me), 'me', me,
    'schools', coalesce((select jsonb_agg(jsonb_build_object('id', sc.id, 'name', sc.name) order by sc.name) from schools sc where sc.org_id=_org),'[]'),
    'create_schools', coalesce((select jsonb_agg(sc.id) from schools sc where sc.org_id=_org and (own or s='org'
        or (s='branch' and sc.id = any(_pc_branches(_org, me, 'create')))
        or (s is not null and exists(select 1 from memberships m where m.org_id=_org and m.user_id=me and m.is_active and m.school_id=sc.id)))),'[]'),
    'custody_create_schools', coalesce((select jsonb_agg(sc.id) from schools sc where sc.org_id=_org and (own or ds='org'
        or (ds='branch' and sc.id = any(_pc_branches(_org, me, 'disburse')))
        or (ds is not null and exists(select 1 from memberships m where m.org_id=_org and m.user_id=me and m.is_active and m.school_id=sc.id)))),'[]'),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from pc_categories where org_id=_org and archived_at is null),'[]'),
    'settings', (select to_jsonb(x) - 'org_id' from pc_settings x where org_id=_org));
end $function$;

CREATE OR REPLACE FUNCTION public.pc_custody_save(_org uuid, _id uuid, _school uuid, _school_ids uuid[], _holder uuid, _purpose text, _amount numeric, _due date, _rev integer, _key uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c pc_custodies; cid uuid; ben uuid[];
begin
  if _id is null and _key is not null then
    select id into cid from pc_custodies where idem_key=_key and created_by=me;
    if cid is not null then return cid; end if;
  end if;
  if school_org(_school) is distinct from _org then raise exception 'الفرع خارج المؤسسة'; end if;
  ben := array(select distinct x from unnest(coalesce(_school_ids,'{}') || array[_school]) x);
  if exists(select 1 from unnest(ben) x where school_org(x) is distinct from _org) then raise exception 'فرع مستفيد خارج المؤسسة'; end if;
  if _holder is null or not _perm_staff(_org, _holder) then raise exception 'المستلم يجب أن يكون موظفًا نشطًا في المؤسسة'; end if;
  if _id is null and not (is_org_owner(_org) or _pc_ok(_org, me, 'disburse', _school, null, null)) then
    raise exception 'إضافة العهدة للمحاسب أو مدير النظام فقط' using errcode='42501';
  end if;
  if _id is null and _holder = me then raise exception 'اختر مستلمًا آخر للعهدة'; end if;
  if length(btrim(coalesce(_purpose,''))) < 3 then raise exception 'الغرض مطلوب'; end if;
  if _amount is null or _amount <= 0 or _amount <> round(_amount, 2) then raise exception 'المبلغ غير صالح (موجب وبحد أقصى منزلتين عشريتين)'; end if;
  if _due is null or _due < _pc_today() then raise exception 'موعد التسوية يجب ألا يسبق اليوم'; end if;
  if _id is null then
    insert into pc_custodies(org_id, ref, holder_id, school_id, school_ids, purpose, amount, settle_due, created_by, idem_key)
      values (_org, _pc_ref(_org, 'custody', 'CU'), _holder, _school, ben, btrim(_purpose), _amount, _due, me, _key) returning * into c;
    perform _pc_log(_org, 'custody', c.id, 'create', null, to_jsonb(c), null);
    return c.id;
  end if;
  select * into c from pc_custodies where id=_id and org_id=_org for update;
  if c.id is null then raise exception 'العهدة غير موجودة'; end if;
  if c.status <> 'draft' then raise exception 'لا تُعدّل العهدة بعد تقديمها'; end if;
  if me not in (c.created_by, c.holder_id) then raise exception 'غير مصرح' using errcode='42501'; end if;
  if c.rev <> _rev then raise exception 'تغيّر السجل؛ حدّث الصفحة'; end if;
  update pc_custodies set holder_id=_holder, school_id=_school, school_ids=ben, purpose=btrim(_purpose), amount=_amount, settle_due=_due, rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(_org, 'custody', _id, 'update', to_jsonb(c), (select to_jsonb(x) from pc_custodies x where id=_id), null);
  return _id;
end $function$;

CREATE OR REPLACE FUNCTION public.pc_custody_action(_id uuid, _action text, _rev integer, _reason text, _exception text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c pc_custodies; lim numeric; st pc_settings; nxt text; od int;
begin
  select * into c from pc_custodies where id=_id for update;
  if c.id is null or not _pc_ok(c.org_id, me, 'view', c.school_id, c.holder_id, c.created_by) then raise exception 'العهدة غير موجودة' using errcode='42501'; end if;
  if c.rev <> _rev then raise exception 'تغيّر السجل؛ حدّث الصفحة'; end if;
  if _action = 'submit' then
    if c.status <> 'draft' then raise exception 'العهدة ليست مسودة'; end if;
    if me not in (c.created_by, c.holder_id) or not (is_org_owner(c.org_id) or _pc_ok(c.org_id, me, 'create', c.school_id, c.holder_id, c.created_by) or me = c.created_by and _pc_ok(c.org_id, me, 'disburse', c.school_id, null, null)) then raise exception 'غير مصرح' using errcode='42501'; end if;
    nxt := 'submitted';
  elsif _action in ('approve','reject','return') then
    if c.status <> 'submitted' then raise exception 'العهدة ليست بانتظار القرار'; end if;
    if me in (c.holder_id, c.created_by) and not is_platform_admin() then raise exception 'لا يمكنك البت في عهدة أنت مستلمها أو مقدّمها؛ تبقى بانتظار معتمد آخر'; end if;
    if not _pc_ok(c.org_id, me, 'approve', c.school_id, null, null) then raise exception 'لا تملك صلاحية الاعتماد لهذا الفرع' using errcode='42501'; end if;
    if _action = 'approve' then
      lim := _pc_limit(c.org_id, me);
      if lim is not null and c.amount > lim then raise exception 'المبلغ يتجاوز حد اعتمادك (% ريال)؛ تبقى بانتظار معتمد بحد أعلى', lim; end if;
      st := _pc_settings(c.org_id); od := _pc_overdue(c.org_id, c.holder_id, c.id);
      if st.block_overdue and od > 0 then
        if length(btrim(coalesce(_exception,''))) < 5 then raise exception 'للمستلم % عهدة متأخرة التسوية؛ الاعتماد يتطلب سبب استثناء', od; end if;
        update pc_custodies set overdue_exception=btrim(_exception) where id=_id;
      end if;
      nxt := 'approved';
    else
      if length(btrim(coalesce(_reason,''))) < 3 then raise exception 'السبب مطلوب'; end if;
      nxt := case when _action='reject' then 'rejected' else 'draft' end;
    end if;
  elsif _action = 'cancel' then
    if c.status not in ('draft','submitted','approved') then raise exception 'بعد الصرف تُعالج العهدة بالتسوية أو بحركة تصحيحية، لا بالإلغاء'; end if;
    if me not in (c.created_by, c.holder_id) and not _pc_ok(c.org_id, me, 'cancel', c.school_id, null, null) then raise exception 'غير مصرح' using errcode='42501'; end if;
    if length(btrim(coalesce(_reason,''))) < 3 then raise exception 'السبب مطلوب'; end if;
    nxt := 'cancelled';
  else raise exception 'إجراء غير معروف'; end if;
  update pc_custodies set status=nxt, rev=rev+1, updated_at=now(),
    submitted_at = case when nxt='submitted' then now() else submitted_at end,
    decided_by = case when _action in ('approve','reject','return') then me else decided_by end,
    decided_at = case when _action in ('approve','reject','return') then now() else decided_at end,
    decision_reason = case when _action in ('reject','return','cancel') then btrim(_reason) else decision_reason end
   where id=_id;
  perform _pc_log(c.org_id, 'custody', _id, _action, jsonb_build_object('status', c.status), jsonb_build_object('status', nxt, 'exception', _exception), _reason);
  if nxt = 'submitted' then
    perform _pc_notify_can(c.org_id, c.school_id, 'approve', array[c.holder_id, c.created_by], 'عهدة بانتظار الاعتماد', c.ref || ' — ' || c.amount || ' ريال', 'pc-c-sub:' || _id || ':' || c.rev);
  elsif nxt = 'approved' then
    perform _pc_notify(c.holder_id, c.school_id, 'اعتُمدت عهدتك', c.ref || ' — بانتظار الصرف', 'pc-c-apr:' || _id);
    perform _pc_notify_can(c.org_id, c.school_id, 'disburse', array[c.holder_id], 'عهدة معتمدة بانتظار الصرف', c.ref || ' — ' || c.amount || ' ريال', 'pc-c-dis:' || _id);
  elsif nxt in ('rejected','draft') then
    perform _pc_notify(c.created_by, c.school_id, case when nxt='rejected' then 'رُفضت العهدة' else 'أُعيدت العهدة للاستكمال' end, c.ref || ' — ' || btrim(_reason), 'pc-c-' || nxt || ':' || _id || ':' || c.rev);
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.pc_custody_get(_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c pc_custodies; lim numeric;
begin
  select * into c from pc_custodies where id=_id;
  if c.id is null or not _pc_ok(c.org_id, me, 'view', c.school_id, c.holder_id, c.created_by) then raise exception 'العهدة غير موجودة أو خارج نطاقك' using errcode='42501'; end if;
  lim := _pc_limit(c.org_id, me);
  return _pc_custody_row(c) || jsonb_build_object(
    'schools', (select jsonb_agg(name) from schools where id = any(c.school_ids)),
    'moves', coalesce((select jsonb_agg(x order by (x->>'at'), (x->>'id')) from (select jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount, 'ref', m.ref, 'method', m.method, 'external_ref', m.external_ref, 'doc_date', m.doc_date,
         'note', m.note, 'at', m.at, 'actor', _pc_name(m.actor), 'ack_at', m.holder_ack_at, 'expense_id', m.expense_id,
         'file', (select jsonb_build_object('id', f.id, 'name', f.name, 'storage_path', f.storage_path) from files f where f.id=m.file_id),
         'balance', sum(m.amount) over (order by m.at, m.id)) x from pc_moves m where m.custody_id=_id) y),'[]'),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'ref', e.ref, 'description', e.description, 'supplier', e.supplier, 'invoice_no', e.invoice_no, 'total', e.total,
         'status', e.status, 'purchase_date', e.purchase_date, 'corrects_id', e.corrects_id) order by e.created_at desc) from pc_expenses e where e.custody_id=_id),'[]'),
    'files', _pc_files('custody', _id),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'actor', _pc_name(l.actor), 'action', l.action, 'reason', l.reason) order by l.at) from pc_log l where l.entity='custody' and l.entity_id=_id),'[]'),
    'can', jsonb_build_object(
      'edit', c.status='draft' and me in (c.created_by, c.holder_id),
      'submit', c.status='draft' and me in (c.created_by, c.holder_id) and (is_org_owner(c.org_id) or _pc_ok(c.org_id, me, 'create', c.school_id, c.holder_id, c.created_by) or me = c.created_by and _pc_ok(c.org_id, me, 'disburse', c.school_id, null, null)),
      'decide', c.status='submitted' and (me not in (c.created_by, c.holder_id) or is_platform_admin()) and _pc_ok(c.org_id, me, 'approve', c.school_id, null, null) and (lim is null or c.amount <= lim),
      'disburse', c.status='approved' and me <> c.holder_id and _pc_ok(c.org_id, me, 'disburse', c.school_id, null, null),
      'cancel', c.status in ('draft','submitted','approved') and (me in (c.created_by, c.holder_id) or _pc_ok(c.org_id, me, 'cancel', c.school_id, null, null)),
      'expense', c.status in ('disbursed','settling') and _pc_ok(c.org_id, me, 'create', c.school_id, c.holder_id, null),
      'ack', c.holder_id = me),
    'overdue_count', _pc_overdue(c.org_id, c.holder_id, c.id));
end $function$;

CREATE OR REPLACE FUNCTION public.pc_custody_update(_id uuid, _d jsonb, _rev integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c pc_custodies; s pc_suppliers; b jsonb := '{}'; a jsonb := '{}';
  v_type text; v_purpose text; v_due date; v_sup uuid; v_other text;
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
  v_other := case when _d ? 'benefit_other' then nullif(btrim(coalesce(_d->>'benefit_other','')),'') else c.benefit_other end;
  if v_other is not null and (length(v_other) < 2 or length(v_other) > 200) then raise exception 'مكان الفرع الآخر يجب أن يكون بين حرفين و200 حرف'; end if;
  v_sup := case when _d ? 'supplier_id' then nullif(_d->>'supplier_id','')::uuid else c.supplier_id end;
  if v_sup is not null and v_sup is distinct from c.supplier_id then
    select * into s from pc_suppliers where id=v_sup and org_id=c.org_id;
    if s.id is null or not s.active then raise exception 'المورد غير متاح'; end if;
  elsif v_sup is not null then select * into s from pc_suppliers where id=v_sup; end if;
  if v_type is distinct from c.custody_type then b := b || jsonb_build_object('custody_type', c.custody_type); a := a || jsonb_build_object('custody_type', v_type); end if;
  if v_purpose is distinct from c.purpose then b := b || jsonb_build_object('purpose', c.purpose); a := a || jsonb_build_object('purpose', v_purpose); end if;
  if v_due is distinct from c.settle_due then b := b || jsonb_build_object('settle_due', c.settle_due); a := a || jsonb_build_object('settle_due', v_due); end if;
  if v_other is distinct from c.benefit_other then b := b || jsonb_build_object('benefit_other', c.benefit_other); a := a || jsonb_build_object('benefit_other', v_other); end if;
  if v_sup is distinct from c.supplier_id then b := b || jsonb_build_object('supplier', c.supplier_name); a := a || jsonb_build_object('supplier', s.name); end if;
  if a = '{}' then return; end if;
  update pc_custodies set custody_type=v_type, purpose=v_purpose, settle_due=v_due, benefit_other=v_other,
    supplier_id=case when v_sup is null then null else s.name end,
    supplier_name=case when v_sup is null then null else s.name end, supplier_vat=case when v_sup is null then null else s.vat_no end,
    rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(c.org_id, 'custody', _id, 'edit', b, a, nullif(btrim(coalesce(_d->>'reason','')),''));
end $function$;

CREATE OR REPLACE FUNCTION public.pc_disb_save(_org uuid, _d jsonb, _key uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); d pc_disb; l jsonb; i int := 0; tot numeric := 0; amt numeric; v_target text := _d->>'target'; v_school uuid := nullif(_d->>'school_id','')::uuid; v_other text := nullif(btrim(coalesce(_d->>'other_place','')),'');
begin
  if _key is not null then select * into d from pc_disb where idem_key=_key; if d.id is not null then
    if d.created_by <> me then raise exception 'مفتاح مستخدم'; end if; return d.id; end if; end if;
  if not section_enabled(_org, 'finance') then raise exception 'القسم غير مفعّل'; end if;
  if not (_perm_staff(_org, me) or is_org_owner(_org)) then raise exception 'غير مصرح' using errcode='42501'; end if;
  if coalesce(_d->>'kind','') not in ('invoice','quote','gov','dues') then raise exception 'نوع الطلب مطلوب'; end if;
  if coalesce(v_target,'') not in ('branch','owner') then raise exception 'الجهة مطلوبة'; end if;
  if v_target = 'branch' then
    if v_school is not null then
      if school_org(v_school) is distinct from _org then raise exception 'اختر الفرع'; end if;
      if v_other is not null then raise exception 'اختر فرعًا مسجلًا أو اكتب مكانًا آخر، لا كليهما'; end if;
    elsif v_other is null or length(v_other) < 2 or length(v_other) > 200 then raise exception 'اختر الفرع أو اكتب المكان الآخر (حتى 200 حرف)'; end if;
  else v_school := null; v_other := null; end if;
  if jsonb_typeof(_d->'lines') is distinct from 'array' or jsonb_array_length(_d->'lines') = 0 or jsonb_array_length(_d->'lines') > 50 then raise exception 'أضف بندًا واحدًا على الأقل (حتى 50 بندًا)'; end if;
  insert into pc_disb(org_id, ref, kind, target, school_id, other_place, created_by, idem_key) values (_org, _pc_ref(_org, 'disb', 'DR'), _d->>'kind', v_target, v_school, v_other, me, _key) returning * into d;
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
end $function$;

CREATE OR REPLACE FUNCTION public._pc_disb_json(d pc_disb, _uid uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', d.id, 'ref', d.ref, 'kind', d.kind, 'target', d.target, 'school_id', d.school_id,
    'school', (select name from schools where id=d.school_id), 'other_place', d.other_place, 'status', d.status, 'requested_total', d.requested_total, 'approved_total', d.approved_total,
    'creator', _pc_name(d.created_by), 'created_by', d.created_by, 'created_at', d.created_at, 'approved_by', _pc_name(d.approved_by), 'approved_at', d.approved_at,
    'paid_at', d.paid_at, 'paid_by', _pc_name(d.paid_by), 'rev', d.rev,
    'current_total', (select coalesce(sum(amount),0) from pc_disb_lines where disb_id=d.id and status<>'deleted'),
    'pending', (select count(*) from pc_disb_lines where disb_id=d.id and status='pending'),
    'rejected', (select count(*) from pc_disb_lines where disb_id=d.id and status='rejected'),
    'approved_lines', (select count(*) from pc_disb_lines where disb_id=d.id and status='approved'),
    'active_lines', (select count(*) from pc_disb_lines where disb_id=d.id and status<>'deleted'))
$function$;