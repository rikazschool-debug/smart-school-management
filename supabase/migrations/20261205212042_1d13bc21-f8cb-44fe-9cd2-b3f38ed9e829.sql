create or replace function public.pg_begin(_student uuid,_obligation uuid,_amount numeric,_key uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare b sf_obligations;g pg_gateways;r pg_requests;begin
if auth.uid() is null or not coalesce(is_guardian_of(_student),false) then raise exception 'غير مصرح' using errcode='42501';end if;
select * into b from sf_obligations where id=_obligation and student_id=_student for update;
if b.id is null or b.status<>'pending' or not exists(select 1 from students st join schools s on s.id=st.school_id where st.id=_student and st.school_id=b.school_id and s.is_active and section_enabled(s.org_id,'finance')) then raise exception 'مستحق غير متاح';end if;
select * into r from pg_requests where guardian_id=auth.uid() and request_key=_key;
if r.id is not null then if r.student_id<>_student or r.obligation_id<>_obligation or r.amount<>_amount then raise exception 'إعادة محاولة مختلفة';end if;return jsonb_build_object('id',r.id,'gateway_id',r.gateway_id,'amount',r.amount,'currency',r.currency,'checkout_url',r.checkout_url);end if;
if _key is null or _amount is null or _amount<=0 or _amount='NaN'::numeric or _amount<>round(_amount,2) or _amount>(_sf_balance(b.id)->>'remaining')::numeric then raise exception 'مبلغ غير صالح أو أكبر من المستحق';end if;
select gg.* into g from pg_gateways gg join pg_school_gateways s on s.gateway_id=gg.id and s.school_id=b.school_id and s.is_default where gg.last_test_ok and gg.last_payment_test_at is not null and gg.config->>'environment'='test' and section_enabled(gg.org_id,'integrations');
if g.id is null then raise exception 'لا توجد بوابة دفع مفعّلة لهذه المدرسة';end if;
insert into pg_requests(org_id,school_id,student_id,obligation_id,gateway_id,gateway_revision,guardian_id,amount,request_key) values(g.org_id,b.school_id,_student,b.id,g.id,g.revision,auth.uid(),_amount,_key) returning * into r;
insert into pg_events(org_id,gateway_id,request_id,actor_id,event) values(g.org_id,g.id,r.id,auth.uid(),'payment_requested');
return jsonb_build_object('id',r.id,'gateway_id',g.id,'amount',r.amount,'currency',r.currency,'checkout_url',r.checkout_url);end$$;