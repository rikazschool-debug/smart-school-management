CREATE TABLE public.sf_pos_tariffs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 outlet_id uuid NOT NULL REFERENCES public.sf_outlets(id),
 method_id uuid REFERENCES public.sf_pay_methods(id),
 fee_pct numeric(7,4) NOT NULL DEFAULT 0 CHECK (fee_pct>=0),
 fee_fixed numeric(12,2) NOT NULL DEFAULT 0 CHECK (fee_fixed>=0),
 min_fee numeric(12,2), max_fee numeric(12,2),
 vat_pct numeric(6,3) NOT NULL DEFAULT 15 CHECK (vat_pct>=0),
 vat_inclusive boolean NOT NULL DEFAULT false,
 starts date NOT NULL, ends date,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (ends IS NULL OR ends>=starts), CHECK (max_fee IS NULL OR min_fee IS NULL OR max_fee>=min_fee)
);
CREATE INDEX ON public.sf_pos_tariffs(outlet_id); CREATE INDEX ON public.sf_pos_tariffs(org_id); CREATE INDEX ON public.sf_pos_tariffs(method_id);
GRANT ALL ON public.sf_pos_tariffs TO service_role;
ALTER TABLE public.sf_pos_tariffs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.sf_collections ADD COLUMN IF NOT EXISTS pos_tariff jsonb;
ALTER TABLE public.sf_pos_settlements ADD COLUMN IF NOT EXISTS actual_fee numeric(12,2), ADD COLUMN IF NOT EXISTS actual_fee_vat numeric(12,2),
 ADD COLUMN IF NOT EXISTS fee_diff numeric(12,2), ADD COLUMN IF NOT EXISTS diff_reason text, ADD COLUMN IF NOT EXISTS diff_status text CHECK (diff_status IN ('none','pending','approved'));

-- Fee for one amount under a tariff (or the outlet defaults), returned with the snapshot.
CREATE OR REPLACE FUNCTION public._sf_pos_fee(_outlet uuid, _method uuid, _day date, _amount numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE t sf_pos_tariffs; o sf_outlets; fee numeric; vat numeric; pct numeric; fx numeric; vp numeric; incl boolean; mn numeric; mx numeric;
BEGIN
 SELECT * INTO t FROM sf_pos_tariffs WHERE outlet_id=_outlet AND (method_id=_method OR method_id IS NULL) AND starts<=_day AND (ends IS NULL OR ends>=_day)
   ORDER BY (method_id IS NULL), starts DESC LIMIT 1;
 IF t.id IS NULL THEN SELECT * INTO o FROM sf_outlets WHERE id=_outlet; pct:=coalesce(o.fee_pct,0); fx:=coalesce(o.fee_fixed,0); vp:=coalesce(o.fee_vat_pct,0); incl:=false;
 ELSE pct:=t.fee_pct; fx:=t.fee_fixed; vp:=t.vat_pct; incl:=t.vat_inclusive; mn:=t.min_fee; mx:=t.max_fee; END IF;
 fee := _amount*pct/100 + fx;
 IF mn IS NOT NULL THEN fee := greatest(fee,mn); END IF;
 IF mx IS NOT NULL THEN fee := least(fee,mx); END IF;
 IF incl THEN vat := round(fee*vp/(100+vp),2); fee := round(fee,2)-vat; ELSE fee := round(fee,2); vat := round(fee*vp/100,2); END IF;
 RETURN jsonb_build_object('tariff_id',t.id,'pct',pct,'fixed',fx,'min',mn,'max',mx,'vat_pct',vp,'vat_inclusive',incl,'fee',fee,'fee_vat',vat);
END $f$;
REVOKE ALL ON FUNCTION public._sf_pos_fee(uuid,uuid,date,numeric) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._sf_collection_pos_tariff() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 IF NEW.outlet_id IS NOT NULL AND NEW.pos_tariff IS NULL AND EXISTS(SELECT 1 FROM sf_outlets WHERE id=NEW.outlet_id AND kind='pos') THEN
   NEW.pos_tariff := _sf_pos_fee(NEW.outlet_id, NEW.method_id, coalesce(NEW.paid_at, current_date), NEW.amount);
 END IF;
 RETURN NEW;
END $f$;
DROP TRIGGER IF EXISTS sf_collection_zpos_tariff ON public.sf_collections;
CREATE TRIGGER sf_collection_zpos_tariff BEFORE INSERT ON public.sf_collections FOR EACH ROW EXECUTE FUNCTION public._sf_collection_pos_tariff();

-- Expected commission = sum of per-collection snapshots (new rows); rows without a snapshot use the outlet defaults.
CREATE OR REPLACE FUNCTION public._sf_pos_calc(_outlet uuid, _day date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 WITH c AS (SELECT amount, coalesce(pos_tariff, _sf_pos_fee(_outlet, method_id, _day, amount)) f FROM sf_collections WHERE outlet_id=_outlet AND status<>'reversed' AND paid_at=_day),
 s AS (SELECT count(*) n, coalesce(sum(amount),0) g, coalesce(sum((f->>'fee')::numeric),0) fee, coalesce(sum((f->>'fee_vat')::numeric),0) vat FROM c)
 SELECT jsonb_build_object('txn_count',n,'gross',g,'fee',fee,'fee_vat',vat,'net',g-fee-vat) FROM s $$;

DROP FUNCTION IF EXISTS public.sf_pos_settle(uuid,date,text,text,boolean);
CREATE OR REPLACE FUNCTION public.sf_pos_settle(_outlet uuid, _day date, _bank_ref text DEFAULT NULL, _fee_doc text DEFAULT NULL, _save boolean DEFAULT false,
  _actual_fee numeric DEFAULT NULL, _actual_vat numeric DEFAULT NULL, _diff_reason text DEFAULT NULL, _vat_recoverable boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE x sf_outlets; r jsonb; ex sf_pos_settlements; diff numeric;
BEGIN
 SELECT * INTO x FROM sf_outlets WHERE id=_outlet; IF x.id IS NULL OR x.kind<>'pos' THEN RAISE EXCEPTION 'ليس جهاز نقاط بيع'; END IF;
 PERFORM _sf_guard(x.school_id,'approve');
 SELECT * INTO ex FROM sf_pos_settlements WHERE outlet_id=_outlet AND day=_day;
 IF ex.id IS NOT NULL THEN RETURN to_jsonb(ex) || jsonb_build_object('existing',true); END IF;
 r := _sf_pos_calc(_outlet,_day);
 diff := CASE WHEN _actual_fee IS NULL THEN NULL ELSE round((_actual_fee + coalesce(_actual_vat,0)) - ((r->>'fee')::numeric + (r->>'fee_vat')::numeric),2) END;
 IF NOT _save THEN RETURN r || jsonb_build_object('preview',true,'fee_diff',diff); END IF;
 IF (r->>'txn_count')::int=0 THEN RAISE EXCEPTION 'لا توجد عمليات في هذا اليوم'; END IF;
 IF coalesce(diff,0)<>0 AND length(btrim(coalesce(_diff_reason,'')))<5 THEN RAISE EXCEPTION 'يوجد فرق بين العمولة المتوقعة والفعلية — اكتب السبب'; END IF;
 IF _vat_recoverable AND nullif(btrim(_fee_doc),'') IS NULL THEN RAISE EXCEPTION 'استرداد ضريبة العمولة يتطلب رقم المستند الضريبي المؤيد'; END IF;
 INSERT INTO sf_pos_settlements(org_id,outlet_id,school_id,day,txn_count,gross,fee,fee_vat,net,bank_ref,fee_doc_ref,fee_vat_recoverable,created_by,actual_fee,actual_fee_vat,fee_diff,diff_reason,diff_status)
 VALUES(x.org_id,_outlet,x.school_id,_day,(r->>'txn_count')::int,(r->>'gross')::numeric,(r->>'fee')::numeric,(r->>'fee_vat')::numeric,
   (r->>'gross')::numeric - coalesce(_actual_fee,(r->>'fee')::numeric) - coalesce(_actual_vat,(r->>'fee_vat')::numeric),
   nullif(btrim(_bank_ref),''),nullif(btrim(_fee_doc),''), _vat_recoverable, auth.uid(), _actual_fee, _actual_vat, diff, nullif(btrim(_diff_reason),''),
   CASE WHEN coalesce(diff,0)=0 THEN 'none' ELSE 'pending' END) RETURNING * INTO ex;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(x.org_id,'pos.settle',ex.id,jsonb_build_object('diff',diff),auth.uid());
 RETURN to_jsonb(ex);
END $function$;

CREATE OR REPLACE FUNCTION public.sf_pos_diff_approve(_settlement uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE s sf_pos_settlements;
BEGIN
 SELECT * INTO s FROM sf_pos_settlements WHERE id=_settlement FOR UPDATE;
 IF s.id IS NULL OR s.diff_status<>'pending' THEN RAISE EXCEPTION 'لا يوجد فرق بانتظار الاعتماد'; END IF;
 PERFORM _sf_guard(s.school_id,'approve');
 IF s.created_by=auth.uid() THEN RAISE EXCEPTION 'لا يعتمد مُسجل التسوية فرقها بنفسه' USING errcode='42501'; END IF;
 UPDATE sf_pos_settlements SET diff_status='approved' WHERE id=_settlement;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(s.org_id,'pos.diff.approve',_settlement,jsonb_build_object('diff',s.fee_diff),auth.uid());
END $f$;

CREATE OR REPLACE FUNCTION public.sf_pos_tariff_save(_org uuid, _p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v uuid; o sf_outlets;
BEGIN
 PERFORM _sf_channel_owner(_org);
 SELECT * INTO o FROM sf_outlets WHERE id=(_p->>'outlet_id')::uuid AND org_id=_org AND kind='pos';
 IF o.id IS NULL THEN RAISE EXCEPTION 'اختر جهاز نقاط بيع'; END IF;
 IF nullif(_p->>'method_id','') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sf_outlet_methods WHERE outlet_id=o.id AND method_id=(_p->>'method_id')::uuid) THEN RAISE EXCEPTION 'الوسيلة غير مفعّلة على هذا الجهاز'; END IF;
 IF EXISTS(SELECT 1 FROM sf_pos_tariffs t WHERE t.outlet_id=o.id AND t.method_id IS NOT DISTINCT FROM nullif(_p->>'method_id','')::uuid
     AND daterange(t.starts, coalesce(t.ends,'infinity'::date),'[]') && daterange((_p->>'starts')::date, coalesce(nullif(_p->>'ends','')::date,'infinity'::date),'[]')) THEN
   RAISE EXCEPTION 'توجد تعرفة متداخلة لنفس الجهاز والوسيلة — أنهِ السابقة بتاريخ انتهاء أولًا'; END IF;
 INSERT INTO sf_pos_tariffs(org_id,outlet_id,method_id,fee_pct,fee_fixed,min_fee,max_fee,vat_pct,vat_inclusive,starts,ends,created_by)
 VALUES(_org,o.id,nullif(_p->>'method_id','')::uuid,coalesce((_p->>'fee_pct')::numeric,0),coalesce((_p->>'fee_fixed')::numeric,0),nullif(_p->>'min_fee','')::numeric,nullif(_p->>'max_fee','')::numeric,
   coalesce((_p->>'vat_pct')::numeric,15),coalesce((_p->>'vat_inclusive')::boolean,false),(_p->>'starts')::date,nullif(_p->>'ends','')::date,auth.uid()) RETURNING id INTO v;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(_org,'pos.tariff.save',v,_p,auth.uid());
 RETURN v;
END $f$;

CREATE OR REPLACE FUNCTION public.sf_pos_tariff_end(_org uuid, _id uuid, _ends date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 PERFORM _sf_channel_owner(_org);
 UPDATE sf_pos_tariffs SET ends=_ends WHERE id=_id AND org_id=_org AND (ends IS NULL OR ends>_ends) AND starts<=_ends;
 IF NOT FOUND THEN RAISE EXCEPTION 'تاريخ الانتهاء غير صالح'; END IF;
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(_org,'pos.tariff.end',_id,jsonb_build_object('ends',_ends),auth.uid());
END $f$;

CREATE OR REPLACE FUNCTION public.sf_pos_tariff_list(_org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN PERFORM _sf_channel_owner(_org);
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(t) || jsonb_build_object('outlet',o.name,'method',m.name) ORDER BY o.name, m.name, t.starts DESC)
   FROM sf_pos_tariffs t JOIN sf_outlets o ON o.id=t.outlet_id LEFT JOIN sf_pay_methods m ON m.id=t.method_id WHERE t.org_id=_org),'[]'); END $f$;

REVOKE ALL ON FUNCTION public.sf_pos_settle(uuid,date,text,text,boolean,numeric,numeric,text,boolean), public.sf_pos_diff_approve(uuid), public.sf_pos_tariff_save(uuid,jsonb), public.sf_pos_tariff_end(uuid,uuid,date), public.sf_pos_tariff_list(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_pos_settle(uuid,date,text,text,boolean,numeric,numeric,text,boolean), public.sf_pos_diff_approve(uuid), public.sf_pos_tariff_save(uuid,jsonb), public.sf_pos_tariff_end(uuid,uuid,date), public.sf_pos_tariff_list(uuid) TO authenticated, service_role;