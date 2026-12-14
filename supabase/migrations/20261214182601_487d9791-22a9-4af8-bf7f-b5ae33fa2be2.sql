CREATE OR REPLACE FUNCTION public.sf_dashboard(_school uuid, _year uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare r jsonb; yk text; begin
 perform _sf_guard(_school,'view'); yk:=(select name from academic_years where id=_year);
 with ob as (select b.*, _sf_balance(b.id) bal from sf_obligations b where b.school_id=_school and (_year is null or b.year_id=_year) and b.status<>'void' and not exists(select 1 from students sx where sx.id=b.student_id and sx.is_synthetic)),
 prev as (select distinct b.id,b.student_id,b.due_date,b.status,ca.created_at carried_at,_sf_balance(b.id) bal from sf_carries ca join sf_obligations b on b.id=ca.obligation_id where yk is not null and ca.to_key=yk and b.school_id=_school and not exists(select 1 from students sx where sx.id=b.student_id and sx.is_synthetic)),
 per as (select student_id, sum((bal->>'net')::numeric) net, sum((bal->>'recorded')::numeric) rec, sum((bal->>'remaining')::numeric) rem, bool_and(status='exempt' or (bal->>'net')::numeric=0) ex from ob group by student_id),
 col as (select c.id,c.paid_at,sum(a.amount) amt from sf_collections c join sf_allocations a on a.collection_id=c.id
   where c.status<>'reversed' and (a.obligation_id in(select id from ob) or exists(select 1 from prev where prev.id=a.obligation_id and c.created_at>=prev.carried_at)) group by c.id,c.paid_at)
 select jsonb_build_object(
  'tuition',coalesce((select sum((bal->>'gross')::numeric) from ob where kind='tuition'),0),
  'transport',coalesce((select sum((bal->>'gross')::numeric) from ob where kind='transport'),0),
  'discount',coalesce((select sum((bal->>'discount')::numeric) from ob),0),
  'sibling',coalesce((select sum(a.amount) from sf_applied a join ob on ob.id=a.obligation_id join sf_discounts d on d.id=a.discount_id where a.active and d.sibling_min is not null),0),
  'net',coalesce((select sum((bal->>'net')::numeric) from ob),0),
  'recorded',coalesce((select sum((bal->>'recorded')::numeric) from ob),0),
  'cash',coalesce((select sum((bal->>'cash')::numeric) from ob),0),
  'remaining',coalesce((select sum((bal->>'remaining')::numeric) from ob),0),
  'overdue',coalesce((select sum((bal->>'remaining')::numeric) from ob where status='pending' and due_date is not null and due_date<_sf_today()),0),
  'credit',coalesce((select sum((bal->>'credit')::numeric) from ob),0),
  'previous_remaining',coalesce((select sum((bal->>'remaining')::numeric) from prev),0),
  'previous_credit',coalesce((select sum((bal->>'credit')::numeric) from prev),0),
  'previous_overdue',coalesce((select sum((bal->>'remaining')::numeric) from prev where status='pending' and due_date<_sf_today()),0),
  'previous_students',(select count(distinct student_id) from prev where (bal->>'remaining')::numeric>0),
  'previous_collected',coalesce((select sum(a.amount) from sf_allocations a join sf_collections c on c.id=a.collection_id and c.status<>'reversed' join prev on prev.id=a.obligation_id where c.created_at>=prev.carried_at),0),
  'paid_full',(select count(*) from per where not ex and rem=0),
  'paid_partial',(select count(*) from per where not ex and rem>0 and rec>0),
  'unpaid',(select count(*) from per where not ex and rec=0 and rem>0),
  'exempt',(select count(*) from per where ex),
  'today',coalesce((select sum(amt) from col where paid_at=_sf_today()),0),
  'month',coalesce((select sum(amt) from col where date_trunc('month',paid_at)=date_trunc('month',_sf_today())),0),
  'daily',coalesce((select jsonb_agg(jsonb_build_object('day',d,'amount',s) order by d desc) from (select paid_at d,sum(amt) s from col where paid_at>=_sf_today()-30 group by paid_at) x),'[]'),
  'monthly',coalesce((select jsonb_agg(jsonb_build_object('month',m,'amount',s) order by m desc) from (select to_char(paid_at,'YYYY-MM') m,sum(amt) s from col group by 1) x),'[]'),
  'updated_at',now()) into r;
 return r; end$function$;

CREATE OR REPLACE FUNCTION public.sf_report(_school uuid, _year uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$declare yk text; begin
 perform _sf_guard(_school,'view'); yk:=(select name from academic_years where id=_year);
 return jsonb_build_object('mode','operational','accounting_status','disabled',
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',st.id,'name',st.full_name,'national_id',st.national_id,
   'student_status',st.status,
   'fees_unset',(_year is not null and not exists(select 1 from sf_obligations b where b.student_id=st.id and b.school_id=_school and b.year_id=_year)),
   'grade',(select g.name from enrollments en join sections se on se.id=en.section_id join grades g on g.id=se.grade_id where en.student_id=st.id and en.status='active' order by en.created_at desc limit 1),
   'placed',exists(select 1 from enrollments where student_id=st.id and status='active'),
   'exempt_transport',exists(select 1 from sf_transport t where t.student_id=st.id and t.exempt and (_year is null or t.year_id=_year)),
   'transport_active',exists(select 1 from sf_transport t where t.student_id=st.id and t.active and (_year is null or t.year_id=_year)),
   'overdue',exists(select 1 from sf_obligations b where b.student_id=st.id and b.school_id=_school and b.status='pending' and b.due_date<_sf_today() and (_sf_balance(b.id)->>'remaining')::numeric>0 and (_year is null or b.year_id=_year or exists(select 1 from sf_carries ca where ca.obligation_id=b.id and ca.to_key=yk))),
   'previous',case when yk is null then 0 else coalesce((select sum((_sf_balance(c.obligation_id)->>'remaining')::numeric) from sf_carries c join sf_obligations origin on origin.id=c.obligation_id where c.student_id=st.id and origin.school_id=_school and c.to_key=yk),0) end,
   'previous_credit',case when yk is null then 0 else coalesce((select sum((_sf_balance(c.obligation_id)->>'credit')::numeric) from sf_carries c join sf_obligations origin on origin.id=c.obligation_id where c.student_id=st.id and origin.school_id=_school and c.to_key=yk),0) end,
   'obligations',(select jsonb_agg(jsonb_build_object('term',b.term,'kind',b.kind,'status',b.status,'balance',_sf_balance(b.id))) from sf_obligations b where b.student_id=st.id and b.school_id=_school and (_year is null or b.year_id=_year))))
  from students st where not st.is_synthetic and (st.school_id=_school or exists(select 1 from sf_obligations hist where hist.student_id=st.id and hist.school_id=_school and (_year is null or hist.year_id=_year)) or exists(select 1 from enrollments hist where hist.student_id=st.id and hist.school_id=_school and hist.year_id=_year) or exists(select 1 from sf_carries hist join sf_obligations hb on hb.id=hist.obligation_id where hist.student_id=st.id and hb.school_id=_school and hist.to_key=yk)) and (exists(select 1 from sf_obligations where student_id=st.id and (_year is null or year_id=_year))
    or (yk is not null and exists(select 1 from sf_carries c join sf_obligations origin on origin.id=c.obligation_id where c.student_id=st.id and origin.school_id=_school and c.to_key=yk))
    or (_year is not null and exists(select 1 from enrollments en where en.student_id=st.id and en.year_id=_year and en.status in ('active','ended')))
    or (_year is not null and exists(select 1 from promo_items pi where pi.student_id=st.id and pi.to_year_id=_year and pi.action in ('promote','repeat'))))),'[]'),
 'collections',coalesce((select jsonb_agg(to_jsonb(c)-'payload') from sf_collections c where c.school_id=_school and not exists(select 1 from students sx where sx.id=c.student_id and sx.is_synthetic) and (_year is null or exists(select 1 from sf_allocations a join sf_obligations b on b.id=a.obligation_id where a.collection_id=c.id and b.year_id=_year))),'[]'),
 'outbox',case when _sf_ok(_school,'setup') then coalesce((select jsonb_agg(to_jsonb(q)) from sf_outbox q join sf_events e on e.id=q.event_id where e.school_id=_school),'[]') else '[]'::jsonb end);
 end$function$;

CREATE OR REPLACE FUNCTION public.sf_outlet_report(_school uuid, _from date, _to date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT _sf_ok(_school,'view') THEN RAISE EXCEPTION 'لا تملك صلاحية عرض تقارير حسابات الطلاب لهذا الفرع' USING errcode='42501'; END IF;
 RETURN jsonb_build_object(
  'collections', coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'paid_at',c.paid_at,'amount',c.amount,'status',c.status,'method',c.method,
     'method_name',pm.name,'outlet_id',c.outlet_id,'outlet',o.name,'outlet_kind',o.kind,'collector',p.full_name,'collector_id',c.collector_id,
     'school',ss.name,'collect_school',cs.name,'student',st.full_name,'posted',c.wafeq_id IS NOT NULL,
     'unsettled', o.kind='pos' AND NOT EXISTS(SELECT 1 FROM sf_pos_settlements s WHERE s.outlet_id=c.outlet_id AND s.day=c.paid_at::date),
     'matched',EXISTS(SELECT 1 FROM bank_transaction_matches m WHERE m.collection_id=c.id)) ORDER BY c.paid_at DESC)
   FROM sf_collections c LEFT JOIN sf_outlets o ON o.id=c.outlet_id LEFT JOIN sf_pay_methods pm ON pm.id=c.method_id
   LEFT JOIN profiles p ON p.id=c.collector_id LEFT JOIN schools ss ON ss.id=c.school_id LEFT JOIN schools cs ON cs.id=c.collect_school_id
   LEFT JOIN students st ON st.id=c.student_id
   WHERE (c.school_id=_school OR c.collect_school_id=_school) AND c.paid_at::date BETWEEN _from AND _to AND NOT coalesce(st.is_synthetic,false)),'[]'),
  'boxes', coalesce((SELECT jsonb_agg(jsonb_build_object('outlet',o.name,'opened_at',b.opened_at,'status',b.status,'expected',b.expected,'counted',b.counted,'difference',b.difference,
     'deposited',(SELECT coalesce(sum(amount),0) FROM sf_box_deposits d WHERE d.session_id=b.id)) ORDER BY b.opened_at DESC)
   FROM sf_box_sessions b JOIN sf_outlets o ON o.id=b.outlet_id WHERE b.school_id=_school AND b.opened_at::date BETWEEN _from AND _to),'[]'),
  'pos', coalesce((SELECT jsonb_agg(jsonb_build_object('outlet',o.name,'day',s.day,'gross',s.gross,'fee',s.fee,'fee_vat',s.fee_vat,'net',s.net,
     'matched',EXISTS(SELECT 1 FROM sf_deposit_matches m WHERE m.kind='pos' AND m.source_id=s.id AND m.status='matched')) ORDER BY s.day DESC)
   FROM sf_pos_settlements s JOIN sf_outlets o ON o.id=s.outlet_id WHERE s.school_id=_school AND s.day BETWEEN _from AND _to),'[]'));
END $function$;