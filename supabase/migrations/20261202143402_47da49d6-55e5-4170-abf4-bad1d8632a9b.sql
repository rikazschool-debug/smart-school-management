CREATE OR REPLACE FUNCTION public.pc_disburse(_id uuid, _rev integer, _method text, _external_ref text, _file uuid, _doc_date date, _note text, _key uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c pc_custodies; mid uuid; st pc_settings;
begin
  if _key is not null then select id into mid from pc_moves where idem_key=_key and actor=me; if mid is not null then return mid; end if; end if;
  select * into c from pc_custodies where id=_id for update;
  if c.id is null or not _pc_ok(c.org_id, me, 'disburse', c.school_id, null, null) then raise exception 'لا تملك صلاحية الصرف لهذا الفرع' using errcode='42501'; end if;
  if c.holder_id = me then raise exception 'لا يمكنك صرف عهدة لنفسك'; end if;
  if c.status <> 'approved' then raise exception 'الصرف لعهدة معتمدة فقط'; end if;
  if c.rev <> _rev then raise exception 'تغيّر السجل؛ حدّث الصفحة'; end if;
  if _method is null or _method not in ('cash','transfer','cheque','other') then raise exception 'طريقة الصرف مطلوبة'; end if;
  if _method <> 'cash' and length(btrim(coalesce(_external_ref,''))) < 2 then raise exception 'مرجع الصرف مطلوب لغير النقدي'; end if;
  if _file is not null and not exists(select 1 from files where id=_file and source_type='pc' and category='custody' and source_id=_id and uploaded_by=me) then raise exception 'ملف الإثبات غير صالح'; end if;
  if _doc_date is null or _doc_date > _pc_today() then raise exception 'تاريخ الصرف غير صالح'; end if;
  st := _pc_settings(c.org_id);
  if st.block_overdue and _pc_overdue(c.org_id, c.holder_id, c.id) > 0 and c.overdue_exception is null then raise exception 'للمستلم عهدة متأخرة التسوية دون استثناء معتمد'; end if;
  insert into pc_moves(org_id, custody_id, kind, amount, ref, method, external_ref, file_id, doc_date, note, actor, idem_key)
    values (c.org_id, _id, 'disburse', c.amount, _pc_ref(c.org_id, 'move', 'MV'), _method, nullif(btrim(coalesce(_external_ref,'')),''), _file, _doc_date, nullif(btrim(coalesce(_note,'')),''), me, _key) returning id into mid;
  update pc_custodies set status='disbursed', rev=rev+1, updated_at=now() where id=_id;
  perform _pc_log(c.org_id, 'custody', _id, 'disburse', jsonb_build_object('status', c.status), jsonb_build_object('status','disbursed','move',mid,'amount',c.amount,'method',_method,'proof',_file is not null), _note);
  perform _pc_notify(c.holder_id, c.school_id, 'صُرفت عهدتك — أكّد الاستلام', c.ref || ' — ' || c.amount || ' ريال', 'pc-c-paid:' || mid);
  return mid;
end $function$;