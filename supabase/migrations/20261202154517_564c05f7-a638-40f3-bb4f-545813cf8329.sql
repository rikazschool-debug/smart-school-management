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
    supplier_id=v_sup,
    supplier_name=case when v_sup is null then null else s.name end, supplier_vat=case when v_sup is null then null else s.vat_no end,
    rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(c.org_id, 'custody', _id, 'edit', b, a, nullif(btrim(coalesce(_d->>'reason','')),''));
end $function$;