create or replace function public.pc_custody_topup(_id uuid, _amount numeric, _note text, _key uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c pc_custodies; m pc_moves; bal numeric;
begin
  if _key is null then raise exception 'مفتاح العملية مطلوب'; end if;
  select * into m from pc_moves where idem_key=_key;
  if m.id is not null then
    if m.actor is distinct from me then raise exception 'مفتاح مستخدم'; end if;
    bal := (select coalesce(sum(amount),0) from pc_moves where custody_id=m.custody_id and (at, id) <= (m.at, m.id));
    return jsonb_build_object('move', m.id, 'before', bal - m.amount, 'after', bal, 'repeat', true);
  end if;
  select * into c from pc_custodies where id=_id for update;
  if c.id is null then raise exception 'العهدة غير موجود��'; end if;
  if not section_enabled(c.org_id, 'finance') or not (is_org_owner(c.org_id) or (perm_scope(c.org_id, me, 'procurement', 'disburse') is not null and _pc_ok(c.org_id, me, 'disburse', c.school_id, null, null))) then
    raise exception 'لا تملك صلاحية تعزيز العهدة' using errcode='42501'; end if;
  if c.holder_id = me then raise exception 'لا يمكنك تعزيز عهدتك'; end if;
  if c.status not in ('disbursed','settling') then raise exception 'التعزيز لعهدة مصروفة مفتوحة فقط'; end if;
  if _amount is null or _amount <= 0 or _amount <> round(_amount, 2) then raise exception 'مبلغ التعزيز غير صالح'; end if;
  bal := _pc_bal(_id);
  insert into pc_moves(org_id, custody_id, kind, amount, ref, method, doc_date, note, actor, idem_key)
    values (c.org_id, _id, 'topup', _amount, c.ref, 'other', _pc_today(), coalesce(nullif(btrim(coalesce(_note,'')),''), 'تعزيز العهدة'), me, _key) returning * into m;
  update pc_custodies set rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(c.org_id, 'custody', _id, 'topup', jsonb_build_object('balance', bal), jsonb_build_object('balance', bal + _amount, 'amount', _amount, 'move', m.id), _note);
  perform _pc_notify(c.holder_id, c.school_id, 'عُزّزت عهدتك', c.ref || ' — ' || _amount || ' ريال', 'pc-topup:' || m.id);
  return jsonb_build_object('move', m.id, 'before', bal, 'after', bal + _amount, 'repeat', false);
end $$;