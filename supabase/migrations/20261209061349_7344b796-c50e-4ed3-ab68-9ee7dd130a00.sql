-- Rikaz banking phase 04: private statement imports, school read models and logos. TEST ONLY; no payments/receipts/external calls.

create table public.bank_import_templates (
  id uuid primary key default gen_random_uuid(), org_id uuid references public.organizations(id), bank_id uuid not null references public.banks(id),
  name text not null check (length(trim(name)) between 2 and 120), version int not null check (version>0),
  file_kind text not null check (file_kind in ('csv','xlsx')), header_row int not null default 1 check (header_row>0), data_start_row int not null default 2 check (data_start_row>header_row),
  mapping jsonb not null default '{}', date_format text not null default 'YMD' check (date_format in ('YMD','DMY','MDY','ISO')),
  amount_format text not null default 'auto' check (amount_format in ('auto','plain','thousands')), direction_mode text not null default 'column' check (direction_mode in ('column','signed','credit_debit')),
  encoding text not null default 'utf-8' check (length(encoding)<=40), is_active boolean not null default true,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (org_id,bank_id,name,version)
);
revoke all on public.bank_import_templates from anon, authenticated;
grant all on public.bank_import_templates to service_role;
alter table public.bank_import_templates enable row level security;
create policy "rpc only" on public.bank_import_templates for all to authenticated using(false) with check(false);
create unique index bank_import_templates_global_uq on public.bank_import_templates (bank_id,name,version) where org_id is null;
create index bank_import_templates_org_idx on public.bank_import_templates(org_id,bank_id,is_active);

create table public.bank_simulator_runs (
  id uuid primary key default gen_random_uuid(), account_id uuid not null references public.bank_accounts(id), org_id uuid not null, school_id uuid not null,
  actor uuid, scenarios jsonb not null default '[]', result jsonb not null default '{}', created_at timestamptz not null default now()
);
revoke all on public.bank_simulator_runs from anon, authenticated;
grant all on public.bank_simulator_runs to service_role;
alter table public.bank_simulator_runs enable row level security;
create policy "rpc only" on public.bank_simulator_runs for all to authenticated using(false) with check(false);
create index bank_simulator_runs_org_idx on public.bank_simulator_runs(org_id,created_at desc);

create table public.bank_import_rows (
  id bigint generated always as identity primary key, import_id uuid not null references public.bank_import_batches(id), row_no int not null check (row_no>0),
  classification text not null check (classification in ('new','duplicate','possible','review','invalid')), reason_code text, reason text,
  bank_txn_id text, bank_ref text, direction text, amount numeric(18,2), transaction_id uuid references public.bank_transactions(id), created_at timestamptz not null default now(),
  unique(import_id,row_no)
);
revoke all on public.bank_import_rows from anon, authenticated;
grant all on public.bank_import_rows to service_role;
grant usage on sequence public.bank_import_rows_id_seq to service_role;
alter table public.bank_import_rows enable row level security;
create policy "rpc only" on public.bank_import_rows for all to authenticated using(false) with check(false);
create index bank_import_rows_txn_idx on public.bank_import_rows(transaction_id);

alter table public.bank_import_batches
  add column storage_path text, add column template_id uuid references public.bank_import_templates(id), add column sheet_name text,
  add column mapping jsonb not null default '{}', add column date_format text, add column encoding text,
  add column rows_review int not null default 0 check (rows_review>=0), add column sources_linked int not null default 0 check (sources_linked>=0),
  add column amount_in numeric(18,2) not null default 0, add column amount_out numeric(18,2) not null default 0, add column completed_at timestamptz;

alter table public.bank_transaction_sources drop constraint if exists bank_transaction_sources_source_check;
alter table public.bank_transaction_sources add constraint bank_transaction_sources_source_check check (source in ('api','statement','csv','xlsx','mock'));

create trigger bank_import_templates_audit after insert or update on public.bank_import_templates for each row execute function public._bank_audit_trg();
create trigger bank_import_batches_audit after insert or update on public.bank_import_batches for each row execute function public._bank_audit_trg();
create trigger bank_import_templates_nodel before delete on public.bank_import_templates for each row execute function public._bank_nodelete_trg();
create trigger bank_import_rows_ro before update or delete on public.bank_import_rows for each row execute function public._bank_events_ro_trg();

create or replace function public._bank_recon_ok(_school uuid,_action text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce(public.is_org_owner(public.school_org(_school)),false) or (_action in ('view','import') and public.perm_allows(_school,'bank_reconciliation',_action))
$$;
revoke all on function public._bank_recon_ok(uuid,text) from public,anon,authenticated; grant execute on function public._bank_recon_ok(uuid,text) to service_role;
create or replace function public._bank_recon_guard(_school uuid,_action text) returns void language plpgsql stable security definer set search_path=public as $$ begin
  if _school is null or not public._bank_recon_ok(_school,_action) then raise exception 'not allowed' using errcode='42501'; end if;
end $$;
revoke all on function public._bank_recon_guard(uuid,text) from public,anon,authenticated; grant execute on function public._bank_recon_guard(uuid,text) to service_role;

create or replace function public.bank_recon_caps(_school uuid) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('view',public._bank_recon_ok(_school,'view'),'import',public._bank_recon_ok(_school,'import'),'owner',coalesce(public.is_org_owner(public.school_org(_school)),false))
$$;
create or replace function public.bank_recon_accounts(_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_recon_guard(_school,'view');
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'bank_id',b.id,'bank',b.code,'bank_name',b.name_ar,'logo_path',b.logo_path,'beneficiary',a.beneficiary_name,
    'account_name',a.account_name,'iban',case when public.is_org_owner(a.org_id) then a.iban else public._bank_mask(a.iban) end,'currency',a.currency,'active',a.is_active) order by b.name_ar,a.created_at)
    from bank_accounts a join banks b on b.id=a.bank_id where a.school_id=_school),'[]');
end $$;

create or replace function public.bank_recon_overview(_school uuid,_f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$
declare a uuid[]; result jsonb; begin
  perform public._bank_recon_guard(_school,'view');
  select array_agg(id) into a from bank_accounts where school_id=_school and (_f->>'bank' is null or bank_id=(_f->>'bank')::uuid) and (_f->>'account' is null or id=(_f->>'account')::uuid);
  with t as (select * from bank_transactions where account_id=any(coalesce(a,'{}')) and (_f->>'from' is null or coalesce(value_date,booking_date,occurred_at::date)>=(_f->>'from')::date)
    and (_f->>'to' is null or coalesce(value_date,booking_date,occurred_at::date)<=(_f->>'to')::date)
    and (_f->>'direction' is null or direction=_f->>'direction') and (_f->>'source' is null or source=_f->>'source' or exists(select 1 from bank_transaction_sources s where s.transaction_id=bank_transactions.id and s.source=_f->>'source'))
    and (_f->>'status' is null or status=_f->>'status')),
    i as (select * from bank_import_batches where account_id=any(coalesce(a,'{}')) and (_f->>'from' is null or imported_at>=(_f->>'from')::date) and (_f->>'to' is null or imported_at<(_f->>'to')::date+1)
      and (_f->>'source' is null or source=_f->>'source'))
  select jsonb_build_object('incoming',coalesce((select sum(amount) from t where direction='in'),0),'outgoing',coalesce((select sum(amount) from t where direction='out'),0),
    'reversed_returned',coalesce((select sum(amount) from t where direction in ('reversal','return') or status in ('reversed','returned')),0),
    'transactions',(select count(*) from t),'unmatched',(select count(*) from t where match_status='unmatched'),'review',(select count(*) from t where needs_review or status='verifying'),
    'imports',(select count(*) from i),'last_import',(select max(imported_at) from i),'accounts',coalesce(array_length(a,1),0)) into result;
  return result;
end $$;

create or replace function public.bank_recon_transactions(_school uuid,_f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$
declare p int:=greatest(coalesce((_f->>'page')::int,1),1); ps int:=least(greatest(coalesce((_f->>'page_size')::int,25),1),100);
  sort text:=coalesce(_f->>'sort','received_at'); dir text:=case when _f->>'order'='asc' then 'asc' else 'desc' end; q text:=nullif(trim(coalesce(_f->>'q','')),''); result jsonb;
begin
  perform public._bank_recon_guard(_school,'view');
  if sort not in ('received_at','occurred_at','amount','bank','status','bank_ref') then raise exception 'bank: invalid sort' using errcode='22023'; end if;
  with t as (select x.*,b.name_ar bank_name,b.code bank_code,b.logo_path,a.iban from bank_transactions x join bank_accounts a on a.id=x.account_id join banks b on b.id=a.bank_id
    where x.school_id=_school and (_f->>'bank' is null or a.bank_id=(_f->>'bank')::uuid) and (_f->>'account' is null or x.account_id=(_f->>'account')::uuid)
    and (_f->>'from' is null or coalesce(x.value_date,x.booking_date,x.occurred_at::date)>=(_f->>'from')::date) and (_f->>'to' is null or coalesce(x.value_date,x.booking_date,x.occurred_at::date)<=(_f->>'to')::date)
    and (_f->>'direction' is null or x.direction=_f->>'direction') and (_f->>'source' is null or x.source=_f->>'source' or exists(select 1 from bank_transaction_sources s where s.transaction_id=x.id and s.source=_f->>'source'))
    and (_f->>'status' is null or x.status=_f->>'status') and (_f->>'match_status' is null or x.match_status=_f->>'match_status')
    and (q is null or coalesce(x.bank_ref,'') ilike '%'||q||'%' or coalesce(x.bank_txn_id,'') ilike '%'||q||'%' or coalesce(x.payer_name,'') ilike '%'||q||'%' or x.amount=case when q~'^[0-9]+([.][0-9]{1,2})?$' then q::numeric else null end)),
    n as (select count(*) total from t)
  select jsonb_build_object('total',(select total from n),'page',p,'page_size',ps,'rows',coalesce((select jsonb_agg(jsonb_build_object(
    'id',id,'account_id',account_id,'bank',bank_code,'bank_name',bank_name,'logo_path',logo_path,'account',public._bank_mask(iban),'bank_txn_id',bank_txn_id,'bank_ref',bank_ref,
    'direction',direction,'amount',amount,'currency',currency,'occurred_at',occurred_at,'booking_date',booking_date,'value_date',value_date,'payer_name',payer_name,
    'payer_account',payer_account_masked,'description',description,'source',source,'status',status,'match_status',match_status,'needs_review',needs_review,'received_at',received_at,'reversal_of',reversal_of)
    order by case when sort='received_at' and dir='desc' then received_at end desc,case when sort='received_at' and dir='asc' then received_at end asc,
      case when sort='occurred_at' and dir='desc' then occurred_at end desc nulls last,case when sort='occurred_at' and dir='asc' then occurred_at end asc nulls last,
      case when sort='amount' and dir='desc' then amount end desc,case when sort='amount' and dir='asc' then amount end asc,
      case when sort='bank' and dir='desc' then bank_name end desc,case when sort='bank' and dir='asc' then bank_name end asc,
      case when sort='status' and dir='desc' then status end desc,case when sort='status' and dir='asc' then status end asc,
      case when sort='bank_ref' and dir='desc' then bank_ref end desc nulls last,case when sort='bank_ref' and dir='asc' then bank_ref end asc nulls last,id)
    from (select * from t offset (p-1)*ps limit ps) z),'[]')) into result;
  return result;
end $$;

create or replace function public.bank_recon_transaction(_school uuid,_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare t record; begin
  perform public._bank_recon_guard(_school,'view'); select * into t from bank_transactions where id=_id and school_id=_school; if t.id is null then raise exception 'not found' using errcode='P0002'; end if;
  return jsonb_build_object('transaction',(select jsonb_build_object('id',x.id,'bank_txn_id',x.bank_txn_id,'bank_ref',x.bank_ref,'extra_refs',x.extra_refs,'direction',x.direction,'amount',x.amount,
    'currency',x.currency,'occurred_at',x.occurred_at,'booking_date',x.booking_date,'value_date',x.value_date,'payer_name',x.payer_name,'payer_account',x.payer_account_masked,
    'description',x.description,'source',x.source,'status',x.status,'match_status',x.match_status,'needs_review',x.needs_review,'received_at',x.received_at,'reversal_of',x.reversal_of,'raw',x.raw,
    'bank',b.name_ar,'logo_path',b.logo_path,'account',public._bank_mask(a.iban),'beneficiary',a.beneficiary_name,'school',s.name)
    from bank_transactions x join bank_accounts a on a.id=x.account_id join banks b on b.id=a.bank_id join schools s on s.id=x.school_id where x.id=t.id),
    'sources',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'source',s.source,'source_key',s.source_key,'import_id',s.import_id,'received_at',s.received_at,'file_name',i.file_name) order by s.received_at)
      from bank_transaction_sources s left join bank_import_batches i on i.id=s.import_id where s.transaction_id=t.id),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'action',e.action,'before',e.before_data,'after',e.after_data,'actor',p.full_name,'at',e.created_at) order by e.created_at)
      from bank_events e left join profiles p on p.id=e.actor where e.entity='bank_transactions' and e.entity_id=t.id),'[]'),
    'original',(select jsonb_build_object('id',o.id,'bank_txn_id',o.bank_txn_id,'bank_ref',o.bank_ref,'amount',o.amount,'direction',o.direction,'status',o.status) from bank_transactions o where o.id=t.reversal_of));
end $$;

create or replace function public.bank_recon_imports(_school uuid,_f jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_recon_guard(_school,'view');
  return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'bank_id',b.id,'bank',b.name_ar,'account_id',a.id,'account',public._bank_mask(a.iban),'file_name',i.file_name,'source',i.source,
    'user',p.full_name,'at',i.imported_at,'rows_total',i.rows_total,'rows_new',i.rows_new,'rows_duplicate',i.rows_duplicate,'rows_rejected',i.rows_rejected,'rows_review',i.rows_review,
    'sources_linked',i.sources_linked,'status',i.status,'error_summary',i.error_summary,'template',t.name,'template_version',t.version,'completed_at',i.completed_at) order by i.imported_at desc)
    from bank_import_batches i join bank_accounts a on a.id=i.account_id join banks b on b.id=a.bank_id left join profiles p on p.id=i.imported_by left join bank_import_templates t on t.id=i.template_id
    where i.school_id=_school and (_f->>'bank' is null or a.bank_id=(_f->>'bank')::uuid) and (_f->>'account' is null or i.account_id=(_f->>'account')::uuid)
      and (_f->>'source' is null or i.source=_f->>'source') and (_f->>'status' is null or i.status=_f->>'status')
      and (_f->>'from' is null or i.imported_at>=(_f->>'from')::date) and (_f->>'to' is null or i.imported_at<(_f->>'to')::date+1)),'[]');
end $$;
create or replace function public.bank_recon_import_detail(_school uuid,_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_recon_guard(_school,'view'); if not exists(select 1 from bank_import_batches where id=_id and school_id=_school) then raise exception 'not found' using errcode='P0002'; end if;
  return jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('row_no',r.row_no,'classification',r.classification,'reason_code',r.reason_code,'reason',r.reason,
    'bank_txn_id',r.bank_txn_id,'bank_ref',r.bank_ref,'direction',r.direction,'amount',r.amount,'transaction_id',r.transaction_id) order by r.row_no) from bank_import_rows r where r.import_id=_id),'[]'));
end $$;

create or replace function public._bank_import_validate(_account uuid,_p jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare a record; r jsonb; out jsonb:='[]'; one jsonb; cls text; reason text; code text; dir text; amt numeric; cur text; ref text; bid text; existing uuid; rev uuid;
  occ timestamptz; bd date; vd date;
  n int:=0; nn int:=0; nd int:=0; nr int:=0; ni int:=0; sumin numeric:=0; sumout numeric:=0; src text:=_p->>'source'; fhash text:=_p->>'file_sha256'; rowno int;
begin
  select * into a from bank_accounts where id=_account; if a.id is null or not a.is_active then raise exception 'bank: account is inactive or missing' using errcode='22023'; end if;
  if src not in ('csv','xlsx','mock') then raise exception 'bank: invalid import source' using errcode='22023'; end if;
  if fhash !~ '^[0-9a-f]{64}$' then raise exception 'bank: invalid file fingerprint' using errcode='22023'; end if;
  if jsonb_typeof(_p->'rows')<>'array' or jsonb_array_length(_p->'rows')=0 or jsonb_array_length(_p->'rows')>5000 then raise exception 'bank: invalid row count' using errcode='22023'; end if;
  for r in select value from jsonb_array_elements(_p->'rows') loop
    n:=n+1; rowno:=coalesce((r->>'row_no')::int,n); cls:='new'; reason:=null; code:=null; existing:=null; rev:=null;
    bid:=nullif(trim(coalesce(r->>'bank_txn_id','')),''); ref:=nullif(trim(coalesce(r->>'bank_ref','')),''); dir:=nullif(trim(coalesce(r->>'direction','')),''); cur:=upper(nullif(trim(coalesce(r->>'currency','')),''));
    if r->>'amount' !~ '^-?[0-9]+([.][0-9]{1,2})?$' then amt:=null; else amt:=(r->>'amount')::numeric; end if;
    occ:=null; bd:=null; vd:=null;
    begin occ:=nullif(r->>'occurred_at','')::timestamptz; bd:=nullif(r->>'booking_date','')::date; vd:=nullif(r->>'value_date','')::date;
    exception when others then cls:='invalid'; code:='date_invalid'; reason:='صيغة التاريخ غير صالحة أو ملتبسة'; end;
    if cls='invalid' then
    elsif coalesce(r->>'parser_error','')<>'' then cls:='invalid'; code:='parser_error'; reason:=left(r->>'parser_error',500);
    elsif coalesce(r->>'row_kind','transaction')<>'transaction' or coalesce(r->>'description','') ~* '(^|[^A-Za-z])(total|opening balance|closing balance)([^A-Za-z]|$)|رصيد افتتاحي|رصيد ختامي|إجمالي|اجمالي' then cls:='invalid'; code:='non_transaction_row'; reason:='صف عنوان أو إجمالي أو رصيد وليس حركة مالية';
    elsif dir not in ('in','out','reversal','return') then cls:='invalid'; code:='direction_required'; reason:='نوع الحركة غير محدد بصورة موثوقة';
    elsif amt is null or amt<=0 or amt>999999999999.99 or amt<>trunc(amt,2) then cls:='invalid'; code:='amount_invalid'; reason:='المبلغ يجب أن يكون موجبًا وبحد أقصى منزلتين عشريتين';
    elsif cur is null or cur !~ '^[A-Z]{3}$' then cls:='invalid'; code:='currency_invalid'; reason:='العملة مطلوبة بصيغة صحيحة';
    elsif occ is null and bd is null and vd is null then cls:='invalid'; code:='date_required'; reason:='تاريخ الحركة أو القيد أو القيمة مطلوب';
    elsif length(bid)>120 or length(ref)>120 or length(coalesce(r->>'payer_name',''))>200 or length(coalesce(r->>'description',''))>1000 then cls:='invalid'; code:='field_too_long'; reason:='أحد الحقول يتجاوز الطول المسموح';
    elsif nullif(coalesce(r->>'beneficiary_account',''),'') is not null and public._bank_norm(r->>'beneficiary_account') not in (public._bank_norm(a.iban),public._bank_norm(public._bank_dec(a.account_number_enc,a.key_version))) then cls:='invalid'; code:='beneficiary_mismatch'; reason:='الحساب المستفيد في الملف لا يطابق الحساب المختار';
    end if;
    if cls<>'invalid' and dir in ('reversal','return') then
      select id into rev from bank_transactions where account_id=_account and (bank_txn_id=nullif(r->>'reversal_ref','') or bank_ref=nullif(r->>'reversal_ref','')) limit 1;
      if rev is null then cls:='invalid'; code:='reversal_original_missing'; reason:='الحركة الأصلية للعكس أو الارتجاع غير موجودة'; end if;
    end if;
    if cls<>'invalid' then
      if bid is not null then select id into existing from bank_transactions where account_id=_account and bank_txn_id=bid; end if;
      if existing is null and ref is not null then select id into existing from bank_transactions where account_id=_account and direction=dir and bank_ref=ref; end if;
      if existing is not null then cls:='duplicate'; code:='confirmed_duplicate'; reason:='تطابق مؤكد بمعرف البنك أو المرجع؛ سيُربط المصدر دون إنشاء حركة جديدة';
      elsif bid is null and ref is null then
        cls:='review'; code:='identity_missing'; reason:='لا يوجد معرف بنكي أو مرجع؛ تُعزل للمراجعة ولا تُدمج تلقائيًا';
        if exists(select 1 from bank_transactions t where t.account_id=_account and t.direction=dir and t.amount=amt and coalesce(t.value_date,t.booking_date,t.occurred_at::date)=coalesce(vd,bd,occ::date)) then cls:='possible'; code:='possible_duplicate'; reason:='تشابه في المبلغ والتاريخ فقط؛ لا يثبت التكرار وتُعزل للمراجعة'; end if;
      end if;
    end if;
    if cls='invalid' then nr:=nr+1; else
      if cls='duplicate' then nd:=nd+1; else nn:=nn+1; if cls in ('review','possible') then ni:=ni+1; end if; end if;
      if dir='in' then sumin:=sumin+amt; elsif dir='out' then sumout:=sumout+amt; end if;
    end if;
    one:=jsonb_build_object('row_no',rowno,'classification',cls,'reason_code',code,'reason',reason,'bank_txn_id',bid,'bank_ref',ref,'direction',dir,'amount',to_char(amt,'FM999999999999.00'),
      'currency',cur,'occurred_at',occ,'booking_date',bd,'value_date',vd,
      'payer_name',nullif(r->>'payer_name',''),'payer_account',coalesce(nullif(r->>'payer_account',''),nullif(r->>'payer_iban','')),'description',nullif(r->>'description',''),
      'balance_after',nullif(r->>'balance_after',''),'extra_refs',coalesce(r->'extra_refs','[]'),'raw',coalesce(r->'raw','{}'),'reversal_of',rev,'existing_id',existing,
      'source',src,'source_key',fhash||':'||rowno,'needs_review',cls in ('review','possible'));
    out:=out||jsonb_build_array(one);
  end loop;
  return jsonb_build_object('rows',out,'summary',jsonb_build_object('total',n,'new',nn,'duplicate',nd,'review',ni,'invalid',nr,'amount_in',sumin,'amount_out',sumout),'file_sha256',fhash,'source',src);
end $$;
revoke all on function public._bank_import_validate(uuid,jsonb) from public,anon,authenticated; grant execute on function public._bank_import_validate(uuid,jsonb) to service_role;

create or replace function public._bank_import_token(_account uuid,_v jsonb,_expires timestamptz,_uid uuid) returns text language plpgsql stable security definer set search_path=public as $$
declare k text:=public._bank_secret('bank_hmac_key_v1'); begin if k is null then raise exception 'bank: signing key unavailable'; end if;
  return encode(extensions.hmac(_account::text||'|'||_expires::text||'|'||_uid::text||'|'||_v::text,k,'sha256'),'hex');
end $$;
revoke all on function public._bank_import_token(uuid,jsonb,timestamptz,uuid) from public,anon,authenticated; grant execute on function public._bank_import_token(uuid,jsonb,timestamptz,uuid) to service_role;

create or replace function public.bank_import_preview(_account uuid,_p jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare s uuid; v jsonb; ex timestamptz:=now()+interval '30 minutes'; begin
  select school_id into s from bank_accounts where id=_account; perform public._bank_recon_guard(s,'import'); v:=public._bank_import_validate(_account,_p);
  return v||jsonb_build_object('expires_at',ex,'token',public._bank_import_token(_account,v,ex,auth.uid()));
end $$;

create or replace function public._bank_import_check(_account uuid,_p jsonb,_token text) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v jsonb; ex timestamptz; begin
  v:=public._bank_import_validate(_account,_p); ex:=(_p->>'expires_at')::timestamptz;
  if ex is null or ex<now() or ex>now()+interval '31 minutes' or _token is distinct from public._bank_import_token(_account,v,ex,auth.uid()) then raise exception 'bank: preview expired or changed' using errcode='42501'; end if;
  return v;
end $$;
revoke all on function public._bank_import_check(uuid,jsonb,text) from public,anon,authenticated; grant execute on function public._bank_import_check(uuid,jsonb,text) to service_role;

create or replace function public.bank_import_begin(_account uuid,_p jsonb,_token text) returns jsonb language plpgsql security definer set search_path=public as $$
declare s uuid; o uuid; v jsonb; id uuid; begin
  select school_id,org_id into s,o from bank_accounts where id=_account; perform public._bank_recon_guard(s,'import'); v:=public._bank_import_check(_account,_p,_token);
  if _p->>'source'='mock' then raise exception 'bank: simulator is preview-only' using errcode='42501'; end if;
  if exists(select 1 from bank_import_batches where account_id=_account and file_sha256=_p->>'file_sha256') then raise exception 'bank: file already imported' using errcode='23505'; end if;
  perform set_config('rikaz.bank_action','import_begin',true);
  insert into bank_import_batches(account_id,source,file_name,file_sha256,imported_by,status,template_id,sheet_name,mapping,date_format,encoding)
  values(_account,_p->>'source',left(coalesce(_p->>'file_name','statement'),255),_p->>'file_sha256',auth.uid(),'processing',nullif(_p->>'template_id','')::uuid,nullif(_p->>'sheet_name',''),coalesce(_p->'mapping','{}'),nullif(_p->>'date_format',''),nullif(_p->>'encoding','')) returning id into id;
  return jsonb_build_object('id',id,'org_id',o,'school_id',s);
end $$;

create or replace function public.bank_import_fail(_id uuid,_errors jsonb) returns void language plpgsql security definer set search_path=public as $$
declare i record; begin select * into i from bank_import_batches where id=_id; if i.id is null then raise exception 'not found'; end if; perform public._bank_recon_guard(i.school_id,'import');
  if i.imported_by<>auth.uid() or i.status<>'processing' then raise exception 'bank: import cannot be changed' using errcode='42501'; end if;
  perform set_config('rikaz.bank_action','import_failed',true); update bank_import_batches set status='failed',error_summary=coalesce(_errors,'[]'),updated_at=now(),completed_at=now() where id=_id;
end $$;

create or replace function public.bank_import_finish(_id uuid,_account uuid,_p jsonb,_token text,_storage text) returns jsonb language plpgsql security definer set search_path=public as $$
declare i record; v jsonb; r jsonb; j jsonb; tid uuid; nn int:=0; nd int:=0; nr int:=0; nv int:=0; nl int:=0; errs jsonb:='[]'; expected text; begin
  select * into i from bank_import_batches where id=_id for update; if i.id is null or i.account_id<>_account or i.imported_by<>auth.uid() or i.status<>'processing' then raise exception 'bank: import cannot be changed' using errcode='42501'; end if;
  perform public._bank_recon_guard(i.school_id,'import'); v:=public._bank_import_check(_account,_p,_token);
  expected:=i.org_id||'/'||i.school_id||'/'||i.id||'/'||(_p->>'file_sha256');
  if _storage is null or not _storage like expected||'.%' or length(_storage)>500 then raise exception 'bank: invalid statement storage path' using errcode='42501'; end if;
  for r in select value from jsonb_array_elements(v->'rows') loop
    if r->>'classification'='invalid' then nr:=nr+1; errs:=errs||jsonb_build_array(jsonb_build_object('row_no',r->'row_no','reason_code',r->'reason_code','reason',r->'reason')); tid:=null;
    else j:=public._bank_txn_ingest(_account,(r-'classification'-'reason_code'-'reason'-'existing_id')||jsonb_build_object('import_id',_id)); tid:=(j->>'id')::uuid;
      if (j->>'duplicate')::boolean then nd:=nd+1; nl:=nl+1; else nn:=nn+1; if r->>'classification' in ('review','possible') then nv:=nv+1; end if; end if;
    end if;
    insert into bank_import_rows(import_id,row_no,classification,reason_code,reason,bank_txn_id,bank_ref,direction,amount,transaction_id)
    values(_id,(r->>'row_no')::int,r->>'classification',r->>'reason_code',r->>'reason',r->>'bank_txn_id',r->>'bank_ref',r->>'direction',nullif(r->>'amount','')::numeric,tid);
  end loop;
  perform set_config('rikaz.bank_action','import_complete',true);
  update bank_import_batches set storage_path=_storage,status='completed',rows_total=(v->'summary'->>'total')::int,rows_new=nn,rows_duplicate=nd,rows_rejected=nr,rows_review=nv,sources_linked=nl,
    amount_in=(v->'summary'->>'amount_in')::numeric,amount_out=(v->'summary'->>'amount_out')::numeric,error_summary=errs,completed_at=now(),updated_at=now() where id=_id;
  return jsonb_build_object('id',_id,'status','completed','saved',nn,'duplicate',nd,'rejected',nr,'review',nv,'sources_linked',nl,'amount_in',(v->'summary'->'amount_in'),'amount_out',(v->'summary'->'amount_out'),'errors',errs);
end $$;

create or replace function public.bank_import_templates(_account uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare s uuid; o uuid; b uuid; begin select school_id,org_id,bank_id into s,o,b from bank_accounts where id=_account; perform public._bank_recon_guard(s,'view');
  return coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'version',t.version,'file_kind',t.file_kind,'header_row',t.header_row,'data_start_row',t.data_start_row,
    'mapping',t.mapping,'date_format',t.date_format,'amount_format',t.amount_format,'direction_mode',t.direction_mode,'encoding',t.encoding,'active',t.is_active,'scope',case when t.org_id is null then 'global' else 'org' end) order by t.name,t.version desc)
    from bank_import_templates t where t.bank_id=b and (t.org_id is null or t.org_id=o) and t.is_active),'[]');
end $$;
create or replace function public.bank_import_template_save(_account uuid,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare s uuid; o uuid; b uuid; id uuid; ver int; scope text:=coalesce(_p->>'scope','org'); begin
  select school_id,org_id,bank_id into s,o,b from bank_accounts where id=_account; perform public._bank_recon_guard(s,'import');
  if length(trim(coalesce(_p->>'name','')))<2 or coalesce(_p->'mapping','{}')='{}' then raise exception 'bank: template name and mapping required' using errcode='22023'; end if;
  if scope='global' then if not public.is_platform_admin() then raise exception 'not allowed' using errcode='42501'; end if; o:=null; elsif scope<>'org' then raise exception 'bank: invalid template scope'; end if;
  select coalesce(max(version),0)+1 into ver from bank_import_templates where bank_id=b and org_id is not distinct from o and name=trim(_p->>'name');
  perform set_config('rikaz.bank_action','template_save',true);
  insert into bank_import_templates(org_id,bank_id,name,version,file_kind,header_row,data_start_row,mapping,date_format,amount_format,direction_mode,encoding,is_active,created_by)
  values(o,b,trim(_p->>'name'),ver,_p->>'file_kind',coalesce((_p->>'header_row')::int,1),coalesce((_p->>'data_start_row')::int,2),_p->'mapping',coalesce(_p->>'date_format','YMD'),
    coalesce(_p->>'amount_format','auto'),coalesce(_p->>'direction_mode','column'),coalesce(_p->>'encoding','utf-8'),coalesce((_p->>'active')::boolean,true),auth.uid()) returning id into id;
  return id;
end $$;

create or replace function public.bank_logo_commit(_org uuid,_bank uuid,_path text) returns void language plpgsql security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org); if not public._bank_can_edit_bank(_org,_bank) then raise exception 'not allowed' using errcode='42501'; end if;
  if _path is not null and not (_path ~ ('^'||_org||'/'||_bank||'/[0-9a-f-]{36}[.](png|jpg|webp)$')) then raise exception 'bank: invalid logo path' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','logo_update',true); update banks set logo_path=_path,updated_at=now() where id=_bank;
end $$;
create or replace function public.bank_logo_read(_org uuid,_bank uuid) returns text language plpgsql stable security definer set search_path=public as $$ begin
  if not public.is_org_owner(_org) and not exists(select 1 from bank_accounts a where a.org_id=_org and a.bank_id=_bank and public._bank_recon_ok(a.school_id,'view')) then raise exception 'not allowed' using errcode='42501'; end if;
  return (select logo_path from banks where id=_bank and (org_id is null or org_id=_org));
end $$;

create or replace function public._bank_txn_guard_trg() returns trigger language plpgsql set search_path=public as $$ begin
  if row(new.account_id,new.bank_txn_id,new.bank_ref,new.extra_refs,new.direction,new.amount,new.currency,new.occurred_at,new.booking_date,new.value_date,new.source,new.raw,new.reversal_of,
    new.payer_account_hash,new.payer_account_enc,new.payer_account_masked,new.payer_name,new.description,new.import_id)
     is distinct from row(old.account_id,old.bank_txn_id,old.bank_ref,old.extra_refs,old.direction,old.amount,old.currency,old.occurred_at,old.booking_date,old.value_date,old.source,old.raw,old.reversal_of,
    old.payer_account_hash,old.payer_account_enc,old.payer_account_masked,old.payer_name,old.description,old.import_id)
  then raise exception 'bank: original transaction data is immutable'; end if;
  if not public._bank_step_ok('txn',old.status,new.status) then raise exception 'bank: transaction status % -> % not allowed', old.status, new.status; end if;
  if not public._bank_step_ok('txn_match',old.match_status,new.match_status) then raise exception 'bank: match status % -> % not allowed', old.match_status, new.match_status; end if;
  if new.match_status='approved' and old.match_status<>'approved' and not exists (select 1 from bank_transaction_matches m where m.transaction_id=new.id and m.status='approved') then raise exception 'bank: approved match required'; end if;
  return new; end $$;

create or replace function public._bank_txn_ingest(_account uuid,_p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_src text:=_p->>'source'; v_tx_src text:=case when _p->>'source' in ('csv','xlsx') then 'statement' else _p->>'source' end;
  v_key text:=coalesce(_p->>'source_key',_p->>'bank_txn_id',_p->>'bank_ref'); v_dir text:=coalesce(_p->>'direction','in'); dup boolean:=false;
  v_pacc text:=coalesce(_p->>'payer_account',_p->>'payer_iban'); v_needs boolean:=coalesce((_p->>'needs_review')::boolean,_p->>'bank_txn_id' is null and _p->>'bank_ref' is null);
  v_raw jsonb:=coalesce(_p->'raw','{}')-array['payer_account','payer_iban','payer_account_number','account_number','iban','beneficiary_account','beneficiary_iban']; begin
  if v_key is not null then select transaction_id into v_id from bank_transaction_sources where account_id=_account and source=v_src and source_key=v_key; end if;
  if v_id is not null then return jsonb_build_object('id',v_id,'duplicate',true,'via','source'); end if;
  perform 1 from bank_accounts where id=_account for update;
  if _p->>'bank_txn_id' is not null then select id into v_id from bank_transactions where account_id=_account and bank_txn_id=_p->>'bank_txn_id'; end if;
  if v_id is null and _p->>'bank_ref' is not null then select id into v_id from bank_transactions where account_id=_account and direction=v_dir and bank_ref=_p->>'bank_ref'; end if;
  if v_id is not null then
    dup:=true;
    if (select amount from bank_transactions where id=v_id)<>(_p->>'amount')::numeric then
      insert into bank_events(entity,entity_id,action,after_data) values('bank_transactions',v_id,'conflict',jsonb_build_object('source',v_src,'amount',_p->'amount'));
      update bank_transactions set needs_review=true where id=v_id;
    end if;
  else
    insert into bank_transactions(account_id,bank_txn_id,bank_ref,extra_refs,direction,amount,currency,occurred_at,booking_date,value_date,payer_name,payer_account_masked,payer_account_hash,payer_account_enc,description,source,import_id,reversal_of,raw,needs_review,status)
    values(_account,_p->>'bank_txn_id',_p->>'bank_ref',coalesce(_p->'extra_refs','[]'),v_dir,(_p->>'amount')::numeric,coalesce(_p->>'currency','SAR'),(_p->>'occurred_at')::timestamptz,(_p->>'booking_date')::date,(_p->>'value_date')::date,
      _p->>'payer_name',public._bank_mask(public._bank_norm(v_pacc)),public._bank_hmac(v_pacc),public._bank_enc(v_pacc),_p->>'description',v_tx_src,(_p->>'import_id')::uuid,(_p->>'reversal_of')::uuid,v_raw,v_needs,
      case when v_needs then 'verifying' else 'received' end) returning id into v_id;
  end if;
  if v_key is not null then insert into bank_transaction_sources(transaction_id,account_id,source,source_key,import_id) values(v_id,_account,v_src,v_key,(_p->>'import_id')::uuid) on conflict do nothing; end if;
  return jsonb_build_object('id',v_id,'duplicate',dup);
end $$;
revoke all on function public._bank_txn_ingest(uuid,jsonb) from public,anon,authenticated; grant execute on function public._bank_txn_ingest(uuid,jsonb) to service_role;

create or replace function public._bank_simulator_run(_account uuid,_p jsonb,_actor uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare a record; v jsonb; id uuid; begin
  select * into a from bank_accounts where id=_account and is_active; if a.id is null or _actor is null then raise exception 'bank: simulator account unavailable' using errcode='42501'; end if;
  v:=public._bank_import_validate(_account,(_p||'{"source":"mock"}')); insert into bank_simulator_runs(account_id,actor,scenarios,result) values(_account,_actor,coalesce(_p->'scenarios','[]'),v) returning id into id;
  return v||jsonb_build_object('run_id',id,'dry_run',true,'source','mock');
end $$;
revoke all on function public._bank_simulator_run(uuid,jsonb,uuid) from public,anon,authenticated; grant execute on function public._bank_simulator_run(uuid,jsonb,uuid) to service_role;
create trigger bank_simulator_scope before insert or update on public.bank_simulator_runs for each row execute function public._bank_scope_trg();

create or replace function public.bank_sync_log(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ declare result jsonb; begin
  perform public._bank_owner_guard(_org);
  with x as (
    select i.id,i.org_id,i.imported_at at,b.name_ar bank,public._bank_mask(a.iban) account,'import' kind,i.source,i.rows_total received,i.rows_new new,i.rows_duplicate duplicate,i.rows_rejected errors,i.status,i.error_summary error,i.file_name,s.name school
    from bank_import_batches i join bank_accounts a on a.id=i.account_id join banks b on b.id=a.bank_id join schools s on s.id=i.school_id where i.org_id=_org
    union all
    select r.id,r.org_id,r.created_at,b.name_ar,public._bank_mask(a.iban),'simulator','mock',(r.result->'summary'->>'total')::int,(r.result->'summary'->>'new')::int,
      (r.result->'summary'->>'duplicate')::int,(r.result->'summary'->>'invalid')::int,'dry_run','[]', 'محاكاة اصطناعية — لا حركات محفوظة',s.name
    from bank_simulator_runs r join bank_accounts a on a.id=r.account_id join banks b on b.id=a.bank_id join schools s on s.id=r.school_id where r.org_id=_org)
  select coalesce((select jsonb_agg(jsonb_build_object('id',id,'bank',bank,'account',account,'kind',kind,'source',source,'at',at,'received',received,'new',new,'duplicate',duplicate,
    'errors',errors,'status',status,'error',error,'file_name',file_name,'school',school) order by at desc) from x),'[]') into result;
  return result;
end $$;
revoke all on function public.bank_sync_log(uuid) from public,anon; grant execute on function public.bank_sync_log(uuid) to authenticated,service_role;

alter function public.perm_catalog() rename to _perm_catalog_v_bank04;
revoke all on function public._perm_catalog_v_bank04() from public,anon,authenticated; grant execute on function public._perm_catalog_v_bank04() to service_role;
create function public.perm_catalog() returns jsonb language sql stable security definer set search_path=public as $$
  with b as (select _perm_catalog_v_bank04() c) select jsonb_set(b.c,'{sections}',coalesce(b.c->'sections','[]')||jsonb_build_array(jsonb_build_object(
    'key','bank_reconciliation','label','المطابقة البنكية','parent','finance','actions','["view","import"]'::jsonb,'scopes','["branch"]'::jsonb,
    'labels',jsonb_build_object('view','عرض الحركات والكشوف','import','استيراد وتأكيد كشوف الحسابات')))) from b
$$;
revoke all on function public.perm_catalog() from public,anon; grant execute on function public.perm_catalog() to authenticated,service_role;

do $$ declare f text; begin foreach f in array array['bank_recon_caps(uuid)','bank_recon_accounts(uuid)','bank_recon_overview(uuid,jsonb)','bank_recon_transactions(uuid,jsonb)',
  'bank_recon_transaction(uuid,uuid)','bank_recon_imports(uuid,jsonb)','bank_recon_import_detail(uuid,uuid)','bank_import_preview(uuid,jsonb)','bank_import_begin(uuid,jsonb,text)',
  'bank_import_fail(uuid,jsonb)','bank_import_finish(uuid,uuid,jsonb,text,text)','bank_import_templates(uuid)','bank_import_template_save(uuid,jsonb)','bank_logo_commit(uuid,uuid,text)','bank_logo_read(uuid,uuid)'] loop
  execute 'revoke all on function public.'||f||' from public,anon'; execute 'grant execute on function public.'||f||' to authenticated,service_role'; end loop; end $$;