-- 1) Payment-request lines: approved / not approved marks that do not block the final approval.
alter table public.pc_disb_lines drop constraint pc_disb_lines_status_check;
alter table public.pc_disb_lines add constraint pc_disb_lines_status_check check (status = any (array['pending'::text, 'approved'::text, 'rejected'::text, 'deleted'::text]));

create or replace function public.pc_disb_line_action(_line uuid, _action text, _d jsonb, _rev integer)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare me uuid := auth.uid(); l pc_disb_lines; d pc_disb; amt numeric;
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
    -- approved_by/approved_at hold who marked the line and when, for both marks
    if l.status = 'rejected' then raise exception 'البند غير معتمد مسبقًا'; end if;
    update pc_disb_lines set status='rejected', approved_by=me, approved_at=now() where id=_line;
    perform _pc_log(d.org_id, 'disb', d.id, 'line_reject', null, jsonb_build_object('pos', l.pos, 'amount', l.amount), nullif(btrim(coalesce(_d->>'reason','')),''));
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
end $function$;

do $mig$
declare def text; old constant text := $a$  if exists(select 1 from pc_disb_lines where disb_id=_id and status='pending') then raise exception 'اعتمد أو احذف كل البنود قبل الاعتماد النهائي'; end if;
$a$;
begin
  select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.proname='pc_disb_finalize' and p.pronamespace='public'::regnamespace;
  if position(old in def) = 0 then raise exception 'migration guard: pc_disb_finalize rule not found'; end if;
  execute replace(def, old, '');
end $mig$;

-- 2) Bank transfers: balance and receipt at once, then accountant review; rejection reverses the collection.
create or replace function public.sf_transfer_submit(_student uuid, _request_key uuid, _p jsonb)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare st students; sch uuid; o uuid; old sf_pending_transfers; item jsonb; b sf_obligations; v numeric; total numeric:=0; tid uuid; cid uuid;
begin
  if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
  if _request_key is null or _p->>'method'<>'bank' or jsonb_typeof(_p->'allocations') is distinct from 'array' or jsonb_array_length(_p->'allocations') not between 1 and 4 then raise exception 'بيانات سداد غير صالحة'; end if;
  select * into st from students where id=_student for update;
  select school_id into sch from sf_obligations where id=(_p->'allocations'->0->>'obligation_id')::uuid and student_id=_student;
  perform _sf_guard(sch,'collect');
  select org_id into o from schools where id=sch;
  select * into old from sf_pending_transfers where org_id=o and request_key=_request_key;
  if old.id is not null then
    if old.student_id<>_student or old.payload<>_p then raise exception 'مفتاح إعادة المحاولة مستخدم لعملية أخرى'; end if;
    return coalesce(old.collection_id, old.id);
  end if;
  for item in select x from jsonb_array_elements(_p->'allocations') x loop
    select * into b from sf_obligations where id=(item->>'obligation_id')::uuid and student_id=_student;
    if b.school_id is distinct from sch then raise exception 'لا يمكن جمع مطالبات مدرستين في سداد واحد'; end if;
    v:=(item->>'amount')::numeric;
    if b.status<>'pending' or v is null or v<=0 or v<>round(v,2) or v>(_sf_balance(b.id)->>'remaining')::numeric then raise exception 'مبلغ السداد غير صالح أو أكبر من المتبقي'; end if;
    total:=total+v;
  end loop;
  -- the payment is recorded now (one receipt, balance updated); the row below is only the accountant's review
  perform set_config('rikaz.sf_transfer_ok','on',true);
  cid := sf_collect(_student, _request_key, _p);
  perform set_config('rikaz.sf_transfer_ok','',true);
  insert into sf_pending_transfers(org_id,school_id,student_id,request_key,payload,amount,collection_id) values(o,sch,_student,_request_key,_p,total,cid) returning id into tid;
  perform _sf_event(sch,_student,'transfer_pending',tid,null,jsonb_build_object('amount',total,'collection',cid));
  return cid;
end $function$;

create or replace function public.sf_transfer_decide(_id uuid, _approve boolean, _reason text default null::text)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare t sf_pending_transfers; cid uuid; c sf_collections;
begin
  if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
  select * into t from sf_pending_transfers where id=_id for update;
  if t.id is null then raise exception 'الحوالة غير موجودة'; end if;
  perform _sf_guard(t.school_id,'approve');
  if t.status='approved' and _approve then return t.collection_id; end if;
  if t.status<>'pending' then raise exception 'تم البت في الحوالة مسبقًا'; end if;
  cid := t.collection_id;
  if _approve then
    if cid is null then
      -- transfers recorded before the payment was taken at submission
      perform set_config('rikaz.sf_transfer_ok','on',true);
      cid := sf_collect(t.student_id, t.request_key, t.payload);
      perform set_config('rikaz.sf_transfer_ok','',true);
    end if;
    update sf_pending_transfers set status='approved',collection_id=cid,decided_by=auth.uid(),decided_at=now(),updated_at=now() where id=t.id;
  else
    if coalesce(btrim(_reason),'')='' then raise exception 'س��ب الرفض مطلوب'; end if;
    if cid is not null then
      perform 1 from students where id=t.student_id for update;
      select * into c from sf_collections where id=cid for update;
      if c.accounting_confirmed then raise exception 'العكس المحاسبي يتطلب اعتماد وافق'; end if;
      if c.status<>'reversed' then
        update sf_collections set status='reversed',updated_at=now() where id=c.id;
        perform _sf_event(t.school_id,t.student_id,'collection_reverse',c.id,to_jsonb(c),jsonb_build_object('amount',c.amount),_reason);
      end if;
    end if;
    update sf_pending_transfers set status='rejected',reason=_reason,decided_by=auth.uid(),decided_at=now(),updated_at=now() where id=t.id;
  end if;
  perform _sf_event(t.school_id,t.student_id,case when _approve then 'transfer_approved' else 'transfer_rejected' end,t.id,null,jsonb_build_object('amount',t.amount,'collection',cid));
  return cid;
end $function$;