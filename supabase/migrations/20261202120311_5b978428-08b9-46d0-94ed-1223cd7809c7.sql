-- Disbursement officers (procurement.disburse) may read approved payment requests they are allowed to pay.
CREATE OR REPLACE FUNCTION public._pc_disb_payer(_org uuid, _uid uuid, _school uuid, _target text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if _uid is null then return false; end if;
  if is_org_owner(_org) then return true; end if;
  if perm_scope(_org, _uid, 'procurement', 'disburse') is null then return false; end if;
  if _target = 'owner' then return perm_scope(_org, _uid, 'procurement', 'disburse') = 'org'; end if;
  return _pc_ok(_org, _uid, 'disburse', _school, null, null);
end $$;
REVOKE EXECUTE ON FUNCTION public._pc_disb_payer(uuid, uuid, uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._pc_disb_payer(uuid, uuid, uuid, text) TO service_role;

DO $m$
declare src text;
begin
  src := pg_get_functiondef('public.pc_disb_get(uuid)'::regprocedure);
  src := replace(src, 'or d.created_by = me or _pc_disb_reviewer(d.org_id, me, d.school_id, d.target)) then',
                      'or d.created_by = me or _pc_disb_reviewer(d.org_id, me, d.school_id, d.target) or d.status = ''approved'' and _pc_disb_payer(d.org_id, me, d.school_id, d.target)) then');
  if position('_pc_disb_payer' in src) = 0 then raise exception 'pc_disb_get patch did not apply'; end if;
  execute src;
  src := pg_get_functiondef('public.pc_disb_list(uuid,boolean,text)'::regprocedure);
  src := replace(src, 'else _pc_disb_reviewer(_org, me, d.school_id, d.target) end)',
                      'else _pc_disb_reviewer(_org, me, d.school_id, d.target) or d.status = ''approved'' and _pc_disb_payer(_org, me, d.school_id, d.target) end)');
  if position('_pc_disb_payer' in src) = 0 then raise exception 'pc_disb_list patch did not apply'; end if;
  execute src;
end $m$;