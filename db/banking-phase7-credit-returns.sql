-- Development only: explicit funded credit and append-only partial bank returns.
-- Installed exclusively in the isolated synthetic database after banking-phase7.sql.
BEGIN;
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Synthetic database required'; END IF; END $$;

CREATE TABLE public.sf_collection_returns(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid NOT NULL REFERENCES organizations(id),school_id uuid NOT NULL REFERENCES schools(id),
 request_key uuid NOT NULL,amount numeric(14,2) NOT NULL CHECK(amount>0),reason text NOT NULL,payload jsonb NOT NULL,
 actor uuid NOT NULL DEFAULT auth.uid(),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(org_id,request_key));
CREATE TABLE public.sf_collection_return_lines(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),return_id uuid NOT NULL REFERENCES sf_collection_returns(id),
 student_id uuid REFERENCES students(id),collection_id uuid REFERENCES sf_collections(id),obligation_id uuid REFERENCES sf_obligations(id),
 bank_allocation_id uuid REFERENCES bank_receipt_allocations(id),amount numeric(14,2) NOT NULL CHECK(amount>0),created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((obligation_id IS NULL AND collection_id IS NULL AND student_id IS NULL AND bank_allocation_id IS NULL)
    OR (obligation_id IS NOT NULL AND collection_id IS NOT NULL AND student_id IS NOT NULL AND bank_allocation_id IS NOT NULL)),
 UNIQUE(return_id,obligation_id));
CREATE TABLE public.sf_credit_compensations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),return_id uuid NOT NULL REFERENCES sf_collection_returns(id),move_id uuid NOT NULL REFERENCES sf_credit_moves(id),
 amount numeric(14,2) NOT NULL CHECK(amount>0),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(return_id,move_id));
CREATE TABLE public.bank_return_evidence(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),return_id uuid NOT NULL REFERENCES sf_collection_returns(id),group_id uuid NOT NULL REFERENCES bank_receipt_groups(id),
 transaction_id uuid NOT NULL UNIQUE REFERENCES bank_transactions(id),amount numeric(14,2) NOT NULL CHECK(amount>0),created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.sf_collection_returns,public.sf_collection_return_lines,public.sf_credit_compensations,public.bank_return_evidence TO service_role;
REVOKE ALL ON public.sf_collection_returns,public.sf_collection_return_lines,public.sf_credit_compensations,public.bank_return_evidence FROM anon,authenticated;
ALTER TABLE public.sf_collection_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_collection_return_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_credit_compensations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_return_evidence ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER sf_collection_returns_sealed BEFORE UPDATE OR DELETE ON public.sf_collection_returns FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();
CREATE TRIGGER sf_collection_return_lines_sealed BEFORE UPDATE OR DELETE ON public.sf_collection_return_lines FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();
CREATE TRIGGER sf_credit_compensations_sealed BEFORE UPDATE OR DELETE ON public.sf_credit_compensations FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();
CREATE TRIGGER bank_return_evidence_sealed BEFORE UPDATE OR DELETE ON public.bank_return_evidence FOR EACH ROW EXECUTE FUNCTION public._sf_immutable();

-- Credit is a zero-net holding obligation in the SAME sf ledger, never a second account.
DO $patch$ DECLARE original text; needle text := 'elsif tg_table_name=''sf_obligations'' then
  if new.term not in (1,2) or new.kind not in (''tuition'',''transport'')'; BEGIN
 SELECT pg_get_functiondef('public._sf_validate()'::regprocedure) INTO original;
 IF position(needle in original)=0 THEN RAISE EXCEPTION 'Unexpected obligation validator'; END IF;
 EXECUTE replace(original,needle,'elsif tg_table_name=''sf_obligations'' then
  if new.term not in (1,2) or new.kind not in (''tuition'',''transport'',''credit'')');
END $patch$;
CREATE FUNCTION public._sf_credit_obligation_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF new.kind='credit' THEN
  IF new.original<>0 OR new.amount<>0 OR new.status<>'pending' OR new.price_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid credit holding obligation'; END IF;
  IF tg_op='INSERT' AND (current_setting('rikaz.bank_financial_rpc',true)<>'on' OR current_setting('rikaz.bank_financial_action',true)<>'credit') THEN
   RAISE EXCEPTION 'Credit holding requires the guarded financial RPC' USING ERRCODE='42501';
  END IF;
  IF tg_op='UPDATE' AND row(new.student_id,new.school_id,new.year_id,new.term,new.kind,new.original,new.amount) IS DISTINCT FROM
   row(old.student_id,old.school_id,old.year_id,old.term,old.kind,old.original,old.amount) THEN RAISE EXCEPTION 'Credit holding identity is immutable'; END IF;
 ELSIF old.kind='credit' THEN RAISE EXCEPTION 'Credit holding identity is immutable'; END IF;
 RETURN new;
END $$;
CREATE TRIGGER sf_credit_obligation_guard BEFORE INSERT OR UPDATE ON public.sf_obligations FOR EACH ROW EXECUTE FUNCTION public._sf_credit_obligation_guard();

CREATE OR REPLACE FUNCTION public._sf_ok(_school uuid,_action text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(auth.uid() IS NOT NULL AND sc.is_active AND org.is_active AND section_enabled(sc.org_id,'finance') AND
 (is_org_owner(sc.org_id) OR (_action IN ('view','collect','discount','transport','export','reverse') AND perm_allows(sc.id,'student_finance',_action))),false)
 FROM schools sc JOIN organizations org ON org.id=sc.org_id WHERE sc.id=_school $$;

CREATE OR REPLACE FUNCTION public._sf_balances(_ids uuid[]) RETURNS TABLE(obligation_id uuid,bal jsonb)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 WITH b AS (SELECT o.id,o.amount FROM sf_obligations o WHERE o.id=any(_ids)),
 d AS (SELECT x.obligation_id o,sum(x.amount) s FROM sf_applied x WHERE x.obligation_id=any(_ids) AND x.active GROUP BY 1),
 ca AS (SELECT x.obligation_id o,sum(x.amount) s FROM sf_allocations x JOIN sf_collections c ON c.id=x.collection_id
  WHERE x.obligation_id=any(_ids) AND c.status<>'reversed' GROUP BY 1),
 rr AS (SELECT l.obligation_id o,sum(l.amount) s FROM sf_collection_return_lines l JOIN sf_collections c ON c.id=l.collection_id
  WHERE l.obligation_id=any(_ids) AND c.status<>'reversed' GROUP BY 1),
 mi AS (SELECT m.target_obligation_id o,sum(m.amount) s FROM sf_credit_moves m WHERE m.target_obligation_id=any(_ids) GROUP BY 1),
 mo AS (SELECT m.source_obligation_id o,sum(m.amount) s FROM sf_credit_moves m WHERE m.source_obligation_id=any(_ids) GROUP BY 1),
 xi AS (SELECT m.target_obligation_id o,sum(x.amount) s FROM sf_credit_compensations x JOIN sf_credit_moves m ON m.id=x.move_id
  WHERE m.target_obligation_id=any(_ids) GROUP BY 1),
 xo AS (SELECT m.source_obligation_id o,sum(x.amount) s FROM sf_credit_compensations x JOIN sf_credit_moves m ON m.id=x.move_id
  WHERE m.source_obligation_id=any(_ids) GROUP BY 1),
 a AS (SELECT b.id,b.amount,coalesce(d.s,0) discount,greatest(0,coalesce(ca.s,0)-coalesce(rr.s,0)) cash,
  coalesce(mi.s,0)-coalesce(xi.s,0) cin,coalesce(mo.s,0)-coalesce(xo.s,0) cout
  FROM b LEFT JOIN d ON d.o=b.id LEFT JOIN ca ON ca.o=b.id LEFT JOIN rr ON rr.o=b.id
  LEFT JOIN mi ON mi.o=b.id LEFT JOIN mo ON mo.o=b.id LEFT JOIN xi ON xi.o=b.id LEFT JOIN xo ON xo.o=b.id)
 SELECT a.id,jsonb_build_object('gross',amount,'discount',discount,'net',greatest(0,amount-discount),'recorded',cash+cin-cout,
 'cash',cash,'credit_in',cin,'credit_out',cout,'returned',coalesce(rr.s,0),
 'remaining',greatest(0,greatest(0,amount-discount)-(cash+cin-cout)),'credit',greatest(0,(cash+cin-cout)-greatest(0,amount-discount)))
 FROM a LEFT JOIN rr ON rr.o=a.id
$f$;
CREATE OR REPLACE FUNCTION public._sf_balance(_ob uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT x.bal FROM _sf_balances(ARRAY[_ob]) x $$;

-- Internal core is service-only. Public manual reversal has its own narrow grant;
-- the bank wrapper reaches the core only after financial_reverse is verified.
CREATE FUNCTION public._sf_reverse_core(_student uuid,_collection uuid,_reason text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c sf_collections; BEGIN
 SELECT * INTO c FROM sf_collections WHERE id=_collection AND student_id=_student FOR UPDATE;
 IF c.id IS NULL OR length(btrim(coalesce(_reason,'')))<3 THEN RAISE EXCEPTION 'اختر العملية وأدخل السبب'; END IF;
 IF c.accounting_confirmed THEN RAISE EXCEPTION 'العكس المحاسبي يتطلب اعتماد وافق'; END IF;
 IF c.status='reversed' THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM sf_collection_return_lines l WHERE l.collection_id=c.id) THEN RAISE EXCEPTION 'Collection has partial returns; use the remaining-return path'; END IF;
 IF EXISTS(SELECT 1 FROM sf_credit_moves m JOIN sf_allocations a ON a.obligation_id=m.source_obligation_id WHERE a.collection_id=c.id) THEN
  RAISE EXCEPTION 'Credit already used or refunded: special review required';
 END IF;
 UPDATE sf_collections SET status='reversed',updated_at=now() WHERE id=c.id;
 PERFORM _sf_event(c.school_id,c.student_id,'collection_reverse',c.id,to_jsonb(c),jsonb_build_object('amount',c.amount),_reason);
END $$;
CREATE OR REPLACE FUNCTION public.sf_reverse(_student uuid,_collection uuid,_reason text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s uuid; BEGIN
 SELECT school_id INTO s FROM students WHERE id=_student FOR UPDATE;
 PERFORM _sf_guard(s,'reverse');
 PERFORM _sf_reverse_core(_student,_collection,_reason);
END $$;

CREATE OR REPLACE FUNCTION public._sf_credit_move_core(_student uuid,_request_key uuid,_kind text,_source uuid,_target uuid,
 _amount numeric,_method text,_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE st students;o uuid;old sf_credit_moves;src sf_obligations;tg sf_obligations;v uuid; BEGIN
 SELECT * INTO st FROM students WHERE id=_student FOR UPDATE;
 IF st.id IS NULL THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 SELECT org_id INTO o FROM schools WHERE id=st.school_id;
 PERFORM pg_advisory_xact_lock(hashtextextended('sf-credit:'||o||':'||_request_key,0));
 SELECT * INTO old FROM sf_credit_moves WHERE org_id=o AND request_key=_request_key;
 IF old.id IS NOT NULL THEN
  IF old.student_id<>_student OR old.kind<>_kind OR old.source_obligation_id<>_source OR old.target_obligation_id IS DISTINCT FROM _target
   OR old.amount<>_amount OR old.method IS DISTINCT FROM _method OR old.reason IS DISTINCT FROM _reason THEN RAISE EXCEPTION 'مفتاح إعادة المحاولة مستخدم لعملية أخرى'; END IF;
  RETURN old.id;
 END IF;
 IF _request_key IS NULL OR length(btrim(coalesce(_reason,'')))<3 OR _kind NOT IN('apply','refund') THEN RAISE EXCEPTION 'سبب العملية مطلوب'; END IF;
 IF _amount IS NULL OR _amount<=0 OR _amount='NaN'::numeric OR _amount<>round(_amount,2) THEN RAISE EXCEPTION 'مبلغ غير صالح'; END IF;
 SELECT * INTO src FROM sf_obligations WHERE id=_source AND student_id=_student FOR UPDATE;
 IF src.id IS NULL THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 IF _amount>(_sf_balance(src.id)->>'credit')::numeric THEN RAISE EXCEPTION 'المبلغ يتجاوز الرصيد الدائن المتاح'; END IF;
 IF _kind='apply' THEN
  SELECT * INTO tg FROM sf_obligations WHERE id=_target AND student_id=_student FOR UPDATE;
  IF tg.id IS NULL OR tg.id=src.id OR tg.status<>'pending' OR tg.kind='credit' OR tg.school_id<>src.school_id
   OR NOT EXISTS(SELECT 1 FROM schools s1 JOIN schools s2 ON s2.org_id=s1.org_id WHERE s1.id=src.school_id AND s2.id=tg.school_id) THEN RAISE EXCEPTION 'اختر مستحقًا قائمًا للطالب'; END IF;
  IF _amount>(_sf_balance(tg.id)->>'remaining')::numeric THEN RAISE EXCEPTION 'المبلغ يتجاوز المتبقي على المستحق'; END IF;
 ELSIF _method NOT IN('cash','bank','other') THEN RAISE EXCEPTION 'طريقة الاسترداد غير صالحة'; END IF;
 INSERT INTO sf_credit_moves(org_id,request_key,student_id,source_obligation_id,target_obligation_id,kind,amount,method,reason)
 VALUES(o,_request_key,_student,_source,CASE WHEN _kind='apply' THEN _target END,_kind,_amount,_method,_reason) RETURNING id INTO v;
 PERFORM _sf_event(src.school_id,_student,'credit_'||_kind,v,NULL,jsonb_build_object('amount',_amount,'source',_source,
 'source_year',(SELECT name FROM academic_years WHERE id=src.year_id),'target',_target,'kind',tg.kind,'term',tg.term,'method',_method),_reason);
 RETURN v;
END $$;
CREATE OR REPLACE FUNCTION public._sf_credit_move(_student uuid,_request_key uuid,_kind text,_source uuid,_target uuid,
 _amount numeric,_method text,_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s uuid; BEGIN
 SELECT school_id INTO s FROM students WHERE id=_student FOR UPDATE;
 PERFORM _sf_guard(s,'setup');
 RETURN _sf_credit_move_core(_student,_request_key,_kind,_source,_target,_amount,_method,_reason);
END $$;

CREATE FUNCTION public.bank_finance_credit(_group uuid,_key uuid,_p jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g bank_receipt_groups;t bank_transactions;old bank_financial_operations;st students;ob sf_obligations;
 cid uuid;rid uuid;aid uuid;amount numeric;y uuid;payload jsonb:=jsonb_build_object('group',_group,'input',_p);result jsonb; BEGIN
 SELECT * INTO g FROM bank_receipt_groups WHERE id=_group;
 PERFORM _bank_fin_guard(g.school_id,'financial_approve');
 PERFORM set_config('rikaz.bank_financial_rpc','on',true); PERFORM set_config('rikaz.bank_financial_action','credit',true);
 IF _key IS NULL OR jsonb_typeof(_p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Idempotency key and payload required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-fin:'||g.transaction_id,0));
 SELECT * INTO g FROM bank_receipt_groups WHERE id=_group FOR UPDATE;
 SELECT * INTO t FROM bank_transactions WHERE id=g.transaction_id FOR UPDATE;
 SELECT * INTO old FROM bank_financial_operations WHERE org_id=g.org_id AND request_key=_key;
 IF old.request_key IS NOT NULL THEN IF old.payload<>payload OR old.kind<>'credit' THEN RAISE EXCEPTION 'Idempotency payload changed'; END IF; RETURN old.result; END IF;
 amount:=(_p->>'amount')::numeric;
 IF g.status NOT IN('approved','partially_cancelled') OR t.direction<>'in' OR t.status<>'confirmed' OR t.source<>'mock'
  OR amount IS NULL OR amount<=0 OR amount='NaN' OR amount<>round(amount,2) OR amount>g.unallocated_amount
  OR length(btrim(coalesce(_p->>'reason','')))<3 THEN RAISE EXCEPTION 'Invalid or excessive credit funding'; END IF;
 SELECT * INTO st FROM students WHERE id=(_p->>'student_id')::uuid AND school_id=g.school_id FOR UPDATE;
 IF st.id IS NULL OR (g.guardian_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM student_guardians sg WHERE sg.student_id=st.id AND sg.guardian_id=g.guardian_id AND sg.verified AND sg.can_follow))
  OR (_p->>'claim_id') IS NULL OR NOT EXISTS(SELECT 1 FROM bank_transfer_claim_students cs JOIN bank_transfer_claims c ON c.id=cs.claim_id
   WHERE cs.claim_id=(_p->>'claim_id')::uuid AND cs.student_id=st.id AND c.school_id=g.school_id) THEN RAISE EXCEPTION 'Student is not a verified claim child'; END IF;
 y:=coalesce(nullif(_p->>'year_id','')::uuid,(SELECT id FROM academic_years WHERE school_id=g.school_id AND is_current ORDER BY start_date DESC LIMIT 1));
 IF y IS NULL OR NOT EXISTS(SELECT 1 FROM academic_years WHERE id=y AND school_id=g.school_id) THEN RAISE EXCEPTION 'Credit year unavailable'; END IF;
 UPDATE bank_receipt_groups SET status='pending_approval' WHERE id=g.id AND status='approved';
 INSERT INTO sf_obligations(student_id,school_id,year_id,term,kind,price_snapshot,original,amount)
 VALUES(st.id,g.school_id,y,1,'credit',jsonb_build_object('source','bank_unallocated','group',g.id),0,0)
 ON CONFLICT(student_id,year_id,term,kind) DO NOTHING RETURNING * INTO ob;
 IF ob.id IS NULL THEN SELECT * INTO ob FROM sf_obligations WHERE student_id=st.id AND year_id=y AND term=1 AND kind='credit' FOR UPDATE; END IF;
 IF EXISTS(SELECT 1 FROM bank_receipt_allocations a WHERE a.group_id=g.id AND a.obligation_id=ob.id AND a.kind='credit' AND a.status<>'cancelled') THEN
  RAISE EXCEPTION 'Credit already created for this student and group';
 END IF;
 PERFORM set_config('rikaz.sf_transfer_ok','on',true);
 INSERT INTO sf_collections(org_id,student_id,school_id,request_key,payload,amount,method,paid_at,ref,notes)
 VALUES(g.org_id,st.id,g.school_id,_key,payload,amount,'bank',coalesce(t.value_date,t.booking_date,_sf_today()),t.bank_ref,_p->>'reason') RETURNING id INTO cid;
 PERFORM set_config('rikaz.sf_transfer_ok','',true);
 INSERT INTO sf_allocations(collection_id,obligation_id,amount) VALUES(cid,ob.id,amount);
 SET CONSTRAINTS sf_receipt_issue IMMEDIATE;
 SELECT id INTO rid FROM sf_receipts WHERE collection_id=cid; IF rid IS NULL THEN RAISE EXCEPTION 'Receipt issuance failed'; END IF;
 INSERT INTO bank_receipt_allocations(group_id,student_id,year_id,obligation_id,kind,amount,collection_id,receipt_id,status)
 VALUES(g.id,st.id,y,ob.id,'credit',amount,cid,rid,'posted') RETURNING id INTO aid;
 UPDATE bank_receipt_groups SET status='approved',approved_by=auth.uid(),approved_at=now() WHERE id=g.id;
 UPDATE bank_transfer_claims SET financial_status='approved',status='approved',approved_by=auth.uid(),approved_at=now(),revision=revision+1
 WHERE id=(_p->>'claim_id')::uuid AND (SELECT unallocated_amount FROM bank_receipt_groups WHERE id=g.id)=0;
 PERFORM _sf_event(g.school_id,st.id,'credit_funding',cid,NULL,jsonb_build_object('amount',amount,'group',g.id,'obligation',ob.id),_p->>'reason');
 result:=jsonb_build_object('group_id',g.id,'collection_id',cid,'receipt_id',rid,'obligation_id',ob.id,'amount',amount,'unallocated',(SELECT unallocated_amount FROM bank_receipt_groups WHERE id=g.id));
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,after_data) VALUES(g.org_id,g.school_id,'bank_receipt_groups',g.id,'credit_funding',result);
 INSERT INTO bank_financial_operations(org_id,request_key,transaction_id,kind,payload,result) VALUES(g.org_id,_key,g.transaction_id,'credit',payload,result);
 RETURN result;
END $$;

CREATE FUNCTION public.bank_credit_use(_group uuid,_key uuid,_p jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g bank_receipt_groups;old bank_financial_operations;src sf_obligations;tg sf_obligations;mid uuid;payload jsonb:=jsonb_build_object('group',_group,'input',_p);result jsonb; BEGIN
 SELECT * INTO g FROM bank_receipt_groups WHERE id=_group; PERFORM _bank_fin_guard(g.school_id,'financial_approve');
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-fin:'||g.transaction_id,0));
 SELECT * INTO g FROM bank_receipt_groups WHERE id=_group FOR UPDATE;
 SELECT * INTO old FROM bank_financial_operations WHERE org_id=g.org_id AND request_key=_key;
 IF old.request_key IS NOT NULL THEN IF old.payload<>payload OR old.kind<>'credit_use' THEN RAISE EXCEPTION 'Idempotency payload changed'; END IF; RETURN old.result; END IF;
 IF _key IS NULL OR g.status NOT IN('approved','partially_cancelled') THEN RAISE EXCEPTION 'Credit use request invalid'; END IF;
 SELECT * INTO src FROM sf_obligations WHERE id=(_p->>'source_obligation_id')::uuid FOR UPDATE;
 SELECT * INTO tg FROM sf_obligations WHERE id=(_p->>'target_obligation_id')::uuid FOR UPDATE;
 IF src.id IS NULL OR tg.id IS NULL OR src.student_id<>tg.student_id OR NOT EXISTS(SELECT 1 FROM bank_receipt_allocations a
  WHERE a.group_id=g.id AND a.obligation_id=src.id AND a.kind='credit' AND a.status='posted') THEN RAISE EXCEPTION 'Credit source is not funded by this group'; END IF;
 mid:=_sf_credit_move_core(src.student_id,_key,'apply',src.id,tg.id,(_p->>'amount')::numeric,NULL,coalesce(_p->>'reason',''));
 result:=jsonb_build_object('move_id',mid,'amount',(_p->>'amount')::numeric,'source_credit',(_sf_balance(src.id)->>'credit')::numeric,'target_remaining',(_sf_balance(tg.id)->>'remaining')::numeric);
 INSERT INTO bank_financial_operations(org_id,request_key,transaction_id,kind,payload,result) VALUES(g.org_id,_key,g.transaction_id,'credit_use',payload,result);
 RETURN result;
END $$;

CREATE FUNCTION public.bank_finance_return(_group uuid,_key uuid,_p jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g bank_receipt_groups;t bank_transactions;et bank_transactions;old bank_financial_operations;
 line jsonb;uw jsonb;eid uuid;aid uuid;obid uuid;cid uuid;sid uuid;mid uuid;rid uuid;
 a bank_receipt_allocations;c sf_collections;m sf_credit_moves;
 amount numeric:=0;evidence_total numeric:=0;returned_total numeric:=0;cap numeric;v numeric;rid_status text;
 payload jsonb:=jsonb_build_object('group',_group,'input',_p);result jsonb; BEGIN
 SELECT * INTO g FROM bank_receipt_groups WHERE id=_group; PERFORM _bank_fin_guard(g.school_id,'financial_reverse');
 PERFORM set_config('rikaz.bank_financial_rpc','on',true); PERFORM set_config('rikaz.bank_financial_action','return',true);
 IF _key IS NULL OR jsonb_typeof(_p) IS DISTINCT FROM 'object' OR length(btrim(coalesce(_p->>'reason','')))<3
  OR jsonb_typeof(_p->'evidence_ids') IS DISTINCT FROM 'array' OR jsonb_array_length(_p->'evidence_ids')=0
  OR jsonb_typeof(_p->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(_p->'lines')=0 THEN RAISE EXCEPTION 'Return evidence, lines and reason required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-fin:'||g.transaction_id,0));
 SELECT * INTO g FROM bank_receipt_groups WHERE id=_group FOR UPDATE;
 SELECT * INTO t FROM bank_transactions WHERE id=g.transaction_id FOR UPDATE;
 SELECT * INTO old FROM bank_financial_operations WHERE org_id=g.org_id AND request_key=_key;
 IF old.request_key IS NOT NULL THEN IF old.payload<>payload OR old.kind<>'return' THEN RAISE EXCEPTION 'Idempotency payload changed'; END IF; RETURN old.result; END IF;
 IF g.status NOT IN('approved','partially_cancelled') OR t.direction<>'in' OR t.status<>'confirmed' OR t.source<>'mock' THEN RAISE EXCEPTION 'Group is not returnable'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(_p->'evidence_ids') x GROUP BY x HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate return evidence'; END IF;
 PERFORM 1 FROM students WHERE id IN(
  SELECT (x->>'student_id')::uuid FROM jsonb_array_elements(_p->'lines') x WHERE x->>'student_id' IS NOT NULL
  UNION SELECT cm.student_id FROM jsonb_array_elements(coalesce(_p->'credit_unwinds','[]')) x JOIN sf_credit_moves cm ON cm.id=(x->>'move_id')::uuid
 ) ORDER BY id FOR UPDATE;
 FOR eid IN SELECT x::uuid FROM jsonb_array_elements_text(_p->'evidence_ids') x ORDER BY x LOOP
  SELECT * INTO et FROM bank_transactions WHERE id=eid FOR UPDATE;
  IF et.id IS NULL OR et.reversal_of<>t.id OR et.account_id<>t.account_id OR et.currency<>t.currency OR et.source<>'mock'
   OR et.direction NOT IN('return','reversal') OR et.status<>'confirmed' THEN RAISE EXCEPTION 'Invalid bank return evidence'; END IF;
  IF EXISTS(SELECT 1 FROM bank_return_evidence e WHERE e.transaction_id=eid) THEN RAISE EXCEPTION 'Bank return evidence already consumed'; END IF;
  evidence_total:=evidence_total+et.amount;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_p->'lines') x GROUP BY x->>'obligation_id' HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate return obligation'; END IF;
 FOR line IN SELECT x FROM jsonb_array_elements(_p->'lines') x ORDER BY x->>'obligation_id' LOOP
  v:=(line->>'amount')::numeric;
  IF v IS NULL OR v<=0 OR v='NaN' OR v<>round(v,2) THEN RAISE EXCEPTION 'Invalid return amount'; END IF;
  IF line->>'obligation_id' IS NULL THEN
   IF line->>'collection_id' IS NOT NULL OR line->>'student_id' IS NOT NULL THEN RAISE EXCEPTION 'Invalid unallocated return line'; END IF;
   SELECT coalesce(sum(l.amount),0) INTO cap FROM sf_collection_return_lines l JOIN bank_return_evidence e ON e.return_id=l.return_id
   WHERE e.group_id=g.id AND l.obligation_id IS NULL;
   IF cap+v>g.unallocated_amount THEN RAISE EXCEPTION 'Unallocated return exceeds available amount'; END IF;
  ELSE
   obid:=(line->>'obligation_id')::uuid;
   SELECT * INTO a FROM bank_receipt_allocations WHERE group_id=g.id AND obligation_id=obid AND status='posted' FOR UPDATE;
   IF a.id IS NULL THEN RAISE EXCEPTION 'Return line is not an original bank allocation'; END IF;
   SELECT * INTO c FROM sf_collections WHERE id=a.collection_id FOR UPDATE;
   IF c.status='reversed' OR c.accounting_confirmed THEN RAISE EXCEPTION 'Collection is reversed or officially confirmed'; END IF;
   SELECT a.amount-coalesce(sum(l.amount),0) INTO cap FROM sf_collection_return_lines l WHERE l.bank_allocation_id=a.id;
   IF v>cap THEN RAISE EXCEPTION 'Return exceeds remaining original allocation'; END IF;
  END IF;
  amount:=amount+v;
 END LOOP;
 IF amount<>evidence_total THEN RAISE EXCEPTION 'Return lines must equal bank evidence total'; END IF;
 FOR uw IN SELECT x FROM jsonb_array_elements(coalesce(_p->'credit_unwinds','[]')) x ORDER BY x->>'move_id' LOOP
  v:=(uw->>'amount')::numeric;
  SELECT * INTO m FROM sf_credit_moves WHERE id=(uw->>'move_id')::uuid FOR UPDATE;
  IF m.id IS NULL OR m.kind<>'apply' OR v IS NULL OR v<=0 OR v='NaN' OR v<>round(v,2)
   OR NOT EXISTS(SELECT 1 FROM bank_receipt_allocations ba WHERE ba.group_id=g.id AND ba.obligation_id=m.source_obligation_id AND ba.kind='credit' AND ba.status='posted') THEN
   RAISE EXCEPTION 'Credit unwind has no provenance in this bank group';
  END IF;
  SELECT m.amount-coalesce(sum(x.amount),0) INTO cap FROM sf_credit_compensations x WHERE x.move_id=m.id;
  IF v>cap THEN RAISE EXCEPTION 'Credit unwind exceeds original move'; END IF;
 END LOOP;
 -- A return may reopen debt, but may never leave negative recorded funding.
 FOR obid IN SELECT DISTINCT (x->>'obligation_id')::uuid FROM jsonb_array_elements(_p->'lines') x WHERE x->>'obligation_id' IS NOT NULL LOOP
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v FROM jsonb_array_elements(_p->'lines') x WHERE x->>'obligation_id'=obid::text;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO cap FROM jsonb_array_elements(coalesce(_p->'credit_unwinds','[]')) x
   JOIN sf_credit_moves cm ON cm.id=(x->>'move_id')::uuid WHERE cm.source_obligation_id=obid;
  IF (_sf_balance(obid)->>'recorded')::numeric-v+cap<0 THEN RAISE EXCEPTION 'Credit already used: explicit sufficient unwind required'; END IF;
 END LOOP;
 INSERT INTO sf_collection_returns(org_id,school_id,request_key,amount,reason,payload)
 VALUES(g.org_id,g.school_id,_key,amount,_p->>'reason',payload) RETURNING id INTO rid;
 FOR line IN SELECT x FROM jsonb_array_elements(_p->'lines') x LOOP
  v:=(line->>'amount')::numeric;
  IF line->>'obligation_id' IS NULL THEN
   INSERT INTO sf_collection_return_lines(return_id,amount) VALUES(rid,v);
  ELSE
   SELECT ba.id,ba.collection_id,ba.student_id INTO aid,cid,sid FROM bank_receipt_allocations ba WHERE ba.group_id=g.id AND ba.obligation_id=(line->>'obligation_id')::uuid AND ba.status='posted';
   INSERT INTO sf_collection_return_lines(return_id,student_id,collection_id,obligation_id,bank_allocation_id,amount)
   VALUES(rid,sid,cid,(line->>'obligation_id')::uuid,aid,v);
   PERFORM _sf_event(g.school_id,sid,'collection_return',cid,jsonb_build_object('amount',0),jsonb_build_object('return_id',rid,'obligation_id',(line->>'obligation_id')::uuid,'amount',v),_p->>'reason');
  END IF;
 END LOOP;
 FOR uw IN SELECT x FROM jsonb_array_elements(coalesce(_p->'credit_unwinds','[]')) x LOOP
  mid:=(uw->>'move_id')::uuid;v:=(uw->>'amount')::numeric;
  INSERT INTO sf_credit_compensations(return_id,move_id,amount) VALUES(rid,mid,v);
  SELECT cm.student_id INTO sid FROM sf_credit_moves cm WHERE cm.id=mid;
  PERFORM _sf_event(g.school_id,sid,'credit_unwind',mid,NULL,jsonb_build_object('return_id',rid,'amount',v),_p->>'reason');
 END LOOP;
 FOR eid IN SELECT x::uuid FROM jsonb_array_elements_text(_p->'evidence_ids') x LOOP
  SELECT bt.amount INTO v FROM bank_transactions bt WHERE bt.id=eid;
  INSERT INTO bank_return_evidence(return_id,group_id,transaction_id,amount) VALUES(rid,g.id,eid,v);
 END LOOP;
 SELECT coalesce(sum(e.amount),0) INTO returned_total FROM bank_return_evidence e WHERE e.group_id=g.id;
 rid_status:=CASE WHEN returned_total=g.total_amount THEN 'reversed' ELSE 'partially_cancelled' END;
 UPDATE bank_receipt_groups SET status=rid_status,cancel_refs=cancel_refs||jsonb_build_array(jsonb_build_object('return_id',rid,'amount',amount,'reason',_p->>'reason','actor',auth.uid())) WHERE id=g.id;
 UPDATE bank_transfer_claims SET financial_status=CASE WHEN rid_status='reversed' THEN 'reversed' ELSE 'partially_returned' END,revision=revision+1 WHERE transaction_id=g.transaction_id;
 result:=jsonb_build_object('return_id',rid,'group_id',g.id,'amount',amount,'status',rid_status,'returned_total',returned_total,'net_collected',g.total_amount-returned_total);
 INSERT INTO bank_events(org_id,school_id,entity,entity_id,action,after_data) VALUES(g.org_id,g.school_id,'bank_receipt_groups',g.id,'financial_return',result);
 INSERT INTO bank_financial_operations(org_id,request_key,transaction_id,kind,payload,result) VALUES(g.org_id,_key,g.transaction_id,'return',payload,result);
 RETURN result;
END $$;

-- The transition remains atomic and is legal only through the guarded return service.
CREATE OR REPLACE FUNCTION public._bank_step_ok(_kind text,_from text,_to text) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT _bank_step_phase6(_kind,_from,_to) OR (_kind,_from,_to) IN
 (('group','approved','pending_approval'),('match','approved','pending_approval'),('match','pending_approval','approved'),('match','confirmed','approved'),('claim','pending_financial','approved'),
  ('claim','approved','pending_financial'),('txn_match','approved','pending_approval'),('txn_match','pending_approval','approved'),('txn_match','previous_payment','pending_approval'),
  ('group','approved','partially_cancelled'),('group','approved','reversed'),('group','partially_cancelled','partially_cancelled'),('group','partially_cancelled','reversed'))
 OR (_kind='recon' AND _from='approved' AND _to='open' AND current_setting('rikaz.bank_settlement_reopen',true)='on') $$;

CREATE OR REPLACE FUNCTION public.sf_dashboard(_school uuid,_year uuid DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb;yk text; BEGIN
 PERFORM _sf_guard(_school,'view'); yk:=(SELECT name FROM academic_years WHERE id=_year);
 WITH ob AS (SELECT b.*,_sf_balance(b.id) bal FROM sf_obligations b WHERE b.school_id=_school AND (_year IS NULL OR b.year_id=_year) AND b.status<>'void'),
 prev AS (SELECT DISTINCT b.id,b.student_id,b.due_date,b.status,ca.created_at carried_at,_sf_balance(b.id) bal FROM sf_carries ca JOIN sf_obligations b ON b.id=ca.obligation_id WHERE yk IS NOT NULL AND ca.to_key=yk AND b.school_id=_school),
 per AS (SELECT student_id,sum((bal->>'net')::numeric) net,sum((bal->>'recorded')::numeric) rec,sum((bal->>'remaining')::numeric) rem,bool_and(status='exempt' OR (bal->>'net')::numeric=0) ex FROM ob GROUP BY student_id),
 col AS (SELECT c.id,c.paid_at,sum(a.amount-coalesce((SELECT sum(l.amount) FROM sf_collection_return_lines l WHERE l.collection_id=c.id AND l.obligation_id=a.obligation_id),0)) amt
  FROM sf_collections c JOIN sf_allocations a ON a.collection_id=c.id JOIN ob ON ob.id=a.obligation_id WHERE c.status<>'reversed' GROUP BY c.id,c.paid_at)
 SELECT jsonb_build_object('tuition',coalesce((SELECT sum((bal->>'gross')::numeric) FROM ob WHERE kind='tuition'),0),
 'transport',coalesce((SELECT sum((bal->>'gross')::numeric) FROM ob WHERE kind='transport'),0),
 'discount',coalesce((SELECT sum((bal->>'discount')::numeric) FROM ob),0),
 'sibling',coalesce((SELECT sum(a.amount) FROM sf_applied a JOIN ob ON ob.id=a.obligation_id JOIN sf_discounts d ON d.id=a.discount_id WHERE a.active AND d.sibling_min IS NOT NULL),0),
 'net',coalesce((SELECT sum((bal->>'net')::numeric) FROM ob),0),'recorded',coalesce((SELECT sum((bal->>'recorded')::numeric) FROM ob),0),
 'cash',coalesce((SELECT sum((bal->>'cash')::numeric) FROM ob),0),'remaining',coalesce((SELECT sum((bal->>'remaining')::numeric) FROM ob),0),
 'overdue',coalesce((SELECT sum((bal->>'remaining')::numeric) FROM ob WHERE status='pending' AND due_date IS NOT NULL AND due_date<_sf_today()),0),
 'credit',coalesce((SELECT sum((bal->>'credit')::numeric) FROM ob),0),'previous_remaining',coalesce((SELECT sum((bal->>'remaining')::numeric) FROM prev),0),
 'previous_credit',coalesce((SELECT sum((bal->>'credit')::numeric) FROM prev),0),
 'previous_overdue',coalesce((SELECT sum((bal->>'remaining')::numeric) FROM prev WHERE status='pending' AND due_date<_sf_today()),0),
 'previous_students',(SELECT count(DISTINCT student_id) FROM prev WHERE (bal->>'remaining')::numeric>0),
 'previous_collected',coalesce((SELECT sum(a.amount-coalesce((SELECT sum(l.amount) FROM sf_collection_return_lines l WHERE l.collection_id=c.id AND l.obligation_id=a.obligation_id),0))
  FROM sf_allocations a JOIN sf_collections c ON c.id=a.collection_id AND c.status<>'reversed' JOIN prev ON prev.id=a.obligation_id WHERE c.created_at>=prev.carried_at),0),
 'paid_full',(SELECT count(*) FROM per WHERE NOT ex AND rem=0),'paid_partial',(SELECT count(*) FROM per WHERE NOT ex AND rem>0 AND rec>0),
 'unpaid',(SELECT count(*) FROM per WHERE NOT ex AND rec=0 AND rem>0),'exempt',(SELECT count(*) FROM per WHERE ex),
 'today',coalesce((SELECT sum(amt) FROM col WHERE paid_at=_sf_today()),0),'month',coalesce((SELECT sum(amt) FROM col WHERE date_trunc('month',paid_at)=date_trunc('month',_sf_today())),0),
 'daily',coalesce((SELECT jsonb_agg(jsonb_build_object('day',d,'amount',s) ORDER BY d DESC) FROM (SELECT paid_at d,sum(amt) s FROM col WHERE paid_at>=_sf_today()-30 GROUP BY paid_at) x),'[]'),
 'monthly',coalesce((SELECT jsonb_agg(jsonb_build_object('month',m,'amount',s) ORDER BY m DESC) FROM (SELECT to_char(paid_at,'YYYY-MM') m,sum(amt) s FROM col GROUP BY 1) x),'[]'),
 'returned',coalesce((SELECT sum(l.amount) FROM sf_collection_return_lines l JOIN sf_collections c ON c.id=l.collection_id WHERE c.school_id=_school),0),'updated_at',now()) INTO r;
 RETURN r;
END $$;

REVOKE EXECUTE ON FUNCTION public._sf_reverse_core(uuid,uuid,text),public._sf_credit_move_core(uuid,uuid,text,uuid,uuid,numeric,text,text),
 public.bank_finance_credit(uuid,uuid,jsonb),public.bank_credit_use(uuid,uuid,jsonb),public.bank_finance_return(uuid,uuid,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_reverse_core(uuid,uuid,text),public._sf_credit_move_core(uuid,uuid,text,uuid,uuid,numeric,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.bank_finance_credit(uuid,uuid,jsonb),public.bank_credit_use(uuid,uuid,jsonb),public.bank_finance_return(uuid,uuid,jsonb) TO authenticated,service_role;
COMMIT;
