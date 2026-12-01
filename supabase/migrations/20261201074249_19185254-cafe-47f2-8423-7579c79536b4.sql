CREATE TABLE public.sf_pending_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id),
  school_id uuid NOT NULL REFERENCES public.schools(id),
  student_id uuid NOT NULL REFERENCES public.students(id),
  request_key uuid NOT NULL,
  payload jsonb NOT NULL,
  amount numeric NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  collection_id uuid REFERENCES public.sf_collections(id),
  reason text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, request_key)
);
CREATE INDEX sf_pending_transfers_school_idx ON public.sf_pending_transfers(school_id, status);
CREATE INDEX sf_pending_transfers_student_idx ON public.sf_pending_transfers(student_id);
CREATE INDEX sf_pending_transfers_collection_idx ON public.sf_pending_transfers(collection_id);
GRANT ALL ON public.sf_pending_transfers TO service_role;
ALTER TABLE public.sf_pending_transfers ENABLE ROW LEVEL SECURITY;

-- bank transfers enter sf_collect only through approval
CREATE OR REPLACE FUNCTION public._sf_bank_gate_trg() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
begin
  if new.method='bank' and coalesce(current_setting('rikaz.sf_transfer_ok',true),'')<>'on' then
    raise exception 'الحوالة البنكية تُسجَّل بانتظار الاعتماد' using errcode='42501';
  end if;
  return new;
end $$;
REVOKE ALL ON FUNCTION public._sf_bank_gate_trg() FROM public, anon, authenticated;
CREATE TRIGGER sf_bank_gate BEFORE INSERT ON public.sf_collections FOR EACH ROW EXECUTE FUNCTION public._sf_bank_gate_trg();

CREATE OR REPLACE FUNCTION public.sf_transfer_submit(_student uuid, _request_key uuid, _p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare st students; sch uuid; o uuid; old sf_pending_transfers; item jsonb; b sf_obligations; v numeric; total numeric:=0; tid uuid;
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
    return old.id;
  end if;
  for item in select x from jsonb_array_elements(_p->'allocations') x loop
    select * into b from sf_obligations where id=(item->>'obligation_id')::uuid and student_id=_student;
    if b.school_id is distinct from sch then raise exception 'لا يمكن جمع مطالبات مدرستين في سداد ��اح��'; end if;
    v:=(item->>'amount')::numeric;
    if b.status<>'pending' or v is null or v<=0 or v<>round(v,2) or v>(_sf_balance(b.id)->>'remaining')::numeric then raise exception 'مبلغ السداد غير صالح أو أكبر من المتبقي'; end if;
    total:=total+v;
  end loop;
  insert into sf_pending_transfers(org_id,school_id,student_id,request_key,payload,amount) values(o,sch,_student,_request_key,_p,total) returning id into tid;
  perform _sf_event(sch,_student,'transfer_pending',tid,null,jsonb_build_object('amount',total));
  return tid;
end $$;

CREATE OR REPLACE FUNCTION public.sf_transfer_decide(_id uuid, _approve boolean, _reason text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare t sf_pending_transfers; cid uuid;
begin
  if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
  select * into t from sf_pending_transfers where id=_id for update;
  if t.id is null then raise exception 'الحوالة غير موجودة'; end if;
  perform _sf_guard(t.school_id,'approve');
  if t.status='approved' and _approve then return t.collection_id; end if;
  if t.status<>'pending' then raise exception 'تم البت في الحوالة مسبقًا'; end if;
  if _approve then
    perform set_config('rikaz.sf_transfer_ok','on',true);
    cid := sf_collect(t.student_id, t.request_key, t.payload);
    perform set_config('rikaz.sf_transfer_ok','',true);
    update sf_pending_transfers set status='approved',collection_id=cid,decided_by=auth.uid(),decided_at=now(),updated_at=now() where id=t.id;
  else
    if coalesce(btrim(_reason),'')='' then raise exception 'سبب الرفض مطلوب'; end if;
    update sf_pending_transfers set status='rejected',reason=_reason,decided_by=auth.uid(),decided_at=now(),updated_at=now() where id=t.id;
  end if;
  perform _sf_event(t.school_id,t.student_id,case when _approve then 'transfer_approved' else 'transfer_rejected' end,t.id,null,jsonb_build_object('amount',t.amount,'collection',cid));
  return cid;
end $$;

CREATE OR REPLACE FUNCTION public.sf_transfers_list(_school uuid, _student uuid DEFAULT NULL)
RETURNS TABLE(id uuid, student_id uuid, student_name text, amount numeric, status text, paid_at text, ref text, reason text, collection_id uuid, created_at timestamptz, can_decide boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  perform _sf_guard(_school,'view');
  return query select t.id,t.student_id,s.full_name,t.amount,t.status,t.payload->>'paid_at',t.payload->>'ref',t.reason,t.collection_id,t.created_at,coalesce(_sf_ok(_school,'approve'),false)
    from sf_pending_transfers t join students s on s.id=t.student_id
    where t.school_id=_school and (_student is null or t.student_id=_student) order by t.created_at desc limit 500;
end $$;

REVOKE ALL ON FUNCTION public.sf_transfer_submit(uuid,uuid,jsonb), public.sf_transfer_decide(uuid,boolean,text), public.sf_transfers_list(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_transfer_submit(uuid,uuid,jsonb), public.sf_transfer_decide(uuid,boolean,text), public.sf_transfers_list(uuid,uuid) TO authenticated, service_role;