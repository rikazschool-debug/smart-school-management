create or replace function public.bank_claim_caps(_school uuid) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('view',public._bank_claim_ok(_school,'claim_view'),'review',public._bank_claim_ok(_school,'claim_review'),'request_info',public._bank_claim_ok(_school,'claim_info'),'reject',public._bank_claim_ok(_school,'claim_reject'),'files',public._bank_claim_ok(_school,'claim_files'))
$$;

create or replace function public.bank_claim_overview(_school uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ declare r jsonb; begin
  perform public._bank_claim_guard(_school,'claim_view');
  select jsonb_build_object(
    'submitted',count(*) filter(where status='submitted'),'under_review',count(*) filter(where status='under_review'),'awaiting_txn',count(*) filter(where status='awaiting_txn'),
    'needs_info',count(*) filter(where status='needs_info'),'rejected',count(*) filter(where status='rejected'),'total_amount',coalesce(sum(amount) filter(where status not in ('cancelled','rejected')),0)
  ) into r from bank_transfer_claims where school_id=_school;
  return r;
end $$;

create or replace function public.bank_claim_list(_school uuid,_f jsonb default '{}') returns table(
  id uuid,claim_no text,guardian_name text,children text,bank_name text,amount numeric,claimed_ref text,transfer_date date,created_at timestamptz,
  status text,waiting text,reviewer text,duplicate_suspected boolean,revision int
) language plpgsql stable security definer set search_path=public as $$ declare q text:=nullif(_f->>'q',''); lim int:=least(200,greatest(1,coalesce(nullif(_f->>'limit','')::int,100))); off int:=greatest(0,coalesce(nullif(_f->>'offset','')::int,0)); begin
  perform public._bank_claim_guard(_school,'claim_view');
  return query select c.id,c.claim_no,g.full_name,coalesce((select string_agg(distinct st.full_name,'، ') from bank_transfer_claim_allocations a join students st on st.id=a.student_id where a.claim_id=c.id),''),b.name_ar,c.amount,c.claimed_ref,c.transfer_date,c.created_at,c.status,
    case c.status when 'submitted' then 'بانتظار بدء المراجعة' when 'under_review' then 'قيد المراجعة' when 'awaiting_txn' then 'بانتظار وصول الحوالة' when 'needs_info' then 'بانتظار استكمال ولي الأمر' when 'rejected' then 'مغلق بالرفض' when 'cancelled' then 'ملغى' else c.status end,
    nullif(public._adm_name(c.reviewed_by),''),c.duplicate_suspected,c.revision
    from bank_transfer_claims c join guardians g on g.id=c.guardian_id join bank_accounts ba on ba.id=c.account_id join banks b on b.id=ba.bank_id
    where c.school_id=_school and (nullif(_f->>'status','') is null or c.status=_f->>'status') and (nullif(_f->>'from','') is null or c.created_at>=(_f->>'from')::date) and (nullif(_f->>'to','') is null or c.created_at<((_f->>'to')::date+1))
      and (q is null or c.claim_no ilike '%'||q||'%' or g.full_name ilike '%'||q||'%' or coalesce(c.claimed_ref,'') ilike '%'||q||'%' or exists(select 1 from bank_transfer_claim_allocations a join students st on st.id=a.student_id where a.claim_id=c.id and st.full_name ilike '%'||q||'%'))
    order by case when coalesce(_f->>'sort','created_at')='amount' and _f->>'order'='asc' then c.amount end asc nulls last,
      case when coalesce(_f->>'sort','created_at')='amount' and _f->>'order'<>'asc' then c.amount end desc nulls last,
      case when _f->>'sort'='transfer_date' and _f->>'order'='asc' then c.transfer_date end asc nulls last,
      case when _f->>'sort'='transfer_date' and _f->>'order'<>'asc' then c.transfer_date end desc nulls last,
      case when _f->>'sort'='status' and _f->>'order'='asc' then c.status end asc nulls last,
      case when _f->>'sort'='status' and _f->>'order'<>'asc' then c.status end desc nulls last,
      case when coalesce(_f->>'sort','created_at')='created_at' and _f->>'order'='asc' then c.created_at end asc nulls last,
      c.created_at desc,c.id desc limit lim offset off;
end $$;

create or replace function public.bank_claim_detail(_school uuid,_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ declare c record; current_year uuid; current_key text; begin
  perform public._bank_claim_guard(_school,'claim_view');
  select x.*,g.full_name guardian_name,s.name school_name,b.name_ar bank_name,ba.beneficiary_name,ba.iban into c from bank_transfer_claims x join guardians g on g.id=x.guardian_id join schools s on s.id=x.school_id join bank_accounts ba on ba.id=x.account_id join banks b on b.id=ba.bank_id where x.id=_id and x.school_id=_school;
  if c.id is null then raise exception 'bank: claim not found' using errcode='22023'; end if;
  select id,name into current_year,current_key from academic_years where school_id=_school and is_current order by start_date desc limit 1;
  return jsonb_build_object('claim',jsonb_build_object('id',c.id,'claim_no',c.claim_no,'school_id',c.school_id,'school_name',c.school_name,'guardian_name',c.guardian_name,'bank_name',c.bank_name,'beneficiary',c.beneficiary_name,'iban',c.iban,'status',c.status,'amount',c.amount,'transfer_date',c.transfer_date,'transfer_time',c.transfer_time,'sender_bank',c.sender_bank,'payer_name',c.payer_name,'payer_account_masked',c.payer_account_masked,'claimed_ref',c.claimed_ref,'guardian_note',c.guardian_note,'created_at',c.created_at,'updated_at',c.updated_at,'revision',c.revision,'duplicate_suspected',c.duplicate_suspected,'waiting',case c.status when 'submitted' then 'بانتظار بدء المراجعة' when 'under_review' then 'قيد المراجعة' when 'awaiting_txn' then 'بانتظار وصول الحوالة' when 'needs_info' then 'بانتظار استكمال ولي الأمر' else 'مغلق' end),
    'allocations',coalesce((select jsonb_agg(jsonb_build_object('student_id',a.student_id,'student_name',st.full_name,'kind',a.kind,'year',y.name,'year_id',a.year_id,'obligation_id',a.obligation_id,'amount',a.amount,'current_remaining',coalesce(public._sf_summary(a.student_id,current_year)->'annual'->>'remaining','0'),'previous_remaining',coalesce((select sum((public._sf_balance(b.id)->>'remaining')::numeric) from sf_obligations b where b.student_id=a.student_id and b.status<>'void' and (current_year is null or b.year_id<>current_year)),0)) order by a.created_at) from bank_transfer_claim_allocations a join students st on st.id=a.student_id left join academic_years y on y.id=a.year_id where a.claim_id=c.id),'[]'),
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'file_name',a.file_name,'size',a.size,'mime',a.mime,'version',a.version) order by a.created_at) from bank_transfer_claim_attachments a where a.claim_id=c.id),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'action',e.action,'note',e.note,'visibility',e.visibility,'actor',nullif(public._adm_name(e.actor),''),'at',e.created_at,'status',e.to_status) order by e.created_at) from bank_transfer_claim_events e where e.claim_id=c.id),'[]'),
    'related',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'claim_no',r.claim_no,'status',r.status,'amount',r.amount)) from bank_transfer_claims r where r.school_id=_school and r.id<>c.id and (r.id=c.related_claim_id or c.related_claim_id=r.related_claim_id or (c.claimed_ref is not null and r.claimed_ref=c.claimed_ref))),'[]'));
end $$;

create or replace function public.bank_claim_action(_school uuid,_id uuid,_action text,_note text default null,_revision int default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare c record; new_status text; visibility text:='guardian'; required_perm text; guardian_user uuid; begin
  if _action not in ('start_review','internal_note','guardian_note','needs_info','awaiting_txn','reject') then raise exception 'bank: action is not enabled in phase 05' using errcode='22023'; end if;
  required_perm:=case when _action in ('needs_info','guardian_note') then 'claim_info' when _action='reject' then 'claim_reject' else 'claim_review' end;
  perform public._bank_claim_guard(_school,required_perm);
  select * into c from bank_transfer_claims where id=_id and school_id=_school for update;
  if c.id is null then raise exception 'bank: claim not found' using errcode='22023'; end if;
  if _revision is not null and c.revision<>_revision then raise exception 'bank: claim changed; reload before action' using errcode='23505'; end if;
  if _action in ('needs_info','reject','internal_note','guardian_note') and length(trim(coalesce(_note,'')))=0 then raise exception 'bank: note or reason required' using errcode='22023'; end if;
  if length(coalesce(_note,''))>2000 then raise exception 'bank: note too long' using errcode='22023'; end if;
  new_status:=case _action when 'start_review' then 'under_review' when 'needs_info' then 'needs_info' when 'awaiting_txn' then 'awaiting_txn' when 'reject' then 'rejected' else c.status end;
  if not public._bank_step_ok('claim',c.status,new_status) then raise exception 'bank: invalid claim transition' using errcode='22023'; end if;
  if _action='internal_note' then visibility:='internal'; end if;
  perform set_config('rikaz.bank_claim_rpc','on',true);
  update bank_transfer_claims set status=new_status,reviewed_by=case when _action in ('start_review','awaiting_txn','needs_info','reject') then auth.uid() else reviewed_by end,reviewed_at=case when _action in ('start_review','awaiting_txn','needs_info','reject') then now() else reviewed_at end,accountant_note=case when _action='internal_note' then _note else accountant_note end,revision=revision+1,updated_at=now() where id=c.id;
  insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,note,visibility,actor,revision) values(c.id,_action,c.status,new_status,nullif(_note,''),visibility,auth.uid(),c.revision+1);
  select user_id into guardian_user from guardians where id=c.guardian_id;
  if visibility='guardian' and guardian_user is not null then perform public._notify(guardian_user,c.school_id,'bank_claim','تحديث طلب إثبات الحوالة',c.claim_no||' — '||coalesce(_note,new_status),'/app/family-finance','bank-claim-guardian-'||c.id||'-'||c.revision+1); end if;
  return public.bank_claim_detail(_school,c.id);
end $$;

alter function public.perm_catalog() rename to _perm_catalog_v_bank05;
create function public.perm_catalog() returns jsonb language sql stable security definer set search_path=public as $$
  with b as(select public._perm_catalog_v_bank05() c), s as(select jsonb_agg(case when x.value->>'key'='bank_reconciliation' then jsonb_set(jsonb_set(x.value,'{actions}',coalesce(x.value->'actions','[]')||'["claim_view","claim_review","claim_info","claim_reject","claim_files"]'::jsonb),'{labels}',coalesce(x.value->'labels','{}')||jsonb_build_object('claim_view','عرض طلبات إثبات الحوالات','claim_review','مراجعة طلبات إثبات الحوالات','claim_info','طلب استكمال ومراسلة ولي الأمر','claim_reject','رفض طلب إثبات الحوالة','claim_files','عرض مرفقات إثبات الحوالة')) else x.value end) sections from b,jsonb_array_elements(b.c->'sections') x)
  select jsonb_set(b.c,'{sections}',s.sections) from b,s
$$;
revoke all on function public.perm_catalog() from public,anon; grant execute on function public.perm_catalog() to authenticated,service_role;
alter function public._perm_valid(text,text,text) rename to _perm_valid_pre_bank05;
create function public._perm_valid(_section text,_action text,_scope text) returns boolean language sql stable set search_path=public as $$
  select case when _section='bank_reconciliation' then _action in ('view','import','claim_view','claim_review','claim_info','claim_reject','claim_files') and (_scope is null or _scope in ('branch','org')) else public._perm_valid_pre_bank05(_section,_action,_scope) end
$$;
revoke all on function public._perm_valid(text,text,text) from public,anon; grant execute on function public._perm_valid(text,text,text) to authenticated,service_role;

revoke all on function public.bank_claim_caps(uuid),public.bank_claim_overview(uuid),public.bank_claim_list(uuid,jsonb),public.bank_claim_detail(uuid,uuid),public.bank_claim_action(uuid,uuid,text,text,int) from public,anon;
grant execute on function public.bank_claim_caps(uuid),public.bank_claim_overview(uuid),public.bank_claim_list(uuid,jsonb),public.bank_claim_detail(uuid,uuid),public.bank_claim_action(uuid,uuid,text,text,int) to authenticated,service_role;
