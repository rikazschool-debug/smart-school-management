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