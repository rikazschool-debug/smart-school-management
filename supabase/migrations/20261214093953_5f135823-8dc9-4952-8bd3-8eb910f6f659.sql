-- Wafeq setup catalogs and lifecycle. No provider writes or financial posting changes.
alter table public.wf_mappings
  add column if not exists source_label text,
  add column if not exists disabled_at timestamptz,
  add column if not exists disabled_by uuid,
  add column if not exists disable_reason text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid,
  add column if not exists cancel_reason text;
alter table public.wf_school_links
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid,
  add column if not exists cancel_reason text;

drop index if exists public.wf_mapping_unique;
create unique index wf_mapping_unique on public.wf_mappings(connection_id,coalesce(school_id,'00000000-0000-0000-0000-000000000000'::uuid),category,key,effective_from) where cancelled_at is null;
drop index if exists public.wf_school_link_unique;
create unique index wf_school_link_unique on public.wf_school_links(connection_id,school_id,effective_from) where cancelled_at is null;
create index if not exists wf_mappings_setup_active on public.wf_mappings(connection_id,school_id,category,key) where cancelled_at is null and disabled_at is null;
create index if not exists wf_school_links_setup_active on public.wf_school_links(connection_id,school_id) where cancelled_at is null;

create or replace function public.wf_setup_sources(_org uuid,_connection uuid,_kind text,_school uuid,_year uuid default null)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare
  items jsonb:='[]'::jsonb;
  years jsonb:='[]'::jsonb;
  reason text;
begin
  perform public._wf_connection_authorize(auth.uid(),_org,_connection,'view');
  if _school is null or not exists(select 1 from public.schools s where s.id=_school and s.org_id=_org) then
    raise exception 'اختر مدرسة داخل المجموعة';
  end if;
  if not public._wf_school_allowed(_org,auth.uid(),_school,'view') then raise exception 'المدرسة خارج الصلاحية' using errcode='42501'; end if;
  if _kind not in ('revenue','service','tax','discount','payment','expense','customer','credit','obligation') then raise exception 'نوع مصدر غير مدعوم'; end if;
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
    ) x;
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
    ) x;
  elsif _kind='customer' then
    select coalesce(jsonb_agg(x.item order by x.label),'[]') into items from (
      select * from (
        select jsonb_build_object('id',s.id,'key','customer.'||s.id,'label',coalesce(nullif(s.display_name,''),s.full_name),'secondary','طالب في المدرسة','source_type','students','school_id',_school) item,coalesce(nullif(s.display_name,''),s.full_name) label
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
    when _kind='customer' then 'لا يوجد طلاب أو أولياء أمور مرتبطون ومتحققون في هذه المدرسة.'
    else 'لا توجد مستحقات قائمة لهذه المدرسة والسنة. أنشئ المستحق في ركاز أولًا عند الحاجة.' end;
  return jsonb_build_object('items',items,'years',years,'empty_reason',reason,'school_id',_school,'year_id',_year);
end$$;

create or replace function public._wf_mapping_validate() returns trigger language plpgsql security definer set search_path=public as $$
begin
  perform 1 from public.wf_connections where id=new.connection_id for update;
  if new.cancelled_at is null and exists(
    select 1 from public.wf_mappings m where m.connection_id=new.connection_id and m.id<>new.id and m.cancelled_at is null
      and m.school_id is not distinct from new.school_id and m.category=new.category and m.key=new.key
      and daterange(m.effective_from,m.effective_to,'[]')&&daterange(new.effective_from,new.effective_to,'[]')
  ) then raise exception 'تعيينات محاسبية متداخلة'; end if;
  if new.category='payment' and not exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.external_id=new.value->>'account_id'
      and (r.resource='payment_accounts' or (r.resource='accounts' and r.payload->>'is_payment_enabled'='true'))
  ) then raise exception 'يلزم حساب محاسبي قابل للدفع'; end if;
  if nullif(new.value->>'account_id','') is not null and new.category in ('revenue','expense') and not exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='accounts' and r.external_id=new.value->>'account_id'
      and coalesce(r.payload->>'is_posting','true')='true'
      and r.payload->>'classification'=case when new.category='expense' then 'EXPENSE' else 'REVENUE' end
  ) then raise exception 'نوع الحساب لا يتوافق مع طبيعة العملية'; end if;
  if nullif(new.value->>'tax_rate_id','') is not null and not exists(
    select 1 from public.wf_reference r where r.connection_id=new.connection_id and r.resource='tax_rates' and r.external_id=new.value->>'tax_rate_id'
      and (new.category not in ('revenue','expense') or r.payload->>'tax_type'=case when new.category='expense' then 'PURCHASES' else 'SALES' end or (new.category='expense' and r.payload->>'tax_type'='REVERSE_CHARGE') or r.payload->>'tax_type'='OUT_OF_SCOPE')
  ) then raise exception 'الضريبة لا تتوافق مع نوع العملية'; end if;
  return new;
end$$;

create or replace function public.wf_mapping_save(_org uuid,_id uuid,_p jsonb) returns uuid language plpgsql volatile security definer set search_path=public as $$
declare
  c public.wf_connections; v uuid; old public.wf_mappings; cat text; k text; val jsonb;
  kind text; source text; setup jsonb; selected jsonb; source_name text; school uuid;
begin
  perform public._wf_guard(_org,auth.uid(),'manage');
  select * into c from public.wf_connections where id=(_p->>'connection_id')::uuid and org_id=_org for update;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  if c.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if;
  cat:=_p->>'category'; k:=_p->>'key'; val:=_p->'value'; school:=nullif(_p->>'school_id','')::uuid;
  if cat not in ('revenue','payment','expense','tax','policy') or k !~ '^[A-Za-z0-9_.-]{2,80}$' or val is null then raise exception 'تعيين غير صالح'; end if;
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
    if kind not in ('revenue','service','discount','customer','credit','obligation','payment','expense','tax') or source='' then raise exception 'مصدر التعيين غير معروف'; end if;
    if kind in ('revenue','service','discount','customer','credit','obligation','tax') and school is null then raise exception 'اختر المدرسة لهذا التعيين'; end if;
    if school is not null then
      setup:=public.wf_setup_sources(_org,c.id,kind,school,nullif(_p->>'year_id','')::uuid);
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
      values(c.id,school,cat,k,val,coalesce((_p->>'approved')::boolean,false),coalesce((_p->>'effective_from')::date,current_date),(_p->>'effective_to')::date,auth.uid(),source_name) returning id into v;
  else
    update public.wf_mappings set school_id=school,category=cat,key=k,value=val,approved=coalesce((_p->>'approved')::boolean,false),effective_from=coalesce((_p->>'effective_from')::date,current_date),effective_to=(_p->>'effective_to')::date,source_label=source_name,revision=revision+1,updated_at=now() where id=_id returning id into v;
  end if;
  perform public._wf_audit(_org,c.id,auth.uid(),'mapping.save',to_jsonb(old),jsonb_build_object('category',cat,'key',k,'value',val,'approved',_p->>'approved','source_label',source_name,'school_id',school),null);
  return v;
end$$;

create or replace function public.wf_mapping_state(_org uuid,_id uuid,_action text,_reason text default null) returns void language plpgsql volatile security definer set search_path=public as $$
declare m public.wf_mappings; c public.wf_connections; before jsonb;
begin
  perform public._wf_guard(_org,auth.uid(),'manage');
  select * into m from public.wf_mappings where id=_id for update;
  if m.id is null then raise exception 'التعيين غير موجود'; end if;
  select * into c from public.wf_connections where id=m.connection_id and org_id=_org;
  if c.id is null or c.status='archived' then raise exception 'الاتصال غير متاح للإدارة'; end if;
  if _action not in ('disable','enable','cancel') then raise exception 'إجراء غير مدعوم'; end if;
  if _action in ('disable','cancel') and length(trim(coalesce(_reason,'')))<3 then raise exception 'سبب الإجراء مطلوب'; end if;
  if m.cancelled_at is not null then raise exception 'التعيين ملغى ومحفوظ للتاريخ'; end if;
  before:=to_jsonb(m);
  if _action='disable' then
    if m.disabled_at is not null then raise exception 'التعيين معطل بالفعل'; end if;
    update public.wf_mappings set disabled_at=now(),disabled_by=auth.uid(),disable_reason=trim(_reason),updated_at=now() where id=m.id;
  elsif _action='enable' then
    if m.disabled_at is null then raise exception 'التعيين غير معطل'; end if;
    update public.wf_mappings set disabled_at=null,disabled_by=null,disable_reason=null,updated_at=now() where id=m.id;
  else
    update public.wf_mappings set cancelled_at=now(),cancelled_by=auth.uid(),cancel_reason=trim(_reason),updated_at=now() where id=m.id;
  end if;
  perform public._wf_audit(_org,c.id,auth.uid(),'mapping.'||_action,before,(select to_jsonb(x) from public.wf_mappings x where x.id=m.id),_reason);
end$$;

create or replace function public.wf_school_link_save(_org uuid,_id uuid,_p jsonb) returns uuid language plpgsql volatile security definer set search_path=public as $$
declare c public.wf_connections; s public.schools; v uuid; old public.wf_school_links;
begin
  perform public._wf_guard(_org,auth.uid(),'manage');
  select * into c from public.wf_connections where id=(_p->>'connection_id')::uuid and org_id=_org for update;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  if c.status='archived' then raise exception 'الاتصال مؤرشف ومتاح للقراءة فقط'; end if;
  select * into s from public.schools where id=(_p->>'school_id')::uuid and org_id=_org;
  if s.id is null then raise exception 'المدرسة خارج المجموعة'; end if;
  if nullif(_p->>'branch_id','') is null then raise exception 'اختر الفرع الرسمي'; end if;
  if not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='branches' and r.external_id=_p->>'branch_id') then raise exception 'فرع وافق غير مرتبط بهذه المنشأة'; end if;
  if nullif(_p->>'cost_center_id','') is not null and not exists(select 1 from public.wf_reference r where r.connection_id=c.id and r.resource='cost_centers' and r.external_id=_p->>'cost_center_id') then raise exception 'مركز التكلفة خارج المنشأة'; end if;
  if exists(select 1 from public.wf_school_links x join public.wf_connections xc on xc.id=x.connection_id where x.school_id=s.id and x.cancelled_at is null and x.id is distinct from _id and daterange(x.effective_from,x.effective_to,'[]')&&daterange(coalesce((_p->>'effective_from')::date,current_date),(_p->>'effective_to')::date,'[]')) then raise exception 'يوجد ربط فعال متعارض للمدرسة'; end if;
  if _id is not null then
    select x.* into old from public.wf_school_links x join public.wf_connections xc on xc.id=x.connection_id where x.id=_id and xc.org_id=_org for update of x;
    if old.id is null then raise exception 'الربط غير موجود'; end if;
    if old.cancelled_at is not null then raise exception 'الربط الملغى محفوظ للتاريخ؛ أنشئ ربطًا جديدًا'; end if;
  end if;
  if _id is null then
    insert into public.wf_school_links(connection_id,school_id,branch_id,cost_center_id,effective_from,effective_to,approved,created_by)
      values(c.id,s.id,_p->>'branch_id',nullif(_p->>'cost_center_id',''),coalesce((_p->>'effective_from')::date,current_date),(_p->>'effective_to')::date,coalesce((_p->>'approved')::boolean,false),auth.uid()) returning id into v;
  else
    update public.wf_school_links set branch_id=_p->>'branch_id',cost_center_id=nullif(_p->>'cost_center_id',''),effective_from=coalesce((_p->>'effective_from')::date,current_date),effective_to=(_p->>'effective_to')::date,approved=coalesce((_p->>'approved')::boolean,false),updated_at=now() where id=_id returning id into v;
  end if;
  perform public._wf_audit(_org,c.id,auth.uid(),'school_link.save',to_jsonb(old),jsonb_build_object('school_id',s.id,'school_name',s.name,'branch_id',_p->>'branch_id','cost_center_id',_p->>'cost_center_id','approved',_p->>'approved'),null);
  return v;
end$$;

create or replace function public.wf_school_link_cancel(_org uuid,_id uuid,_reason text) returns void language plpgsql volatile security definer set search_path=public as $$
declare l public.wf_school_links; c public.wf_connections; before jsonb;
begin
  perform public._wf_guard(_org,auth.uid(),'manage');
  select * into l from public.wf_school_links where id=_id for update;
  if l.id is null then raise exception 'الربط غير موجود'; end if;
  select * into c from public.wf_connections where id=l.connection_id and org_id=_org;
  if c.id is null or c.status='archived' then raise exception 'الاتصال غير متاح للإدارة'; end if;
  if l.cancelled_at is not null then raise exception 'الربط ملغى بالفعل'; end if;
  if length(trim(coalesce(_reason,'')))<3 then raise exception 'سبب إلغاء الربط مطلوب'; end if;
  before:=to_jsonb(l);
  update public.wf_school_links set cancelled_at=now(),cancelled_by=auth.uid(),cancel_reason=trim(_reason),updated_at=now() where id=l.id;
  perform public._wf_audit(_org,c.id,auth.uid(),'school_link.cancel',before,(select to_jsonb(x) from public.wf_school_links x where x.id=l.id),_reason);
end$$;

create or replace function public._wf_snapshot(_connection uuid,src jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare maps jsonb; link jsonb;
begin
  select to_jsonb(l) into link from public.wf_school_links l where l.connection_id=_connection and l.school_id=(src->>'school_id')::uuid and l.cancelled_at is null and l.effective_from<=coalesce((src->>'date')::date,current_date) and (l.effective_to is null or l.effective_to>=coalesce((src->>'date')::date,current_date));
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'school_id',m.school_id,'category',m.category,'key',m.key,'value',m.value,'approved',m.approved,'revision',m.revision) order by m.id),'[]') into maps
    from public.wf_mappings m where m.connection_id=_connection and m.cancelled_at is null and m.disabled_at is null and (m.school_id is null or m.school_id=(src->>'school_id')::uuid)
      and m.effective_from<=coalesce((src->>'date')::date,current_date) and (m.effective_to is null or m.effective_to>=coalesce((src->>'date')::date,current_date));
  return jsonb_build_object('mappings',maps,'school_link',link);
end$$;

create or replace function public.wf_readiness(_org uuid,_connection uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare
  c public.wf_connections; missing text[]; sch record; kind text; setup jsonb; item jsonb; category text;
  required integer:=0; done integer:=0; n integer; missing_setup jsonb:='[]'::jsonb; mapped boolean;
begin
  perform public._wf_guard(_org,auth.uid(),'view');
  select * into c from public.wf_connections where id=_connection and org_id=_org;
  if c.id is null then raise exception 'الاتصال غير موجود'; end if;
  select coalesce(array_agg(d.k order by d.k),'{}') into missing from (select 'D'||lpad(g::text,2,'0') k from generate_series(1,23) g) d
    where not exists(select 1 from public.wf_mappings m where m.connection_id=c.id and m.category='policy' and m.key=d.k and m.approved and m.cancelled_at is null and m.disabled_at is null and m.effective_to is null and m.value<>'null');
  required:=required+1; if c.status='connected' then done:=done+1; else missing_setup:=missing_setup||jsonb_build_array(jsonb_build_object('code','connection','label','التحقق من الاتصال والمنشأة')); end if;
  for sch in select s.id,s.name from public.schools s where s.org_id=_org and s.is_active order by s.name loop
    required:=required+1;
    if exists(select 1 from public.wf_school_links l where l.connection_id=c.id and l.school_id=sch.id and l.approved and l.cancelled_at is null and l.effective_from<=current_date and (l.effective_to is null or l.effective_to>=current_date)) then done:=done+1;
    else missing_setup:=missing_setup||jsonb_build_array(jsonb_build_object('code','school_link','school_id',sch.id,'label','اعتماد ربط المدرسة: '||sch.name)); end if;
    for kind in select unnest(array['revenue','payment','expense','discount']) loop
      setup:=public.wf_setup_sources(_org,c.id,kind,sch.id,null);
      category:=case when kind='discount' then 'revenue' else kind end;
      for item in select x.value from jsonb_array_elements(coalesce(setup->'items','[]'::jsonb)) x loop
        required:=required+1;
        select exists(select 1 from public.wf_mappings m where m.connection_id=c.id and m.category=category and m.key=item->>'key' and m.approved and m.cancelled_at is null and m.disabled_at is null and (m.school_id=sch.id or m.school_id is null) and m.effective_from<=current_date and (m.effective_to is null or m.effective_to>=current_date)) into mapped;
        if mapped then done:=done+1; else missing_setup:=missing_setup||jsonb_build_array(jsonb_build_object('code','mapping','school_id',sch.id,'key',item->>'key','label',(item->>'label')||' — '||sch.name)); end if;
      end loop;
    end loop;
    select count(*) into n from (
      select st.id from public.students st where st.school_id=sch.id and st.status<>'withdrawn'
      union select g.id from public.guardians g where g.school_id=sch.id and exists(select 1 from public.student_guardians sg where sg.guardian_id=g.id and sg.school_id=sch.id and sg.verified)
    ) people where not exists(select 1 from public.wf_mappings m where m.connection_id=c.id and m.category='revenue' and m.key='customer.'||people.id and m.approved and m.cancelled_at is null and m.disabled_at is null and (m.school_id=sch.id or m.school_id is null));
    if n>0 then required:=required+1; missing_setup:=missing_setup||jsonb_build_array(jsonb_build_object('code','customers','school_id',sch.id,'count',n,'label','تعيين عملاء وافق — '||n||' سجلًا في '||sch.name)); end if;
  end loop;
  required:=required+23; done:=done+23-coalesce(array_length(missing,1),0);
  return jsonb_build_object(
    'complete',false,'setup_complete',required=done,'setup_percent',case when required=0 then 0 else round(done*100.0/required) end,
    'setup_done',done,'setup_required',required,'missing_setup',missing_setup,'missing_policies',missing,
    'financial_posting_enabled',false,'worker_enabled',false,'connection_status',c.status,'phase_03_allowed',false,
    'reason','اكتمال الإعداد لا يفعّل الترحيل؛ يلزم اعتماد واختبار قبول منفصلان'
  );
end$$;

revoke all on function public.wf_setup_sources(uuid,uuid,text,uuid,uuid),public.wf_mapping_state(uuid,uuid,text,text),public.wf_school_link_cancel(uuid,uuid,text) from public,anon;
grant execute on function public.wf_setup_sources(uuid,uuid,text,uuid,uuid),public.wf_mapping_state(uuid,uuid,text,text),public.wf_school_link_cancel(uuid,uuid,text) to authenticated,service_role;
revoke all on function public._wf_mapping_validate() from public,anon,authenticated;
grant execute on function public._wf_mapping_validate() to service_role;
