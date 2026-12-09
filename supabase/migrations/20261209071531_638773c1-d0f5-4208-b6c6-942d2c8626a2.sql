drop function if exists public.bank_family_accounts();
drop function if exists public.bank_family_claim_options();
drop function if exists public.bank_claim_begin(jsonb);
drop function if exists public.bank_claim_begin(jsonb,jsonb);
drop function if exists public.bank_claim_finish(uuid,jsonb);
drop function if exists public.bank_claim_abort(uuid);
drop function if exists public.bank_family_claims(jsonb);
drop function if exists public.bank_family_claim(uuid);
drop function if exists public.bank_family_claim_cancel(uuid);
drop function if exists public.bank_family_claim_cancel(uuid,int);
drop function if exists public.bank_claim_attachment_read(uuid);
drop function if exists public.bank_claim_attachment_read(uuid,uuid);

create or replace function public.bank_family_accounts() returns table(
  account_id uuid, org_id uuid, school_id uuid, school_name text, bank_id uuid, bank_code text, bank_name text, bank_name_en text,
  beneficiary text, iban text, account_number_masked text, logo_path text, notes text, currency text, structured boolean, proof_enabled boolean,
  legacy boolean, legacy_index int, review_required boolean
) language plpgsql stable security definer set search_path=public as $$ begin
  if public._bank_family_guardian() is null then raise exception 'not allowed' using errcode='42501'; end if;
  return query
  with eligible as (
    select distinct st.school_id from students st join student_guardians sg on sg.student_id=st.id and sg.verified and sg.can_follow
      join guardians g on g.id=sg.guardian_id and g.user_id=auth.uid()
    where st.status='active' or exists(select 1 from sf_obligations b where b.student_id=st.id and b.status<>'void')
  ), structured_rows as (
    select a.id,a.org_id,a.school_id,s.name school_name,b.id bank_id,b.code bank_code,b.name_ar,b.name_en,a.beneficiary_name,a.iban,
      public._bank_mask_account(a.account_number) account_number_masked,a.bank_logo_path,a.notes,a.currency
    from bank_accounts a join schools s on s.id=a.school_id and s.is_active join organizations o on o.id=a.org_id and o.is_active join banks b on b.id=a.bank_id
    where a.is_active and a.visible_to_guardian and not a.is_synthetic and a.school_id in(select school_id from eligible)
  ), legacy_rows as (
    select fp.org_id,fp.school_id,s.name school_name,j.ordinality-1 legacy_index,j.value
    from fin_branch_pay fp join schools s on s.id=fp.school_id and s.is_active join organizations o on o.id=fp.org_id and o.is_active
      cross join lateral jsonb_array_elements(fp.banks) with ordinality j
    where fp.school_id in(select school_id from eligible)
  )
  select a.id,a.org_id,a.school_id,a.school_name,a.bank_id,a.bank_code,a.name_ar,a.name_en,a.beneficiary_name,a.iban,a.account_number_masked,a.bank_logo_path,a.notes,a.currency,true,true,false,null::int,false from structured_rows a
  union all
  select null,l.org_id,l.school_id,l.school_name,null,null,coalesce(nullif(l.value->>'bank',''),'حساب بنكي'),null,
    nullif(l.value->>'holder',''),nullif(l.value->>'iban',''),null,null,null,'SAR',false,false,true,l.legacy_index::int,true
  from legacy_rows l where coalesce(l.value->>'iban','')<>'' and not exists(select 1 from structured_rows a where a.school_id=l.school_id and a.iban=l.value->>'iban')
  order by school_name,bank_name,legacy;
end $$;

create or replace function public.bank_family_claim_options(_account uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare a jsonb; kids jsonb:='[]'; s jsonb; annual jsonb; structure jsonb; prev numeric; prev_credit numeric; current_remaining numeric; begin
  if public._bank_family_guardian() is null or not public._bank_family_account_ok(_account) then raise exception 'not allowed' using errcode='42501'; end if;
  select to_jsonb(x) into a from public.bank_family_accounts() x where x.account_id=_account;
  for s in select value from jsonb_array_elements(coalesce(public.sf_family(null)->'children','[]')) loop
    if (s->'student'->>'school_id')::uuid=(a->>'school_id')::uuid then
      annual:=coalesce(s->'summary'->'annual','{}');
      prev:=coalesce((select sum((x.value->'obligation'->'balance'->>'remaining')::numeric) from jsonb_array_elements(coalesce(s->'previous','[]')) x),0);
      prev_credit:=coalesce((select sum((x.value->'obligation'->'balance'->>'credit')::numeric) from jsonb_array_elements(coalesce(s->'previous','[]')) x),0);
      current_remaining:=coalesce((annual->>'remaining')::numeric,0);
      structure:=coalesce((select jsonb_build_object('stage',st.name,'grade',gr.name,'section',sc.name)
        from enrollments e join sections sc on sc.id=e.section_id left join grades gr on gr.id=sc.grade_id left join stages st on st.id=gr.stage_id
        where e.student_id=(s->'student'->>'id')::uuid and e.status='active' order by e.created_at desc limit 1),'{}');
      kids:=kids||jsonb_build_array(jsonb_build_object(
        'id',s->'student'->>'id','name',s->'student'->>'name','stage',structure->>'stage','grade',structure->>'grade','section',structure->>'section',
        'year_id',(select y.id from academic_years y where y.school_id=(a->>'school_id')::uuid and y.is_current order by y.start_date desc limit 1),
        'year',s->>'year_key',
        'totals',jsonb_build_object('gross',coalesce(annual->>'gross','0'),'paid',coalesce(annual->>'recorded','0'),'remaining',current_remaining,'previous',prev,'credit',coalesce((annual->>'credit')::numeric,0)+prev_credit,'suggested',current_remaining+prev),
        'obligations',coalesce((select jsonb_agg(jsonb_build_object('id',o.value->>'id','kind',o.value->>'kind','term',o.value->>'term','year_id',o.value->>'year_id','year',y.name,'balance',o.value->'balance')) from jsonb_array_elements(coalesce(s->'obligations','[]')) o left join academic_years y on y.id=(o.value->>'year_id')::uuid),'[]'),
        'previous',coalesce((select jsonb_agg(jsonb_build_object('id',p.value->'obligation'->>'id','kind','previous','term',p.value->'obligation'->>'term','year_id',p.value->'obligation'->>'year_id','year',p.value->>'year','balance',p.value->'obligation'->'balance')) from jsonb_array_elements(coalesce(s->'previous','[]')) p),'[]')
      ));
    end if;
  end loop;
  return jsonb_build_object('account',a,'children',kids);
end $$;

create or replace function public.bank_claim_begin(_p jsonb,_files jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare gid uuid:=public._bank_family_guardian(); k uuid; existing uuid; d record; v jsonb; c record; total bigint:=0; f jsonb; begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  perform public._bank_claim_rate_guard(auth.uid());
  k:=(_p->>'request_key')::uuid;
  if k is null then raise exception 'bank: request key required' using errcode='22023'; end if;
  if jsonb_typeof(_files)<>'array' or jsonb_array_length(_files)<1 or jsonb_array_length(_files)>3 then raise exception 'bank: one to three proof files required' using errcode='22023'; end if;
  for f in select value from jsonb_array_elements(_files) loop
    if coalesce(f->>'mime','') not in ('application/pdf','image/png','image/jpeg','image/webp') or coalesce(f->>'sha256','')!~'^[0-9a-f]{64}$' or coalesce(f->>'size','')!~'^[0-9]+$' then raise exception 'bank: invalid attachment metadata' using errcode='22023'; end if;
    if (f->>'size')::bigint<1 or (f->>'size')::bigint>5242880 then raise exception 'bank: attachment size invalid' using errcode='22023'; end if;
    total:=total+(f->>'size')::bigint;
  end loop;
  if total>15728640 then raise exception 'bank: attachment total exceeds 15 MB' using errcode='22023'; end if;
  select * into d from bank_claim_drafts where guardian_id=gid and request_key=k;
  if d.id is not null then
    if d.payload<>_p or d.files<>_files then raise exception 'bank: request key reused with different data' using errcode='23505'; end if;
    if d.claim_id is not null and (d.payload->>'claim_id' is null or exists(select 1 from bank_transfer_claims c where c.id=d.claim_id and c.completion_request_key=k)) then
      return jsonb_build_object('complete',true,'claim',jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id)));
    end if;
    return jsonb_build_object('complete',false,'draft_id',d.id,'org_id',d.payload->>'org_id','school_id',d.payload->>'school_id');
  end if;
  if nullif(_p->>'claim_id','') is not null then
    select * into c from bank_transfer_claims where id=(_p->>'claim_id')::uuid and guardian_id=gid and status='needs_info' for update;
    if c.id is null then raise exception 'bank: claim is not awaiting completion' using errcode='22023'; end if;
    if c.completion_request_key=k then return jsonb_build_object('complete',true,'claim',jsonb_build_object('id',c.id,'claim_no',c.claim_no,'status',c.status)); end if;
    if c.completion_request_key is not null or c.revision<>(_p->>'base_revision')::int then raise exception 'bank: claim changed; reload before completion' using errcode='23505'; end if;
    v:=public._bank_claim_validate(_p);
    if (v->>'org_id')::uuid<>c.org_id or (v->>'school_id')::uuid<>c.school_id or (v->>'account_id')::uuid<>c.account_id then raise exception 'bank: completion cannot change claim account' using errcode='22023'; end if;
  else
    v:=public._bank_claim_validate(_p);
  end if;
  insert into bank_claim_drafts(guardian_id,claim_id,request_key,payload,files,expires_at) values(gid,c.id,k,v,_files,now()+interval '2 hours') returning * into d;
  return jsonb_build_object('complete',false,'draft_id',d.id,'org_id',v->>'org_id','school_id',v->>'school_id');
end $$;

create or replace function public.bank_claim_finish(_draft uuid,_paths jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare gid uuid:=public._bank_family_guardian(); d record; p jsonb; c uuid; prev record; a jsonb; f jsonb; total bigint:=0; v numeric; related uuid; no text; raw text; masked text; enc bytea; hash text; dup boolean:=false; result jsonb; begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  select * into d from bank_claim_drafts where id=_draft and guardian_id=gid for update;
  if d.id is null then raise exception 'bank: draft not found' using errcode='22023'; end if;
  if d.files<>_paths then raise exception 'bank: attachment token mismatch' using errcode='22023'; end if;
  if d.expires_at<now() then raise exception 'bank: upload session expired' using errcode='22023'; end if;
  if d.claim_id is not null and d.payload->>'claim_id' is null then return jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id)); end if;
  if d.claim_id is not null and exists(select 1 from bank_transfer_claims c where c.id=d.claim_id and c.completion_request_key=d.request_key) then return jsonb_build_object('id',d.claim_id,'claim_no',(select claim_no from bank_transfer_claims where id=d.claim_id),'status',(select status from bank_transfer_claims where id=d.claim_id)); end if;
  p:=d.payload;
  for f in select value from jsonb_array_elements(_paths) loop
    if (f->>'path') not like (p->>'org_id'||'/'||p->>'school_id'||'/'||d.id||'/%') then raise exception 'bank: attachment path does not match draft' using errcode='42501'; end if;
    v:=(f->>'size')::bigint; total:=total+v;
    if not exists(select 1 from storage.objects o where o.bucket_id='bank-claim-proofs' and o.name=f->>'path' and (o.metadata->>'size')::bigint=v) then raise exception 'bank: uploaded proof not found or size mismatch' using errcode='22023'; end if;
  end loop;
  if total>15728640 then raise exception 'bank: attachment total exceeds 15 MB' using errcode='22023'; end if;
  raw:=nullif(regexp_replace(coalesce(p->>'payer_account',''),'[^0-9A-Za-z]','','g'),'');
  if raw is not null then
    if length(raw)<4 or length(raw)>34 then raise exception 'bank: invalid payer account' using errcode='22023'; end if;
    masked:='****'||right(raw,4);
    enc:=pgp_sym_encrypt(raw,public._bank_secret('bank_enc_key_v1'),'cipher-algo=aes256');
    hash:=encode(hmac(raw,public._bank_secret('bank_hmac_key_v1'),'sha256'),'hex');
  end if;
  if d.claim_id is null then
    c:=gen_random_uuid(); no:='BC-'||to_char(public.school_today(),'YYYY')||'-'||lpad(nextval('bank_claim_no_seq')::text,8,'0');
    perform set_config('rikaz.bank_claim_rpc','on',true);
    insert into bank_transfer_claims(id,guardian_id,org_id,school_id,account_id,request_key,amount,transfer_date,transfer_time,sender_bank,claimed_ref,payer_name,payer_account_masked,payer_account_enc,payer_account_hash,key_version,guardian_note,claim_no,remainder_kind,remainder_student_id)
      values(c,gid,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(p->>'account_id')::uuid,d.request_key,(p->>'amount')::numeric,(p->>'transfer_date')::date,nullif(p->>'transfer_time','')::time,nullif(p->>'sender_bank',''),nullif(p->>'claimed_ref',''),nullif(p->>'payer_name',''),masked,enc,hash,1,nullif(p->>'guardian_note',''),no,coalesce(p->>'remainder_kind','unassigned'),nullif(p->>'remainder_student_id','')::uuid);
    insert into bank_transfer_claim_versions(claim_id,revision,snapshot,created_by) values(c,1,jsonb_build_object('claim',(select to_jsonb(x)-'payer_account_enc'-'payer_account_hash' from bank_transfer_claims x where id=c),'allocations',p->'allocations','files',_paths),auth.uid());
    insert into bank_transfer_claim_events(claim_id,action,to_status,visibility,actor,revision) values(c,'submitted','submitted','guardian',auth.uid(),1);
    update bank_claim_drafts set claim_id=c where id=d.id;
  else
    select * into prev from bank_transfer_claims where id=d.claim_id and guardian_id=gid for update;
    if prev.id is null or prev.status<>'needs_info' or prev.completion_request_key is not null then raise exception 'bank: completion is no longer valid' using errcode='22023'; end if;
    c:=prev.id; perform set_config('rikaz.bank_claim_rpc','on',true);
    update bank_transfer_claims set amount=(p->>'amount')::numeric,transfer_date=(p->>'transfer_date')::date,transfer_time=nullif(p->>'transfer_time','')::time,sender_bank=nullif(p->>'sender_bank',''),claimed_ref=nullif(p->>'claimed_ref',''),payer_name=nullif(p->>'payer_name',''),payer_account_masked=masked,payer_account_enc=enc,payer_account_hash=hash,key_version=1,guardian_note=nullif(p->>'guardian_note',''),remainder_kind=coalesce(p->>'remainder_kind','unassigned'),remainder_student_id=nullif(p->>'remainder_student_id','')::uuid,status='under_review',completion_request_key=d.request_key,data_version=data_version+1,revision=revision+1,updated_at=now() where id=c;
    insert into bank_transfer_claim_versions(claim_id,revision,snapshot,created_by) values(c,prev.revision+1,jsonb_build_object('claim',(select to_jsonb(x)-'payer_account_enc'-'payer_account_hash' from bank_transfer_claims x where id=c),'allocations',p->'allocations','files',_paths,'previous_revision',prev.revision),auth.uid());
    insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,visibility,actor,revision) values(c,'completed',prev.status,'under_review','guardian',auth.uid(),prev.revision+1);
  end if;
  for a in select value from jsonb_array_elements(p->'allocations') loop
    insert into bank_transfer_claim_allocations(claim_id,org_id,school_id,student_id,obligation_id,year_id,version,kind,amount) values(c,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(a->>'student_id')::uuid,nullif(a->>'obligation_id','')::uuid,nullif(a->>'year_id','')::uuid,(select data_version from bank_transfer_claims where id=c),a->>'kind',(a->>'amount')::numeric);
  end loop;
  insert into bank_transfer_claim_students(claim_id,student_id,amount) select c,(a.value->>'student_id')::uuid,sum((a.value->>'amount')::numeric) from jsonb_array_elements(p->'allocations') a group by a.value->>'student_id';
  for f in select value from jsonb_array_elements(_paths) loop
    insert into bank_transfer_claim_attachments(claim_id,org_id,school_id,version,storage_path,file_name,mime,size,sha256,created_by) values(c,(p->>'org_id')::uuid,(p->>'school_id')::uuid,(select data_version from bank_transfer_claims where id=c),f->>'path',left(coalesce(f->>'name','proof'),255),f->>'mime',(f->>'size')::int,f->>'sha256',auth.uid());
  end loop;
  if nullif(p->>'claimed_ref','') is not null then
    select id into related from bank_transfer_claims where account_id=(p->>'account_id')::uuid and claimed_ref=p->>'claimed_ref' and id<>c order by created_at limit 1;
    dup:=related is not null or exists(select 1 from bank_transactions t where t.account_id=(p->>'account_id')::uuid and t.direction='in' and t.bank_ref=p->>'claimed_ref');
  end if;
  if related is null then select claim_id into related from bank_transfer_claim_attachments where org_id=(p->>'org_id')::uuid and sha256 in(select value->>'sha256' from jsonb_array_elements(_paths)) and claim_id<>c limit 1; end if;
  dup:=dup or related is not null;
  if dup then
    perform set_config('rikaz.bank_claim_rpc','on',true);
    update bank_transfer_claims set duplicate_suspected=true,related_claim_id=related,revision=revision+1 where id=c;
    insert into bank_transfer_claim_events(claim_id,action,visibility,revision) values(c,'duplicate_suspected','system',(select revision from bank_transfer_claims where id=c));
  end if;
  perform public._bank_claim_notify_staff(c,case when d.payload->>'claim_id' is null then 'طلب جديد' else 'استكمال معلومات' end);
  return jsonb_build_object('id',c,'claim_no',(select claim_no from bank_transfer_claims where id=c),'status',(select status from bank_transfer_claims where id=c));
end $$;

create or replace function public.bank_claim_abort(_draft uuid) returns jsonb language plpgsql security definer set search_path=public as $$ declare gid uuid:=public._bank_family_guardian(); d record; begin
  if gid is null then raise exception 'not allowed' using errcode='42501'; end if;
  select * into d from bank_claim_drafts where id=_draft and guardian_id=gid;
  if d.id is not null and not exists(select 1 from bank_transfer_claims c where c.request_key=d.request_key or c.completion_request_key=d.request_key) then delete from bank_claim_drafts where id=d.id; return jsonb_build_object('aborted',true); end if;
  return jsonb_build_object('aborted',false);
end $$;

create or replace function public.bank_family_claims(_f jsonb default '{}') returns table(id uuid,claim_no text,school_id uuid,school_name text,bank_name text,status text,amount numeric,transfer_date date,created_at timestamptz,updated_at timestamptz,children_count int,revision int,duplicate_suspected boolean) language plpgsql stable security definer set search_path=public as $$ begin
  if public._bank_family_guardian() is null then raise exception 'not allowed' using errcode='42501'; end if;
  return query select c.id,c.claim_no,c.school_id,s.name,b.name_ar,c.status,c.amount,c.transfer_date,c.created_at,c.updated_at,
    (select count(distinct a.student_id)::int from bank_transfer_claim_allocations a where a.claim_id=c.id),c.revision,c.duplicate_suspected
    from bank_transfer_claims c join schools s on s.id=c.school_id join bank_accounts ba on ba.id=c.account_id join banks b on b.id=ba.bank_id join guardians g on g.id=c.guardian_id
    where g.user_id=auth.uid() and (nullif(_f->>'school','') is null or c.school_id=(_f->>'school')::uuid) and (nullif(_f->>'status','') is null or c.status=_f->>'status')
      and (nullif(_f->>'q','') is null or c.claim_no ilike '%'||(_f->>'q')||'%' or coalesce(c.claimed_ref,'') ilike '%'||(_f->>'q')||'%') order by c.created_at desc;
end $$;

create or replace function public.bank_family_claim(_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ declare c record; begin
  select x.*,s.name school_name,b.name_ar bank_name,ba.beneficiary_name,ba.iban into c from bank_transfer_claims x join schools s on s.id=x.school_id join bank_accounts ba on ba.id=x.account_id join banks b on b.id=ba.bank_id join guardians g on g.id=x.guardian_id and g.user_id=auth.uid() where x.id=_id;
  if c.id is null then raise exception 'not allowed' using errcode='42501'; end if;
  return jsonb_build_object('claim',jsonb_build_object('id',c.id,'claim_no',c.claim_no,'school_id',c.school_id,'school_name',c.school_name,'bank_name',c.bank_name,'beneficiary',c.beneficiary_name,'iban',c.iban,'status',c.status,'amount',c.amount,'transfer_date',c.transfer_date,'transfer_time',c.transfer_time,'sender_bank',c.sender_bank,'payer_name',c.payer_name,'payer_account_masked',c.payer_account_masked,'claimed_ref',c.claimed_ref,'guardian_note',c.guardian_note,'remainder_kind',c.remainder_kind,'remainder_student_id',c.remainder_student_id,'account_id',c.account_id,'created_at',c.created_at,'updated_at',c.updated_at,'revision',c.revision,'duplicate_suspected',c.duplicate_suspected),
    'allocations',coalesce((select jsonb_agg(jsonb_build_object('student_id',a.student_id,'student_name',st.full_name,'kind',a.kind,'year',y.name,'year_id',a.year_id,'obligation_id',a.obligation_id,'amount',a.amount) order by a.created_at) from bank_transfer_claim_allocations a join students st on st.id=a.student_id left join academic_years y on y.id=a.year_id where a.claim_id=c.id),'[]'),
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'file_name',a.file_name,'size',a.size,'mime',a.mime,'version',a.version) order by a.created_at) from bank_transfer_claim_attachments a where a.claim_id=c.id),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'action',e.action,'note',e.note,'at',e.created_at,'status',e.to_status) order by e.created_at) from bank_transfer_claim_events e where e.claim_id=c.id and e.visibility='guardian'),'[]'));
end $$;

create or replace function public.bank_family_claim_cancel(_id uuid,_revision int) returns boolean language plpgsql security definer set search_path=public as $$ declare c record; begin
  select x.* into c from bank_transfer_claims x join guardians g on g.id=x.guardian_id and g.user_id=auth.uid() where x.id=_id for update of x;
  if c.id is null then raise exception 'not allowed' using errcode='42501'; end if;
  if c.status='cancelled' then return true; end if;
  if c.status<>'submitted' or c.revision<>_revision then raise exception 'bank: claim cannot be cancelled or has changed' using errcode='22023'; end if;
  perform set_config('rikaz.bank_claim_rpc','on',true);
  update bank_transfer_claims set status='cancelled',revision=revision+1,updated_at=now() where id=c.id;
  insert into bank_transfer_claim_events(claim_id,action,from_status,to_status,visibility,actor,revision) values(c.id,'cancelled',c.status,'cancelled','guardian',auth.uid(),c.revision+1);
  return true;
end $$;

create or replace function public.bank_claim_attachment_read(_claim uuid,_attachment uuid) returns text language plpgsql stable security definer set search_path=public as $$ declare p text; begin
  select a.storage_path into p from bank_transfer_claim_attachments a join bank_transfer_claims c on c.id=a.claim_id
    left join guardians g on g.id=c.guardian_id and g.user_id=auth.uid()
    where a.id=_attachment and a.claim_id=_claim and (g.id is not null or public._bank_claim_ok(c.school_id,'claim_files'));
  if p is null then raise exception 'not allowed' using errcode='42501'; end if; return p;
end $$;

revoke all on function public.bank_claim_begin(jsonb,jsonb),public.bank_claim_finish(uuid,jsonb),public.bank_claim_abort(uuid),public.bank_family_claim_cancel(uuid,int),public.bank_claim_attachment_read(uuid,uuid) from public,anon;
grant execute on function public.bank_family_accounts(),public.bank_family_claim_options(uuid),public.bank_claim_begin(jsonb,jsonb),public.bank_claim_finish(uuid,jsonb),public.bank_claim_abort(uuid),public.bank_family_claims(jsonb),public.bank_family_claim(uuid),public.bank_family_claim_cancel(uuid,int),public.bank_claim_attachment_read(uuid,uuid) to authenticated,service_role;
