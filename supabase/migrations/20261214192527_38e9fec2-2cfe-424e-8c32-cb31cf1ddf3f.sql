-- Wafeq phase 2: general extra-fee and opening-receivable mappings; POS input-VAT evidence gate.

CREATE OR REPLACE FUNCTION public._wf_setup_sources(_actor uuid, _org uuid, _connection uuid, _kind text, _school uuid, _year uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  items jsonb:='[]'::jsonb;
  years jsonb:='[]'::jsonb;
  reason text;
begin
  perform public._wf_connection_authorize(_actor,_org,_connection,'view');
  if _school is null or not exists(select 1 from public.schools s where s.id=_school and s.org_id=_org) then
    raise exception 'اختر مدرسة داخل المجموعة';
  end if;
  if not public._wf_school_allowed(_org,_actor,_school,'view') then raise exception 'المدرسة خارج الصلاحية' using errcode='42501'; end if;
  if _kind not in ('revenue','service','tax','discount','payment','expense','customer','credit','obligation','receivable') then raise exception 'نوع مصدر غير مدعوم'; end if;
  if _year is not null and not exists(select 1 from public.academic_years y where y.id=_year and y.school_id=_school) then raise exception 'السنة خارج المدرسة'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',y.id,'name',y.name,'status',y.status) order by y.start_date desc,y.name),'[]') into years from public.academic_years y where y.school_id=_school;

  if _kind in ('revenue','service','tax') then
    select coalesce(jsonb_agg(x.item order by x.label),'[]') into items from (
      select distinct jsonb_build_object(
        'id',p.kind,'key',_kind||'.'||p.kind,
        'label',case p.kind when 'tuition' then 'الرسوم الدراسية' when 'transport' then 'رسوم النقل' when 'previous' then 'الرصيد السابق' when 'credit' then 'الرصيد الدائن' else p.kind end,
        'secondary',case p.kind when 'tuition' then 'Tuition fees' when 'transport' then 'Transport fees' else '' end,
        'source_type','fee','school_id',_school
      ) item,
      case p.kind when 'tuition' then 'الرسوم الدراسية' when 'transport' then 'رسوم النقل' else p.kind end label
      from public.sf_prices p
      where p.school_id=_school and p.status='approved' and (_year is null or p.year_id=_year) and p.kind in ('tuition','transport')
      union all
      select jsonb_build_object('id','extra.'||t.id,'key',_kind||'.extra.'||t.id,'label',t.name,'secondary','رسوم إضافية','source_type','extra_fee','school_id',_school), t.name
      from public.sf_extra_types t
      where t.org_id=_org and t.active and exists(select 1 from public.sf_extra_fees f where f.type_id=t.id and f.school_id=_school and (_year is null or f.year_id=_year))
      union all
      select jsonb_build_object('id','extra','key','revenue.extra','label','الرسوم الإضافية — التعيين العام','secondary','يُستخدم عندما لا يوجد تعيين خاص بنوع الرسم','source_type','extra_fee_default','school_id',_school),'الرسوم الإضافية — التعيين العام'
      where _kind='revenue'
    ) x;
  elsif _kind='receivable' then
    select jsonb_build_array(jsonb_build_object('id','opening','key','receivable.opening','label','ذمم الأرصدة الافتتاحية','secondary','تسوية دين قائم دون إيراد أو ضريبة جديدة','source_type','opening_receivable','school_id',_school)) into items;
  elsif _kind='discount' then
    select coalesce(jsonb_agg(x.item order by x.label),'[]') into items from (
      select jsonb_build_object('id',d.id,'key','discount.'||d.id,'label',d.name,'secondary','خصم معتمد في ركاز','source_type','discount','school_id',_school) item,d.name label
      from public.sf_discounts d
      where d.org_id=_org and d.active and (d.school_ids is null or _school=any(d.school_ids))
        and (_year is null or d.year_key is null or exists(select 1 from public.academic_years y where y.id=_year and y.name=d.year_key))
    ) x;
  elsif _kind='payment' then
    select coalesce(jsonb_agg(x.item order by x.label),'[]') into items from (
      select jsonb_build_object('id',z.id,'key','payment.'||z.id,'label',z.label,'secondary',z.secondary,'source_type','payment_method','school_id',_school) item,z.label from (
        select distinct c.method id,
          case c.method when 'cash' then 'نقدي' when 'mada' then 'شبكة مدى' when 'bank' then 'حوالة بنكية' when 'bank_transfer' then 'حوالة بنكية' when 'transfer' then 'حوالة' when 'credit_card' then 'بطاقة ائتمان' when 'electronic' then 'دفع إلكتروني' else c.method end label,
          'طريقة مستخدمة في تحصيلات ركاز' secondary from public.sf_collections c where c.school_id=_school and nullif(c.method,'') is not null
        union all
        select 'expense','سداد المصروفات','مستخدم في مصروفات العهد والمشتريات' from public.pc_expenses e where e.org_id=_org and (e.school_id=_school or e.benefit_school_id=_school) limit 1
      ) z
    ) x;
  elsif _kind='expense' then
    select coalesce(jsonb_agg(x.item order by x.label),'[]') into items from (
      select jsonb_build_object('id',c.id,'key','expense.'||c.id,'label',c.name,'secondary','تصنيف مصروفات في ركاز','source_type','expense_category','school_id',_school) item,c.name label
      from public.pc_categories c where c.org_id=_org and c.archived_at is null
      union all
      select jsonb_build_object('id','default','key','expense.default','label','المصروفات العامة','secondary','التعيين المستخدم للمصروفات المعتمدة','source_type','expense','school_id',_school),'المصروفات العامة'
      where exists(select 1 from public.pc_expenses e where e.org_id=_org and (e.school_id=_school or e.benefit_school_id=_school))
      union all
      select jsonb_build_object('id','pos_commission','key','expense.pos_commission','label','عمولة نقاط البيع وضريبة مشترياتها','secondary','يلزم لخصم ضريبة المدخلات مع مستند العمولة المؤيد','source_type','pos_commission','school_id',_school),'عمولة نقاط البيع وضريبة مشترياتها'
      where exists(select 1 from public.sf_outlets o where o.school_id=_school and o.kind='pos')
    ) x;
  elsif _kind='customer' then
    select coalesce(jsonb_agg(x.item order by x.label),'[]') into items from (
      select * from (
        select jsonb_build_object('id',s.id,'key','customer.'||s.id,'label',coalesce(nullif(s.display_name,''),s.full_name),'secondary','طالب في المدرسة','source_type','students','school_id',_school,'tax_citizenship',s.education_tax_citizenship,'tax_identity_verified',s.education_tax_verified_at is not null and s.education_tax_verified_by is not null) item,coalesce(nullif(s.display_name,''),s.full_name) label
        from public.students s where s.school_id=_school and s.status<>'withdrawn'
        union all
        select jsonb_build_object('id',g.id,'key','customer.'||g.id,'label',coalesce(nullif(g.display_name,''),g.full_name),'secondary','ولي أمر مرتبط بطالب في المدرسة','source_type','guardians','school_id',_school),coalesce(nullif(g.display_name,''),g.full_name)
        from public.guardians g where g.school_id=_school and exists(select 1 from public.student_guardians sg where sg.guardian_id=g.id and sg.school_id=_school and sg.verified)
      ) z limit 500
    ) x;
  else
    select coalesce(jsonb_agg(x.item order by x.label,x.item->>'id'),'[]') into items from (
      select jsonb_build_object(
        'id',o.id,'key',_kind||'.'||o.id,
        'label',coalesce(nullif(st.display_name,''),st.full_name,'سجل طالب'),
        'secondary',(case o.kind when 'tuition' then 'رسوم دراسية' when 'transport' then 'رسوم نقل' when 'previous' then 'رصيد سابق' when 'credit' then 'رصيد دائن' else o.kind end)||' · الفصل '||o.term||' · '||y.name,
        'source_type','sf_obligations','school_id',_school,'year_id',o.year_id
      ) item,coalesce(nullif(st.display_name,''),st.full_name,'سجل طالب') label
      from public.sf_obligations o join public.students st on st.id=o.student_id join public.academic_years y on y.id=o.year_id
      where o.school_id=_school and (_year is null or o.year_id=_year) and o.status<>'void'
      order by label,o.id limit 300
    ) x;
  end if;

  reason:=case when coalesce(jsonb_array_length(items),0)>0 then null
    when _kind in ('revenue','service','tax') then 'لا توجد رسوم دراسية أو نقل معتمدة لهذه المدرسة والسنة. أكمل تهيئة الرسوم في ركاز ثم أعد تحميل القائمة.'
    when _kind='discount' then 'لا توجد خصومات فعالة تخص هذه المدرسة والسنة. أضفها من تهيئة الرسوم والخصومات عند الحاجة.'
    when _kind='payment' then 'لا توجد طرق سداد مستخدمة في تحصيلات أو مصروفات هذه المدرسة بعد.'
    when _kind='expense' then 'لا توجد تصنيفات مصروفات فعالة. راجع تصنيفات العهد والمشتريات في ركاز.'
    when _kind='receivable' then 'تعيين ذمم الأرصدة الافتتاحية غير متاح.'
    when _kind='customer' then 'لا يوجد طلاب أو أولياء أمور مرتبطون ومتحققون في هذه المدرسة.'
    else 'لا توجد مستحقات قائمة لهذه المدرسة والسنة. أنشئ المستحق في ركاز أولًا عند الحاجة.' end;
  return jsonb_build_object('items',items,'years',years,'empty_reason',reason,'school_id',_school,'year_id',_year);
end$function$;

CREATE OR REPLACE FUNCTION public._wf_mapping_save(_actor uuid, _org uuid, _id uuid, _p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.wf_connections; v uuid; old public.wf_mappings; cat text; k text; val jsonb;
  kind text; source text; setup jsonb; selected jsonb; source_name text; school uuid;
begin
  perform public._wf_guard(_org,_actor,'manage');
  select * into c from public.wf_connections where id=(_p->>'connection_id')::uuid and org_id=_org for update;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  if c.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if;
  cat:=_p->>'category'; k:=_p->>'key'; val:=_p->'value'; school:=nullif(_p->>'school_id','')::uuid;
  if cat not in ('revenue','payment','expense','tax','policy','receivable') or k !~ '^[A-Za-z0-9_.-]{2,80}$' or val is null then raise exception 'تعيين غير صالح'; end if;
  if val::text ~* '"(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|authorization|webhook[_-]?secret)"\s*:' then raise exception 'لا تحفظ أسرارًا في التعيينات'; end if;
  if school is not null and not exists(select 1 from public.schools where id=school and org_id=_org) then raise exception 'المدرسة خارج المجموعة'; end if;
  if nullif(val->>'account_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource in ('accounts','bank_accounts','payment_accounts') and r.external_id=val->>'account_id') then raise exception 'الحساب المختار خارج منشأة وافق'; end if;
  if nullif(val->>'tax_rate_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='tax_rates' and r.external_id=val->>'tax_rate_id') then raise exception 'الضريبة المختارة خارج منشأة وافق'; end if;
  if nullif(val->>'item_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='items' and r.external_id=val->>'item_id') then raise exception 'الخدمة المختارة خارج منشأة وافق'; end if;
  if nullif(val->>'contact_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource in ('customers','suppliers') and r.external_id=val->>'contact_id') then raise exception 'جهة الاتصال خارج منشأة وافق'; end if;
  if nullif(val->>'invoice_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='invoices' and r.external_id=val->>'invoice_id') then raise exception 'original_invoice_outside_connection'; end if;
  if nullif(val->>'credit_note_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='credit_notes' and r.external_id=val->>'credit_note_id') then raise exception 'original_credit_outside_connection'; end if;
  if nullif(val->>'bill_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='bills' and r.external_id=val->>'bill_id') then raise exception 'original_bill_outside_connection'; end if;
  if nullif(val->>'debit_note_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='debit_notes' and r.external_id=val->>'debit_note_id') then raise exception 'original_debit_outside_connection'; end if;
  if cat='policy' and k in('D09','D12','D22') and exists(select 1 from jsonb_each_text(val) x where x.key in('debit_account','credit_account','settlement_debit_account','settlement_credit_account','fees_account') and x.value<>'' and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='accounts' and r.external_id=x.value)) then raise exception 'journal_account_outside_connection'; end if;

  if cat<>'policy' then
    kind:=case when cat in ('payment','expense','tax') then cat else split_part(k,'.',1) end;
    source:=case when cat in ('payment','expense','tax') and position('.' in k)=0 then k else substr(k,length(kind)+2) end;
    if kind not in ('revenue','service','discount','customer','credit','obligation','payment','expense','tax','receivable') or source='' then raise exception 'مصدر التعيين غير معروف'; end if;
    if kind in ('revenue','service','discount','customer','credit','obligation','tax','receivable') and school is null then raise exception 'اختر المدرسة لهذا التعيين'; end if;
    if school is not null then
      setup:=public._wf_setup_sources(_actor,_org,c.id,kind,school,nullif(_p->>'year_id','')::uuid);
      select x.value into selected from jsonb_array_elements(setup->'items') x where x.value->>'key'=k;
    end if;
    if selected is not null then source_name:=selected->>'label';
    elsif kind='payment' and source in ('cash','mada','bank','bank_transfer','transfer','credit_card','electronic','other','expense') then
      source_name:=case source when 'cash' then 'نقدي' when 'mada' then 'شبكة مدى' when 'bank' then 'حوالة بنكية' when 'bank_transfer' then 'حوالة بنكية' when 'transfer' then 'حوالة' when 'credit_card' then 'بطاقة ائتمان' when 'electronic' then 'دفع إلكتروني' when 'expense' then 'سداد المصروفات' else 'طريقة أخرى' end;
    elsif kind='expense' and source='default' then source_name:='المصروفات العامة';
    else raise exception 'مصدر ركاز المختار غير موجود أو غير متاح لهذه المدرسة والسنة'; end if;
  end if;

  if _id is not null then
    select m.* into old from public.wf_mappings m where m.id=_id and m.connection_id=c.id for update;
    if old.id is null then raise exception 'التعيين غير موجود'; end if;
    if old.cancelled_at is not null or old.disabled_at is not null then raise exception 'أعد تفعيل التعيين قبل تعديله؛ الملغى محفوظ للتاريخ فقط'; end if;
  end if;
  if _id is null then
    insert into public.wf_mappings(connection_id,school_id,category,key,value,approved,effective_from,effective_to,created_by,source_label)
      values(c.id,school,cat,k,val,coalesce((_p->>'approved')::boolean,false),coalesce((_p->>'effective_from')::date,current_date),(_p->>'effective_to')::date,_actor,source_name) returning id into v;
  else
    update public.wf_mappings set school_id=school,category=cat,key=k,value=val,approved=coalesce((_p->>'approved')::boolean,false),effective_from=coalesce((_p->>'effective_from')::date,current_date),effective_to=(_p->>'effective_to')::date,source_label=source_name,revision=revision+1,updated_at=now() where id=_id returning id into v;
  end if;
  perform public._wf_audit(_org,c.id,_actor,'mapping.save',to_jsonb(old),jsonb_build_object('category',cat,'key',k,'value',val,'approved',_p->>'approved','source_label',source_name,'school_id',school),null);
  return v;
end$function$;

CREATE OR REPLACE FUNCTION public._wf_mapping_validate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform 1 from public.wf_connections where id=new.connection_id for update;
  if new.cancelled_at is null and exists(
    select 1 from public.wf_mappings m where m.connection_id=new.connection_id and m.id<>new.id and m.cancelled_at is null
      and m.school_id is not distinct from new.school_id and m.category=new.category and m.key=new.key
      and daterange(m.effective_from,m.effective_to,'[]')&&daterange(new.effective_from,new.effective_to,'[]')
  ) then raise exception 'تعيينات محاسبية متداخلة'; end if;
  if new.category='payment' and not exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.removed_at is null and r.external_id=new.value->>'account_id'
      and (r.resource='payment_accounts' or (r.resource='accounts' and r.payload->>'is_payment_enabled'='true'))
  ) then raise exception 'يلزم حساب محاسبي قابل للدفع'; end if;
  if nullif(new.value->>'account_id','') is not null and new.category in ('revenue','expense') and not exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='accounts' and r.removed_at is null and r.external_id=new.value->>'account_id'
      and coalesce(r.payload->>'is_posting','true')='true'
      and r.payload->>'classification'=case when new.category='expense' then 'EXPENSE' else 'REVENUE' end
  ) then raise exception 'نوع الحساب لا يتوافق مع طبيعة العملية'; end if;
  if new.category='receivable' and (new.key<>'receivable.opening' or not exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='accounts' and r.removed_at is null
      and r.external_id=new.value->>'account_id' and coalesce(r.payload->>'is_posting','true')='true'
      and r.payload->>'classification'='ASSET' and r.payload->>'account_type'='ACCOUNTS_RECEIVABLE'
  )) then raise exception 'يلزم حساب ذمم مدينة فعال للأرصدة الافتتاحية'; end if;
  if nullif(new.value->>'tax_rate_id','') is not null and not exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.removed_at is null and r.external_id=new.value->>'tax_rate_id'
      and (new.category not in ('revenue','expense') or r.payload->>'tax_type'=case when new.category='expense' then 'PURCHASES' else 'SALES' end or (new.category='expense' and r.payload->>'tax_type'='REVERSE_CHARGE') or r.payload->>'tax_type'='OUT_OF_SCOPE')
  ) then raise exception 'الضريبة لا تتوافق مع نوع العملية'; end if;

  if new.category='revenue' and new.key like 'revenue.%' and new.value->>'tax_schema_version'='2' then
    if new.approved and (nullif(new.value->>'account_id','') is null or nullif(new.value->>'tax_rate_id','') is null) then
      raise exception 'general_tax_mapping_required';
    end if;
    if new.key='revenue.tuition' and new.approved and (nullif(new.value->>'citizen_tax_rate_id','') is null or new.value->>'citizen_exemption_reason' is distinct from 'VATEX-SA-EDU') then
      raise exception 'citizen_education_tax_mapping_required';
    end if;
    if new.key<>'revenue.tuition' and (new.value ? 'citizen_tax_rate_id' or new.value ? 'citizen_exemption_reason') then
      raise exception 'citizen_education_only_for_tuition';
    end if;
    if nullif(new.value->>'citizen_tax_rate_id','') is not null and not exists(
      select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.removed_at is null
        and r.external_id=new.value->>'citizen_tax_rate_id' and r.payload->>'name'='Zero-Rated Domestic Sales'
        and r.payload->>'tax_type'='SALES' and coalesce((r.payload->>'rate')::numeric,-1)=0
    ) then raise exception 'citizen_education_tax_mapping_required'; end if;
    if new.approved and exists(select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and coalesce((r.payload->>'rate')::numeric,0)=0) and length(trim(coalesce(new.value->>'general_exemption_reason','')))<3 then
      raise exception 'general_tax_exemption_reason_required';
    end if;
    if new.approved and exists(select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and r.payload->>'name'='VAT on Sales') and nullif(new.value->>'general_exemption_reason','') is not null then
      raise exception 'standard_tax_takes_no_exemption_reason';
    end if;
    if new.approved and exists(select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and r.payload->>'name'='Exempt') and new.value->>'general_exemption_reason' not in ('VATEX-SA-29','VATEX-SA-29-7','VATEX-SA-30') then
      raise exception 'invalid_exemption_reason_for_rate';
    end if;
    if new.approved and exists(select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id' and r.payload->>'name'='Zero-Rated Exports') and new.value->>'general_exemption_reason' not in ('VATEX-SA-32','VATEX-SA-33') then
      raise exception 'invalid_exemption_reason_for_rate';
    end if;
  end if;
    return new;
end$function$;

alter table public.wf_mappings drop constraint wf_mappings_category_check;
alter table public.wf_mappings add constraint wf_mappings_category_check check (category in ('revenue','payment','expense','tax','policy','receivable'));

CREATE OR REPLACE FUNCTION public._sf_post_payload(_collection uuid, _connection uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record; st record; gd record; o record; t record; v_contact text; lines jsonb:='[]'; issues jsonb:='[]'; a record; m jsonb; k text; fee numeric:=0; fee_vat numeric:=0; disc numeric; is_open boolean; cat text;
BEGIN
 SELECT * INTO c FROM sf_collections WHERE id=_collection; IF c.id IS NULL THEN RETURN jsonb_build_object('ok',false,'issues','["collection_missing"]'); END IF;
 SELECT * INTO st FROM students WHERE id=c.student_id;
 SELECT g.full_name, g.national_id INTO gd FROM student_guardians sg JOIN guardians g ON g.id=sg.guardian_id WHERE sg.student_id=c.student_id ORDER BY sg.created_at LIMIT 1;
 SELECT wafeq_contact_id INTO v_contact FROM wf_customer_links WHERE connection_id=_connection AND party_kind='student' AND party_id=c.student_id AND status='linked' LIMIT 1;
 IF v_contact IS NULL THEN issues:=issues||'["student_customer_unlinked"]'; END IF;
 IF gd.full_name IS NULL THEN issues:=issues||'["guardian_missing"]'; ELSIF gd.national_id IS NULL THEN issues:=issues||'["guardian_id_missing"]'; END IF;
 FOR a IN SELECT al.amount, b.kind, b.term, b.original, b.amount ob_amount, b.id ob_id FROM sf_allocations al JOIN sf_obligations b ON b.id=al.obligation_id WHERE al.collection_id=c.id LOOP
  is_open := a.kind='credit' OR EXISTS(SELECT 1 FROM sf_carries x WHERE x.obligation_id=a.ob_id);
  IF is_open THEN cat:='receivable'; k:='receivable.opening';
  ELSE cat:='revenue'; k := CASE WHEN a.kind IN ('tuition','transport') THEN 'revenue.'||a.kind
     ELSE 'revenue.extra.'||coalesce((SELECT f.type_id::text FROM sf_extra_fees f WHERE f.id::text=split_part(a.kind,':',2)),'unknown') END; END IF;
  m:=NULL;
  SELECT value INTO m FROM wf_mappings WHERE connection_id=_connection AND category=cat AND key=k AND approved AND disabled_at IS NULL AND cancelled_at IS NULL AND (school_id IS NULL OR school_id=c.school_id) ORDER BY school_id NULLS LAST LIMIT 1;
  IF m IS NULL AND a.kind LIKE 'extra:%' THEN
   SELECT value INTO m FROM wf_mappings WHERE connection_id=_connection AND category='revenue' AND key='revenue.extra' AND approved AND disabled_at IS NULL AND cancelled_at IS NULL AND (school_id IS NULL OR school_id=c.school_id) ORDER BY school_id NULLS LAST LIMIT 1;
  END IF;
  IF m IS NULL THEN issues:=issues||jsonb_build_array('mapping_missing:'||k); END IF;
  disc := CASE WHEN NOT is_open AND coalesce(a.original,a.ob_amount)>a.ob_amount AND a.ob_amount>0 THEN round((a.original-a.ob_amount)*a.amount/a.ob_amount,2) ELSE 0 END;
  lines := lines||jsonb_build_object('kind',a.kind,'term',a.term,'amount',a.amount,'gross',a.amount+disc,'discount',disc,'opening_balance',is_open,
    'account',m->>'account_id','item',m->>'item_id',
    'tax_rate', CASE WHEN is_open THEN NULL WHEN a.kind='tuition' AND st.education_tax_citizenship='citizen' AND st.education_tax_verified_at IS NOT NULL THEN m->>'citizen_tax_rate_id' ELSE m->>'tax_rate_id' END,
    'exemption_reason', CASE WHEN NOT is_open AND a.kind='tuition' AND st.education_tax_citizenship='citizen' AND st.education_tax_verified_at IS NOT NULL THEN m->>'citizen_exemption_reason' END);
 END LOOP;
 IF jsonb_array_length(lines)=0 THEN issues:=issues||'["no_allocations"]'; END IF;
 SELECT * INTO o FROM sf_outlets WHERE id=c.outlet_id;
 IF o.id IS NULL THEN issues:=issues||'["outlet_missing"]'; ELSIF o.wafeq_account_id IS NULL THEN issues:=issues||'["payment_account_missing"]'; END IF;
 IF o.kind='pos' THEN
  SELECT * INTO t FROM sf_pos_tariffs WHERE outlet_id=o.id AND (method_id IS NULL OR method_id=c.method_id) AND starts<=c.paid_at::date AND (ends IS NULL OR ends>=c.paid_at::date) ORDER BY starts DESC LIMIT 1;
  IF t.id IS NULL THEN issues:=issues||'["pos_tariff_missing"]'; ELSE
   fee := round(greatest(coalesce(t.min_fee,0), least(coalesce(t.max_fee,1e12), c.amount*t.fee_pct/100 + t.fee_fixed)),2);
   fee_vat := round(fee*t.vat_pct/100,2); END IF;
  IF o.fee_wafeq_account IS NULL OR o.fee_vat_wafeq_account IS NULL THEN issues:=issues||'["commission_accounts_missing"]'; END IF;
 END IF;
 RETURN jsonb_build_object('ok',jsonb_array_length(issues)=0,'issues',issues,
  'invoice',jsonb_build_object('contact',v_contact,'customer_kind','student','student',st.full_name,'student_national_id',st.national_id,
     'notes','ولي الأمر: '||coalesce(gd.full_name,'—')||' — هوية: '||coalesce(gd.national_id,'—'),'date',c.paid_at::date,'reference',c.id,
     'lines',(SELECT coalesce(jsonb_agg(x),'[]') FROM jsonb_array_elements(lines) x WHERE NOT (x->>'opening_balance')::boolean)),
  'opening_settlement',(SELECT coalesce(jsonb_agg(x),'[]') FROM jsonb_array_elements(lines) x WHERE (x->>'opening_balance')::boolean),
  'payment',jsonb_build_object('contact',v_contact,'amount',c.amount,'account',o.wafeq_account_id,'date',c.paid_at::date,'reference',c.id),
  'commission',CASE WHEN o.kind='pos' THEN jsonb_build_object(
    'fee',fee,'fee_vat',fee_vat,'net',c.amount-fee-fee_vat,
    'debit_fee',o.fee_wafeq_account,'debit_fee_amount',fee+fee_vat,
    'debit_vat',null,'input_vat',0,'credit',o.wafeq_account_id,
    'configured_vat_account',o.fee_vat_wafeq_account,
    'fee_vat_recoverable',false,'tax_return_included',false,
    'tax_treatment','nonrecoverable_expense_until_settlement_evidence',
    'posting_grain','daily_settlement_required') END);
END $function$;

create or replace function public._sf_mapping_needs(_connection uuid,_school uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('key',n.k,'category',n.cat,'label',n.lbl) order by n.k),'[]'::jsonb)
  from (
    select distinct 'revenue.extra.'||t.id::text k,'revenue' cat,t.name||' (أو التعيين العام للرسوم الإضافية)' lbl
    from sf_extra_types t join sf_extra_fees f on f.type_id=t.id
    where f.school_id=_school
      and not exists(select 1 from wf_mappings w where w.connection_id=_connection and w.school_id=_school and w.category='revenue' and w.key='revenue.extra.'||t.id::text and w.approved and w.disabled_at is null and w.cancelled_at is null)
      and not exists(select 1 from wf_mappings w where w.connection_id=_connection and w.school_id=_school and w.category='revenue' and w.key='revenue.extra' and w.approved and w.disabled_at is null and w.cancelled_at is null)
    union all
    select 'receivable.opening','receivable','ذمم الأرصدة الافتتاحية'
    where not exists(select 1 from wf_mappings w where w.connection_id=_connection and w.school_id=_school and w.category='receivable' and w.key='receivable.opening' and w.approved and w.disabled_at is null and w.cancelled_at is null)
  ) n;
$$;
create or replace function public._sf_pos_settlement_payload(_settlement uuid,_connection uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare
  s public.sf_pos_settlements; o public.sf_outlets; m jsonb;
  fee numeric; vat numeric; total numeric; recoverable boolean; purchase_tax text;
  fee_amount text; vat_amount text; total_amount text; issues text[]:='{}'; lines jsonb;
begin
  select * into s from public.sf_pos_settlements where id=_settlement;
  if s.id is null then raise exception 'تسوية نقاط البيع غير موجودة'; end if;
  select * into o from public.sf_outlets where id=s.outlet_id;
  if not exists(select 1 from public.wf_connections c where c.id=_connection and c.org_id=s.org_id) then
    raise exception 'الاتصال خارج المجموعة' using errcode='42501';
  end if;
  if o.id is null or o.kind<>'pos' then raise exception 'المنفذ ليس جهاز نقاط بيع'; end if;
  fee:=round(coalesce(s.actual_fee,s.fee),2); vat:=round(coalesce(s.actual_fee_vat,s.fee_vat),2); total:=fee+vat;
  recoverable:=s.fee_vat_recoverable and vat>0;
  if s.diff_status not in ('none','approved') then issues:=array_append(issues,'pos_difference_unapproved'); end if;
  if s.fee_vat_recoverable and nullif(btrim(s.fee_doc_ref),'') is null then issues:=array_append(issues,'pos_tax_document_missing'); end if;
  if not exists(select 1 from public.wf_reference r where r.connection_id=_connection and r.resource='accounts' and r.external_id=o.fee_wafeq_account and r.removed_at is null and r.payload->>'classification'='EXPENSE' and coalesce(r.payload->>'is_posting','true')='true') then issues:=array_append(issues,'commission_account_invalid'); end if;
  if not exists(select 1 from public.wf_reference r where r.connection_id=_connection and r.resource='accounts' and r.external_id=o.fee_vat_wafeq_account and r.removed_at is null and r.payload->>'classification'='LIABILITY' and r.payload->>'account_type'='VAT' and coalesce(r.payload->>'is_posting','true')='true') then issues:=array_append(issues,'commission_vat_account_invalid'); end if;
  if not exists(select 1 from public.wf_reference r where r.connection_id=_connection and r.resource='accounts' and r.external_id=o.wafeq_account_id and r.removed_at is null and coalesce(r.payload->>'is_posting','true')='true') then issues:=array_append(issues,'payment_account_invalid'); end if;
  if recoverable then
    select w.value into m from public.wf_mappings w where w.connection_id=_connection and w.school_id=s.school_id and w.category='expense' and w.key='expense.pos_commission' and w.approved and w.disabled_at is null and w.cancelled_at is null and w.effective_from<=s.day and (w.effective_to is null or w.effective_to>=s.day) limit 1;
    if m is null then issues:=array_append(issues,'mapping_missing:expense.pos_commission');
    else
      purchase_tax:=m->>'tax_rate_id';
      if m->>'account_id' is distinct from o.fee_wafeq_account then issues:=array_append(issues,'pos_commission_expense_mismatch'); end if;
      if purchase_tax is null or not exists(select 1 from public.wf_reference r where r.connection_id=_connection and r.resource='tax_rates' and r.external_id=purchase_tax and r.removed_at is null and r.payload->>'tax_type'='PURCHASES' and coalesce((r.payload->>'rate')::numeric,-1)=coalesce(o.fee_vat_pct,0)/100) then issues:=array_append(issues,'pos_purchase_tax_invalid'); end if;
    end if;
  end if;
  fee_amount:=trim(to_char(fee,'FM999999999990.00')); vat_amount:=trim(to_char(vat,'FM999999999990.00')); total_amount:=trim(to_char(total,'FM999999999990.00'));
  if recoverable then
    lines:=jsonb_build_array(
      jsonb_build_object('account',o.fee_wafeq_account,'amount',fee_amount,'amount_to_bcy',fee_amount,'currency','SAR','tax_rate',purchase_tax,'description','عمولة نقاط البيع — مستند '||s.fee_doc_ref),
      jsonb_build_object('account',o.fee_vat_wafeq_account,'amount',vat_amount,'amount_to_bcy',vat_amount,'currency','SAR','description','ضريبة مدخلات عمولة نقاط البيع القابلة للخصم'),
      jsonb_build_object('account',o.wafeq_account_id,'amount','-'||total_amount,'amount_to_bcy','-'||total_amount,'currency','SAR','description','تسوية عمولة وضريبة نقاط البيع'));
  else
    purchase_tax:=null;
    lines:=jsonb_build_array(
      jsonb_build_object('account',o.fee_wafeq_account,'amount',total_amount,'amount_to_bcy',total_amount,'currency','SAR','description','عمولة نقاط البيع وضريبتها غير القابلة للخصم'),
      jsonb_build_object('account',o.wafeq_account_id,'amount','-'||total_amount,'amount_to_bcy','-'||total_amount,'currency','SAR','description','تسوية عمولة وضريبة نقاط البيع'));
  end if;
  return jsonb_build_object('ok',cardinality(issues)=0,'issues',to_jsonb(issues),'operation','journal.create',
    'tax_return',jsonb_build_object('included',recoverable,'input_vat',case when recoverable then vat else 0 end,'purchase_tax_rate',purchase_tax,'vat_account',case when recoverable then o.fee_vat_wafeq_account end,'document_ref',case when recoverable then s.fee_doc_ref end,'treatment',case when recoverable then 'recoverable_input_vat' else 'nonrecoverable_expense' end),
    'payload',jsonb_build_object('date',s.day,'external_id','rikaz:sf_pos_settlements:'||s.id,'_document_kind','journal','_simulation_blockers',jsonb_build_array('isolated_test_mode'),'line_items',lines,'_pos_settlement',jsonb_build_object('settlement_id',s.id,'gross',s.gross,'net',s.net,'fee',fee,'fee_vat',vat)));
end $$;
revoke all on function public._sf_pos_settlement_payload(uuid,uuid) from public,anon,authenticated;
grant execute on function public._sf_pos_settlement_payload(uuid,uuid) to service_role;