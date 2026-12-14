CREATE OR REPLACE FUNCTION public._sf_validate()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$begin
 if tg_table_name='sf_prices' then
  if new.kind not in ('tuition','transport') or new.status not in ('draft','approved','inactive') or new.term1<0 or new.term2<0 or new.term1='NaN'::numeric or new.term2='NaN'::numeric then raise exception 'تهيئة رسوم غير صالحة'; end if;
  if not exists(select 1 from academic_years where id=new.year_id and school_id=new.school_id) then raise exception 'العام خارج الفرع'; end if;
  if new.kind='tuition' then
   if new.transport_type<>'' or not exists(select 1 from grades where id=new.grade_id and school_id=new.school_id) then raise exception 'اختر صفاً من الفرع'; end if;
  elsif new.grade_id is not null or new.transport_type not in ('round_trip','outbound','return') then raise exception 'نوع نقل غير صالح'; end if;
 elsif tg_table_name='sf_discounts' then
  if length(btrim(new.name))=0 or length(new.name)>160 or length(btrim(new.year_key))=0 or new.value_type not in ('percent','fixed') or new.kind not in ('tuition','transport','both') or new.value<0 or new.value='NaN'::numeric or (new.value_type='percent' and new.value>100) or new.starts>new.ends or (new.cap is not null and (new.cap<0 or new.cap='NaN'::numeric)) or new.fixed_scope not in ('per_item','per_term','total') or new.sibling_mode not in ('all','second','tiers') or (new.sibling_min is not null and new.sibling_min<2) or cardinality(new.terms)=0 or not new.terms <@ array[1,2] then raise exception 'تهيئة خصم غير صالحة'; end if;
  if exists(select 1 from unnest(new.school_ids) x where not exists(select 1 from schools where id=x and org_id=new.org_id)) or exists(select 1 from unnest(new.grade_ids) x where not exists(select 1 from grades g join schools sc on sc.id=g.school_id where g.id=x and sc.org_id=new.org_id)) or exists(select 1 from unnest(new.stage_ids) x where not exists(select 1 from stages g join schools sc on sc.id=g.school_id where g.id=x and sc.org_id=new.org_id)) then raise exception 'نطاق الخصم خارج المجموعة'; end if;
 elsif tg_table_name='sf_obligations' then
  if new.term not in (1,2)
     or (new.kind not in ('tuition','transport')
         AND NOT (new.kind='credit' AND public._bank_fin_scope_school(new.school_id))
         -- Extra-fee dues: kind «extra:<fee id>» must name a fee of the same school and year.
         AND NOT (public._sf_extra_fee_id(new.kind) IS NOT NULL AND EXISTS(SELECT 1 FROM sf_extra_fees f WHERE f.id=public._sf_extra_fee_id(new.kind) AND f.school_id=new.school_id AND f.year_id=new.year_id)))
     or new.amount<0 or new.original<0 or new.amount='NaN'::numeric or new.original='NaN'::numeric or new.status not in ('pending','exempt','void') then raise exception 'مستحق غير صالح'; end if;
  if not exists(select 1 from students where id=new.student_id and school_id=new.school_id) or not exists(select 1 from academic_years where id=new.year_id and school_id=new.school_id) then raise exception 'نطاق مستحق غير صالح'; end if;
 elsif tg_table_name='sf_applied' then
  if new.amount<0 or new.amount='NaN'::numeric then raise exception 'خصم غير صالح'; end if;
 elsif tg_table_name='sf_transport' then
  if new.term not in (1,2) or (new.active and (new.bus_id is null or new.transport_type not in ('round_trip','outbound','return'))) then raise exception 'اشتراك غير صالح'; end if;
 elsif tg_table_name='sf_settings' then
  if new.mode<>'disabled' or new.mappings::text ~* '(api.?key|secret|password|token)' then raise exception 'الاتصال بوافق معطل؛ لا تحفظ مفاتيح هنا'; end if;
 end if;
 if tg_op='UPDATE' then new.updated_at=now(); end if;
 return new; end$function$;