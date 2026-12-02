-- 1) Custody holder: any active staff member (pc_custody_save keeps the _perm_staff check); no procurement permission needed.
drop trigger if exists pc_holder_check on public.pc_custodies;
drop function if exists public._pc_holder_trg();

-- 2) Platform owner (platform_admins): no approval limit, no self-action block, owner-equivalent in role gates.
do $mig$
declare
  r record; def text; n int;
  pa constant text := 'is_platform_admin()';
begin
  for r in select * from (values
    ('_pc_limit', 1, $a$when exists(select 1 from memberships where org_id=_org and user_id=_uid and role='org_owner' and is_active) then null$a$,
                     $b$when exists(select 1 from platform_admins where user_id=_uid) then null
    when exists(select 1 from memberships where org_id=_org and user_id=_uid and role='org_owner' and is_active) then null$b$),
    ('_perm_base', 1, $a$WHEN EXISTS(SELECT 1 FROM memberships o WHERE o.user_id=_uid AND o.org_id=school_org(_school) AND o.role='org_owner' AND o.is_active) THEN true$a$,
                      $b$WHEN EXISTS(SELECT 1 FROM platform_admins pa WHERE pa.user_id=_uid) THEN true
    WHEN EXISTS(SELECT 1 FROM memberships o WHERE o.user_id=_uid AND o.org_id=school_org(_school) AND o.role='org_owner' AND o.is_active) THEN true$b$),
    ('_hr_pf_user_can', 1, $a$select exists(select 1 from memberships m where m.org_id=school_org(_school) and m.user_id=_uid and m.role='org_owner' and m.is_active)$a$,
                           $b$select exists(select 1 from platform_admins pa where pa.user_id=_uid) or exists(select 1 from memberships m where m.org_id=school_org(_school) and m.user_id=_uid and m.role='org_owner' and m.is_active)$b$),
    ('_report_reviewer', 1, $a$else exists(select 1 from memberships m where m.user_id=auth.uid() and m.is_active and m.org_id=_org and m.role='org_owner') end$a$,
                            $b$else is_org_owner(_org) end$b$),
    ('pc_disb_line_action', 1, $a$or me = d.created_by then raise exception 'لا تملك مراجعة هذا الطلب'$a$, $b$or (me = d.created_by and not is_platform_admin()) then raise exception 'لا تملك مراجعة هذا الطلب'$b$),
    ('pc_disb_finalize', 1, $a$or me = d.created_by then raise exception 'لا تملك اعتماد هذا الطلب'$a$, $b$or (me = d.created_by and not is_platform_admin()) then raise exception 'لا تملك اعتماد هذا الطلب'$b$),
    ('pc_disb_get', 1, $a$d.target) and me <> d.created_by;$a$, $b$d.target) and (me <> d.created_by or is_platform_admin());$b$),
    ('pc_disb_get', 1, $a$d.paid_at is null and me <> d.created_by$a$, $b$d.paid_at is null and (me <> d.created_by or is_platform_admin())$b$),
    ('pc_disb_pay', 1, $a$if me = d.created_by or not ($a$, $b$if (me = d.created_by and not is_platform_admin()) or not ($b$),
    ('pc_custody_action', 1, $a$if me in (c.holder_id, c.created_by) then raise exception$a$, $b$if me in (c.holder_id, c.created_by) and not is_platform_admin() then raise exception$b$),
    ('pc_expense_action', 3, $a$if me in (e.created_by, holder) then raise exception$a$, $b$if me in (e.created_by, holder) and not is_platform_admin() then raise exception$b$),
    ('pc_request_action', 1, $a$if me in (r.created_by, holder) or me is not distinct from r.to_holder then raise exception$a$, $b$if (me in (r.created_by, holder) or me is not distinct from r.to_holder) and not is_platform_admin() then raise exception$b$),
    ('pc_custody_get', 1, $a$c.status='submitted' and me not in (c.created_by, c.holder_id) and$a$, $b$c.status='submitted' and (me not in (c.created_by, c.holder_id) or is_platform_admin()) and$b$),
    ('pc_custody_caps', 2, $a$and me not in (c.holder_id, c.created_by) and$a$, $b$and (me not in (c.holder_id, c.created_by) or is_platform_admin()) and$b$),
    ('pc_expense_get', 3, $a$and me not in (e.created_by, holder) and$a$, $b$and (me not in (e.created_by, holder) or is_platform_admin()) and$b$),
    ('pc_expense_get', 1, $a$and me not in (r.created_by, holder) and$a$, $b$and (me not in (r.created_by, holder) or is_platform_admin()) and$b$),
    ('pc_request_get', 1, $a$and me not in (r.created_by, holder) and me is distinct from r.to_holder and$a$, $b$and ((me not in (r.created_by, holder) and me is distinct from r.to_holder) or is_platform_admin()) and$b$)
  ) as t(fn, hits, old, new)
  loop
    select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.proname = r.fn and p.pronamespace = 'public'::regnamespace;
    n := (length(def) - length(replace(def, r.old, ''))) / length(r.old);
    if n <> r.hits then raise exception 'migration guard: % expected % occurrence(s) of the old rule, found %', r.fn, r.hits, n; end if;
    execute replace(def, r.old, r.new);
  end loop;
end $mig$;