alter table public.sf_collections add column payment_gateway jsonb;
create function public._pg_collection_metadata() returns trigger language plpgsql security definer set search_path=public as $$
declare r pg_requests; g pg_gateways; rid text:=current_setting('rikaz.pg_confirm_request',true);
begin
new.payment_gateway:=null;
if nullif(rid,'') is null then return new; end if;
select * into r from pg_requests where id=rid::uuid and student_id=new.student_id and school_id=new.school_id and request_key is not null;
select * into g from pg_gateways where id=r.gateway_id;
if r.id is null or r.status<>'pending' or new.request_key<>r.id or new.method<>'electronic' or new.amount<>r.amount or new.ref is distinct from r.transaction_id then raise exception 'تأكيد دفع غير مطابق';end if;
new.payment_gateway:=jsonb_build_object('gateway_id',g.id,'name',g.config->>'name','transaction',r.transaction_id,'request_id',r.id,'confirmed_at',now(),'currency',r.currency,'obligation_id',r.obligation_id);
return new;end$$;
create trigger pg_collection_metadata before insert on public.sf_collections for each row execute function public._pg_collection_metadata();
create function public._pg_receipt_metadata() returns trigger language plpgsql security definer set search_path=public as $$
declare meta jsonb;r pg_requests;
begin
select payment_gateway into meta from sf_collections where id=new.collection_id;
if meta is null then return new;end if;
new.snapshot:=(new.snapshot-'actor'-'payer')||jsonb_build_object('payment_gateway',meta,'currency',meta->>'currency');
select * into r from pg_requests where collection_id=new.collection_id and status='paid';
if r.id is null then raise exception 'سند دفع بلا تأكيد نهائي';end if;
insert into pg_events(org_id,gateway_id,request_id,actor_id,event) values(r.org_id,r.gateway_id,r.id,r.guardian_id,'electronic_receipt_issued');
return new;end$$;
create trigger pg_receipt_metadata before insert on public.sf_receipts for each row execute function public._pg_receipt_metadata();
create or replace function public._pg_confirm(_request uuid,_status text,_transaction text,_reference text,_amount numeric,_currency text) returns jsonb language plpgsql security definer set search_path=public as $$
declare r pg_requests;g pg_gateways;cid uuid;old_claims text:=current_setting('request.jwt.claims',true);old_sub text:=current_setting('request.jwt.claim.sub',true);old_confirm text:=current_setting('rikaz.pg_confirm_request',true);
begin
select * into r from pg_requests where id=_request for update;select * into g from pg_gateways where id=r.gateway_id;
if r.id is null or _reference is distinct from r.id::text or _transaction is distinct from r.transaction_id or _amount is distinct from r.amount or _currency is distinct from r.currency then raise exception 'بيانات التأكيد لا تطابق طلب الدفع';end if;
if r.status='paid' then return jsonb_build_object('status','paid','collection_id',r.collection_id,'duplicate',true);end if;
if r.status in ('failed','cancelled') then return jsonb_build_object('status',r.status);end if;
if _status not in ('pending','paid','failed','cancelled') then raise exception 'حالة غير صالحة';end if;
if _status='paid' then
perform set_config('request.jwt.claim.sub',g.configured_by::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g.configured_by,'role','authenticated')::text,true);
if not coalesce(is_org_owner(r.org_id),false) then raise exception 'مسؤول البوابة غير مخوّل';end if;
perform set_config('rikaz.pg_confirm_request',r.id::text,true);
cid:=sf_collect(r.student_id,r.id,jsonb_build_object('method','electronic','paid_at',(now() at time zone 'Asia/Riyadh')::date,'ref',r.transaction_id,'notes','تأكيد خادمي من بوابة دفع اختبار','allocations',jsonb_build_array(jsonb_build_object('obligation_id',r.obligation_id,'amount',r.amount))));
perform set_config('rikaz.pg_confirm_request',coalesce(old_confirm,''),true);
perform set_config('request.jwt.claims',coalesce(old_claims,''),true);perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
end if;
update pg_requests set status=_status,collection_id=cid where id=r.id;update pg_gateways set last_operation_at=now() where id=g.id;
insert into pg_events(org_id,gateway_id,request_id,actor_id,event) values(r.org_id,g.id,r.id,r.guardian_id,'verification_'||_status);
return jsonb_build_object('status',_status,'collection_id',cid,'duplicate',false);end$$;
create or replace function public.sf_collection_lines(_school uuid,_year uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare ystart date;yk text;
begin
perform _sf_guard(_school,'view');select start_date,name into ystart,yk from academic_years where id=_year;
return coalesce((select jsonb_agg(jsonb_build_object('collection_id',c.id,'paid_at',c.paid_at,'created_at',c.created_at,'method',c.method,'status',c.status,'actor',coalesce(_adm_name(c.created_by),''),'payment_gateway',c.payment_gateway,'ref',c.ref,
'student_id',st.id,'name',st.full_name,'cls',private._sf_cls(st.id),'school',sc.name,'kind',b.kind,'term',b.term,'year',y.name,
'previous',_year is not null and b.year_id<>_year and y.start_date<ystart,'amount',a.amount,'receipt',(select r.number from sf_receipts r where r.collection_id=c.id)) order by c.paid_at desc,c.created_at desc)
from sf_collections c join sf_allocations a on a.collection_id=c.id join sf_obligations b on b.id=a.obligation_id join academic_years y on y.id=b.year_id join students st on st.id=c.student_id join schools sc on sc.id=c.school_id
where c.school_id=_school and (_year is null or b.year_id=_year or (y.start_date<ystart and exists(select 1 from sf_carries cr where cr.obligation_id=b.id and cr.to_key=yk and c.created_at>=cr.created_at)))),'[]'::jsonb);end$$;
revoke all on function public._pg_collection_metadata(),public._pg_receipt_metadata(),public._pg_confirm(uuid,text,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public._pg_collection_metadata(),public._pg_receipt_metadata(),public._pg_confirm(uuid,text,text,text,numeric,text) to service_role;