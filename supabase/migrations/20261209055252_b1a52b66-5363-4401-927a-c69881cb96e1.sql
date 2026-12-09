create or replace function public._bank_can_edit_bank(_org uuid, _bank uuid) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select (b.org_id is not null and b.org_id=_org) or (b.org_id is null and public.is_platform_admin()) from banks b where b.id=_bank), false) $$;
revoke all on function public._bank_can_edit_bank(uuid,uuid) from public, anon, authenticated; grant execute on function public._bank_can_edit_bank(uuid,uuid) to service_role;
create or replace function public.bank_bank_save(_org uuid, _p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid := (_p->>'id')::uuid; begin
  perform public._bank_owner_guard(_org);
  if coalesce(trim(_p->>'name_ar'),'')='' or coalesce(trim(_p->>'name_en'),'')='' then raise exception 'bank: names required' using errcode='22023'; end if;
  perform set_config('rikaz.bank_action','bank_save',true);
  if v_id is null then
    insert into banks(org_id,code,name_ar,name_en,is_active,supported_integrations,notes,logo_path)
    values (_org,upper(trim(_p->>'code')),trim(_p->>'name_ar'),trim(_p->>'name_en'),coalesce((_p->>'active')::boolean,true),coalesce(array(select jsonb_array_elements_text(_p->'integrations')),'{}'),_p->>'notes',_p->>'logo_path') returning id into v_id;
  else
    if not public._bank_can_edit_bank(_org, v_id) then raise exception 'not allowed' using errcode='42501'; end if;
    update banks set name_ar=trim(_p->>'name_ar'), name_en=trim(_p->>'name_en'), is_active=coalesce((_p->>'active')::boolean,is_active),
      supported_integrations=coalesce(array(select jsonb_array_elements_text(_p->'integrations')),supported_integrations), notes=_p->>'notes', logo_path=coalesce(_p->>'logo_path',logo_path), updated_at=now() where id=v_id;
  end if; return v_id; end $$;
create or replace function public.bank_bank_delete(_org uuid, _id uuid) returns void language plpgsql security definer set search_path=public as $$
declare b record; begin
  perform public._bank_owner_guard(_org);
  if not public._bank_can_edit_bank(_org, _id) then raise exception 'not allowed' using errcode='42501'; end if;
  select * into b from banks where id=_id;
  if exists (select 1 from bank_accounts where bank_id=_id) or exists (select 1 from bank_connections where bank_id=_id) then raise exception 'bank: bank has linked accounts or connections' using errcode='23503'; end if;
  insert into bank_events(org_id,entity,entity_id,action,before_data) values (_org,'banks',_id,'bank_delete',jsonb_build_object('code',b.code,'name_ar',b.name_ar));
  delete from banks where id=_id; end $$;
create or replace function public.bank_banks_list(_org uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$ begin
  perform public._bank_owner_guard(_org);
  return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'code',b.code,'name_ar',b.name_ar,'name_en',b.name_en,'logo_path',b.logo_path,'active',b.is_active,'integrations',b.supported_integrations,'notes',b.notes,
    'scope',case when b.org_id is null then 'global' else 'org' end,'editable',public._bank_can_edit_bank(_org,b.id),
    'accounts',(select count(*) from bank_accounts a where a.bank_id=b.id and a.org_id=_org)) order by b.org_id nulls first, b.code)
    from banks b where b.org_id is null or b.org_id=_org),'[]'); end $$;
update public.banks set name_ar='البنك الأهلي السعودي', name_en='Saudi National Bank', notes=null where code='SNB' and org_id is null;
update public.banks set name_ar='مصرف الراجحي', name_en='Al Rajhi Bank', notes=null where code='RJHI' and org_id is null;