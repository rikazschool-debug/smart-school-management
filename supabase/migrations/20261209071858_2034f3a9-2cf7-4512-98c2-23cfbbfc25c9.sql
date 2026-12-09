create or replace function public._bank_claim_validate(_p jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare a record; r jsonb; total numeric:=0; v numeric; sid uuid; oid uuid; yid uuid; kind text; raw text; result jsonb; begin
  select * into a from bank_accounts where id=(_p->>'account_id')::uuid;
  if a.id is null or not public._bank_family_account_ok(a.id) then raise exception 'bank: account is not available to this guardian' using errcode='42501'; end if;
  if coalesce(_p->>'amount','')!~'^[0-9]+([.][0-9]{1,2})?$' or (_p->>'amount')::numeric<=0 then raise exception 'bank: invalid claim amount' using errcode='22023'; end if;
  if coalesce(_p->>'transfer_date','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (_p->>'transfer_date')::date>public.school_today() then raise exception 'bank: invalid or future transfer date' using errcode='22023'; end if;
  if coalesce(_p->>'transfer_time','')<>'' and _p->>'transfer_time'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bank: invalid transfer time' using errcode='22023'; end if;
  if length(coalesce(_p->>'claimed_ref',''))>120 or length(coalesce(_p->>'sender_bank',''))>120 or length(coalesce(_p->>'payer_name',''))>200 or length(coalesce(_p->>'guardian_note',''))>1000 then raise exception 'bank: claim field too long' using errcode='22023'; end if;
  if coalesce(_p->>'remainder_kind','unassigned') not in ('unassigned','credit_proposed') then raise exception 'bank: invalid remainder choice' using errcode='22023'; end if;
  if jsonb_typeof(_p->'allocations')<>'array' or jsonb_array_length(_p->'allocations')<1 or jsonb_array_length(_p->'allocations')>100 then raise exception 'bank: at least one allocation is required' using errcode='22023'; end if;
  for r in select value from jsonb_array_elements(_p->'allocations') loop
    sid:=(r->>'student_id')::uuid; oid:=nullif(r->>'obligation_id','')::uuid; yid:=nullif(r->>'year_id','')::uuid; kind:=r->>'kind';
    if not public._bank_family_child_ok(a.id,sid) then raise exception 'bank: student is not linked to this guardian and account school' using errcode='42501'; end if;
    if kind not in ('tuition','transport','previous','credit') or coalesce(r->>'amount','')!~'^[0-9]+([.][0-9]{1,2})?$' then raise exception 'bank: invalid allocation' using errcode='22023'; end if;
    v:=(r->>'amount')::numeric; if v<=0 then raise exception 'bank: invalid allocation amount' using errcode='22023'; end if; total:=total+v;
    if oid is not null and not exists(select 1 from sf_obligations b where b.id=oid and b.student_id=sid and (yid is null or b.year_id=yid)) then raise exception 'bank: obligation does not belong to student/year' using errcode='22023'; end if;
    if yid is not null and not exists(select 1 from academic_years y where y.id=yid and y.school_id=a.school_id) then raise exception 'bank: year belongs to another school' using errcode='22023'; end if;
  end loop;
  if total>(_p->>'amount')::numeric then raise exception 'bank: allocations exceed transfer amount' using errcode='22023'; end if;
  if total<(_p->>'amount')::numeric and _p->>'remainder_kind'='credit_proposed' then sid:=nullif(_p->>'remainder_student_id','')::uuid; if sid is null or not exists(select 1 from jsonb_array_elements(_p->'allocations') r where (r->>'student_id')::uuid=sid) then raise exception 'bank: residual credit student required' using errcode='22023'; end if; end if;
  result:=_p||jsonb_build_object('amount',to_char((_p->>'amount')::numeric,'FM999999999999.00'),'org_id',a.org_id,'school_id',a.school_id);
  raw:=nullif(regexp_replace(coalesce(_p->>'payer_account',''),'[^0-9A-Za-z]','','g'),'');
  if raw is not null then
    if length(raw)<4 or length(raw)>34 then raise exception 'bank: invalid payer account' using errcode='22023'; end if;
    result:=(result-'payer_account')||jsonb_build_object('payer_account_masked','****'||right(raw,4),'payer_account_enc',encode(public._bank_enc(raw),'base64'),'payer_account_hash',public._bank_hmac(raw),'key_version',1);
  else result:=result-'payer_account'; end if;
  return result;
end $$;

create or replace function public.bank_claim_begin(_p jsonb,_files jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare gid uuid:=public._bank_family_guardian(); k uuid; d record; v jsonb; c record; total bigint:=0; f jsonb; begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  perform public._bank_claim_rate_guard(auth.uid()); k:=(_p->>'request_key')::uuid;
  if k is null then raise exception 'bank: request key required' using errcode='22023'; end if;
  if jsonb_typeof(_files)<>'array' or jsonb_array_length(_files)<1 or jsonb_array_length(_files)>3 then raise exception 'bank: one to three proof files required' using errcode='22023'; end if;
  for f in select value from jsonb_array_elements(_files) loop
    if coalesce(f->>'mime','') not in ('application/pdf','image/png','image/jpeg','image/webp') or coalesce(f->>'sha256','')!~'^[0-9a-f]{64}$' or coalesce(f->>'size','')!~'^[0-9]+$' then raise exception 'bank: invalid attachment metadata' using errcode='22023'; end if;
    if (f->>'size')::bigint<1 or (f->>'size')::bigint>5242880 then raise exception 'bank: attachment size invalid' using errcode='22023'; end if; total:=total+(f->>'size')::bigint;
  end loop;
  if total>15728640 then raise exception 'bank: attachment total exceeds 15 MB' using errcode='22023'; end if;
  v:=public._bank_claim_validate(_p);
  select * into d from bank_claim_drafts where guardian_id=gid and request_key=k;
  if d.id is not null then
    if d.payload<>v or d.files<>_files then raise exception 'bank: request key reused with different data' using errcode='23505'; end if;
    if d.claim_id is not null and (d.payload->>'claim_id' is null or exists(select 1 from bank_transfer_claims c where c.id=d.claim_id and c.completion_request_key=k)) then return jsonb_build_object('complete',true,'claim',jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id))); end if;
    return jsonb_build_object('complete',false,'draft_id',d.id,'org_id',d.payload->>'org_id','school_id',d.payload->>'school_id');
  end if;
  if nullif(_p->>'claim_id','') is not null then
    select * into c from bank_transfer_claims where id=(_p->>'claim_id')::uuid and guardian_id=gid and status='needs_info' for update;
    if c.id is null then raise exception 'bank: claim is not awaiting completion' using errcode='22023'; end if;
    if c.completion_request_key=k then return jsonb_build_object('complete',true,'claim',jsonb_build_object('id',c.id,'claim_no',c.claim_no,'status',c.status)); end if;
    if c.completion_request_key is not null or c.revision<>(_p->>'base_revision')::int then raise exception 'bank: claim changed; reload before completion' using errcode='23505'; end if;
    if (v->>'org_id')::uuid<>c.org_id or (v->>'school_id')::uuid<>c.school_id or (v->>'account_id')::uuid<>c.account_id then raise exception 'bank: completion cannot change claim account' using errcode='22023'; end if;
  end if;
  insert into bank_claim_drafts(guardian_id,claim_id,request_key,payload,files,expires_at) values(gid,c.id,k,v,_files,now()+interval '2 hours') returning * into d;
  return jsonb_build_object('complete',false,'draft_id',d.id,'org_id',v->>'org_id','school_id',v->>'school_id');
end $$;

create or replace function public.bank_claim_finish(_draft uuid,_paths jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare gid uuid:=public._bank_family_guardian(); d record; p jsonb; c uuid; prev record; a jsonb; f jsonb; total bigint:=0; idx int:=0; related uuid; no text; dup boolean:=false; begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  select * into d from bank_claim_drafts where id=_draft and guardian_id=gid for update;
  if d.id is null then raise exception 'bank: draft not found' using errcode='22023'; end if;
  if d.expires_at<now() then raise exception 'bank: upload session expired' using errcode='22023'; end if;
  if d.claim_id is not null and d.payload->>'claim_id' is null then return jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id)); end if;
  if d.claim_id is not null and exists(select 1 from bank_transfer_claims c where c.id=d.claim_id and c.completion_request_key=d.request_key) then return jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id)); end if;
  if jsonb_typeof(_paths)<>'array' or jsonb_array_length(_paths)<>jsonb_array_length(d.files) then raise exception 'bank: attachment token mismatch' using errcode='22023'; end if;
  p:=d.payload;
  for f in select value from jsonb_array_elements(_paths) loop
    idx:=idx+1;
    if f-'path'<>d.files->(idx-1) then raise exception 'bank: attachment token mismatch' using errcode='22023'; end if;
    if (f->>'path') not like (p->>'org_id'||'/'||p->>'school_id'||'/'||d.id||'/%') then raise exception 'bank: attachment path does not match draft' using errcode='42501'; end if;
    total:=total+(f->>'size')::bigint;
    if not exists(select 1 from storage.objects o where o.bucket_id='bank-claim-proofs' and o.name=f->>'path' and (o.metadata->>'size')::bigint=(f->>'size')::bigint) then raise exception 'bank: uploaded proof not found or size mismatch' using errcode='22023'; end if;
  end loop;
  if total>15728640 then raise exception 'bank: attachment total exceeds 15 MB' using errcode='22023'; end if;
  if d.claim_id is null then
    c:=gen_random_uuid(); no:='BC-'||to_char(public.school_today(),'YYYY')||'-'||lpad(nextval('bank_claim_no_seq')::text,8,'0'); perform set_config('rikaz.bank_claim_rpc','on',true);
    insert into bank_transfer_claims(id,guardian_id,org_id,school_id,account_id,request_key,amount,transfer_date,transfer_time,sender_bank,claimed_ref,payer_name,payer_account_masked,payer_account_enc,payer_account_hash,key_version,guardian_note,claim_no,remainder_kind,remainder_student_id)
      values(c,gid,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(p->>'account_id')::uuid,d.request_key,(p->>'amount')::numeric,(p->>'transfer_date')::date,nullif(p->>'transfer_time','')::time,nullif(p->>'sender_bank',''),nullif(p->>'claimed_ref',''),nullif(p->>'payer_name',''),nullif(p->>'payer_account_masked',''),case when nullif(p->>'payer_account_enc','') is null then null else decode(p->>'payer_account_enc','base64') end,nullif(p->>'payer_account_hash',''),coalesce(nullif(p->>'key_version','')::int,1),nullif(p->>'guardian_note',''),no,coalesce(p->>'remainder_kind','unassigned'),nullif(p->>'remainder_student_id','')::uuid);
    insert into bank_transfer_claim_versions(claim_id,revision,snapshot,created_by) values(c,1,jsonb_build_object('claim',(select to_jsonb(x)-'payer_account_enc'-'payer_account_hash' from bank_transfer_claims x where id=c),'allocations',p->'allocations','files',_paths),auth.uid());
    insert into bank_transfer_claim_events(claim_id,action,to_status,visibility,actor,revision) values(c,'submitted','submitted','guardian',auth.uid(),1); update bank_claim_drafts set claim_id=c where id=d.id;
  else
    select * into prev from bank_transfer_claims where id=d.claim_id and guardian_id=gid for update;
    if prev.id is null or prev.status<>'needs_info' or prev.completion_request_key is not null then raise exception 'bank: completion is no longer valid' using errcode='22023'; end if;
    c:=prev.id; perform set_config('rikaz.bank_claim_rpc','on',true);
    update bank_transfer_claims set amount=(p->>'amount')::numeric,transfer_date=(p->>'transfer_date')::date,transfer_time=nullif(p->>'transfer_time','')::time,sender_bank=nullif(p->>'sender_bank',''),claimed_ref=nullif(p->>'claimed_ref',''),payer_name=nullif(p->>'payer_name',''),payer_account_masked=nullif(p->>'payer_account_masked',''),payer_account_enc=case when nullif(p->>'payer_account_enc','') is null then null else decode(p->>'payer_account_enc','base64') end,payer_account_hash=nullif(p->>'payer_account_hash',''),key_version=coalesce(nullif(p->>'key_version','')::int,1),guardian_note=nullif(p->>'guardian_note',''),remainder_kind=coalesce(p->>'remainder_kind','unassigned'),remainder_student_id=nullif(p->>'remainder_student_id','')::uuid,status='under_review',completion_request_key=d.request_key,data_version=data_version+1,revision=revision+1,updated_at=now() where id=c;
    insert into bank_transfer_claim_versions(claim_id,revision,snapshot,created_by) values(c,prev.revision+1,jsonb_build_object('claim',(select to_jsonb(x)-'payer_account_enc'-'payer_account_hash' from bank_transfer_claims x where id=c),'allocations',p->'allocations','files',_paths,'previous_revision',prev.revision),auth.uid());
    insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,visibility,actor,revision) values(c,'completed',prev.status,'under_review','guardian',auth.uid(),prev.revision+1);
  end if;
  for a in select value from jsonb_array_elements(p->'allocations') loop insert into bank_transfer_claim_allocations(claim_id,org_id,school_id,student_id,obligation_id,year_id,version,kind,amount) values(c,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(a->>'student_id')::uuid,nullif(a->>'obligation_id','')::uuid,nullif(a->>'year_id','')::uuid,(select data_version from bank_transfer_claims where id=c),a->>'kind',(a->>'amount')::numeric); end loop;
  insert into bank_transfer_claim_students(claim_id,student_id,amount) select c,(a.value->>'student_id')::uuid,sum((a.value->>'amount')::numeric) from jsonb_array_elements(p->'allocations') a group by a.value->>'student_id';
  for f in select value from jsonb_array_elements(_paths) loop insert into bank_transfer_claim_attachments(claim_id,org_id,school_id,version,storage_path,file_name,mime,size,sha256,created_by) values(c,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(select data_version from bank_transfer_claims where id=c),f->>'path',left(coalesce(f->>'name','proof'),255),f->>'mime',(f->>'size')::int,f->>'sha256',auth.uid()); end loop;
  if nullif(p->>'claimed_ref','') is not null then select id into related from bank_transfer_claims where account_id=(p->>'account_id')::uuid and claimed_ref=p->>'claimed_ref' and id<>c order by created_at limit 1; dup:=related is not null or exists(select 1 from bank_transactions t where t.account_id=(p->>'account_id')::uuid and t.direction='in' and t.bank_ref=p->>'claimed_ref'); end if;
  if related is null then select claim_id into related from bank_transfer_claim_attachments where org_id=(p->>'org_id')::uuid and sha256 in(select value->>'sha256' from jsonb_array_elements(_paths)) and claim_id<>c limit 1; end if; dup:=dup or related is not null;
  if dup then perform set_config('rikaz.bank_claim_rpc','on',true); update bank_transfer_claims set duplicate_suspected=true,related_claim_id=related,revision=revision+1 where id=c; insert into bank_transfer_claim_events(claim_id,action,visibility,revision) values(c,'duplicate_suspected','system',(select revision from bank_transfer_claims where id=c)); end if;
  perform public._bank_claim_notify_staff(c,case when d.payload->>'claim_id' is null then 'طلب جديد' else 'استكمال معلومات' end);
  return jsonb_build_object('id',c,'claim_no',(select claim_no from bank_transfer_claims where id=c),'status',(select status from bank_transfer_claims where id=c));
end $$;

create or replace function public.bank_family_claim_cancel(_id uuid,_revision int) returns boolean language plpgsql security definer set search_path=public as $$ declare c record; begin
  select x.* into c from bank_transfer_claims x join guardians g on g.id=x.guardian_id and g.user_id=auth.uid() where x.id=_id for update of x;
  if c.id is null then raise exception 'not allowed' using errcode='42501'; end if; if c.status='cancelled' then return true; end if;
  if c.status<>'submitted' or c.revision<>_revision then raise exception 'bank: claim cannot be cancelled or has changed' using errcode='22023'; end if;
  perform set_config('rikaz.bank_claim_rpc','on',true); update bank_transfer_claims set status='cancelled',revision=revision+1,updated_at=now() where id=c.id;
  insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,visibility,actor,revision) values(c.id,'cancelled',c.status,'cancelled','guardian',auth.uid(),c.revision+1); perform public._bank_claim_notify_staff(c.id,'إلغاء الطلب'); return true;
end $$;

create or replace function public.bank_claim_detail(_school uuid,_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ declare c record; current_year uuid; begin
  perform public._bank_claim_guard(_school,'claim_view');
  select x.*,g.full_name guardian_name,s.name school_name,b.name_ar bank_name,ba.beneficiary_name,ba.iban into c from bank_transfer_claims x join guardians g on g.id=x.guardian_id join schools s on s.id=x.school_id join bank_accounts ba on ba.id=x.account_id join banks b on b.id=ba.bank_id where x.id=_id and x.school_id=_school;
  if c.id is null then raise exception 'bank: claim not found' using errcode='22023'; end if; select id into current_year from academic_years where school_id=_school and is_current order by start_date desc limit 1;
  return jsonb_build_object('claim',jsonb_build_object('id',c.id,'claim_no',c.claim_no,'school_id',c.school_id,'school_name',c.school_name,'guardian_name',c.guardian_name,'bank_name',c.bank_name,'beneficiary',c.beneficiary_name,'iban',c.iban,'status',c.status,'amount',c.amount,'transfer_date',c.transfer_date,'transfer_time',c.transfer_time,'sender_bank',c.sender_bank,'payer_name',c.payer_name,'payer_account_masked',c.payer_account_masked,'claimed_ref',c.claimed_ref,'guardian_note',c.guardian_note,'created_at',c.created_at,'updated_at',c.updated_at,'revision',c.revision,'duplicate_suspected',c.duplicate_suspected,'waiting',case c.status when 'submitted' then 'بانتظار بدء المراجعة' when 'under_review' then 'قيد المراجعة' when 'awaiting_txn' then 'بانتظار وصول الحوالة' when 'needs_info' then 'بانتظار استكمال ولي الأمر' else 'مغلق' end),
    'allocations',coalesce((select jsonb_agg(jsonb_build_object('student_id',a.student_id,'student_name',st.full_name,'kind',a.kind,'year',y.name,'year_id',a.year_id,'obligation_id',a.obligation_id,'amount',a.amount,'current_remaining',coalesce(public._sf_summary(a.student_id,current_year)->'annual'->>'remaining','0'),'previous_remaining',coalesce((select sum((public._sf_balance(b.id)->>'remaining')::numeric) from sf_obligations b where b.student_id=a.student_id and b.status<>'void' and (current_year is null or b.year_id<>current_year)),0)) order by a.created_at) from bank_transfer_claim_allocations a join students st on st.id=a.student_id left join academic_years y on y.id=a.year_id where a.claim_id=c.id),'[]'),
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'file_name',a.file_name,'size',a.size,'mime',a.mime,'version',a.version) order by a.created_at) from bank_transfer_claim_attachments a where a.claim_id=c.id),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'action',e.action,'note',e.note,'visibility',e.visibility,'actor',nullif(public._adm_name(e.actor),''),'at',e.created_at,'status',e.to_status) order by e.created_at) from bank_transfer_claim_events e where e.claim_id=c.id),'[]'),
    'related',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'claim_no',r.claim_no,'status',r.status,'amount',r.amount)) from bank_transfer_claims r where r.school_id=_school and r.guardian_id=c.guardian_id and r.id<>c.id and (r.id=c.related_claim_id or c.related_claim_id=r.related_claim_id or (c.claimed_ref is not null and r.claimed_ref=c.claimed_ref))),'[]'));
end $$;
