CREATE OR REPLACE FUNCTION public.sf_perm_status(_org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 PERFORM _sf_channel_owner(_org);
 RETURN coalesce((
  WITH u AS (SELECT DISTINCT m.user_id, bool_or(m.role::text='org_owner') owner FROM memberships m
             WHERE m.org_id=_org AND m.is_active AND m.role::text NOT IN ('student','guardian') GROUP BY m.user_id),
  g AS (SELECT a.user_id, array_agg(DISTINCT rg.action) acts FROM perm_assignments a JOIN perm_role_grants rg ON rg.role_id=a.role_id
        WHERE a.org_id=_org AND rg.section IN ('student_finance','wafeq') GROUP BY a.user_id),
  o AS (SELECT user_id, array_agg(DISTINCT section||'.'||action) FILTER (WHERE effect='grant') gr,
               array_agg(DISTINCT section||'.'||action) FILTER (WHERE effect<>'grant') dn
        FROM perm_overrides WHERE org_id=_org AND section IN ('student_finance','wafeq') GROUP BY user_id),
  ou AS (SELECT x.user_id, array_agg(DISTINCT s.name) outs FROM sf_outlet_users x JOIN sf_outlets s ON s.id=x.outlet_id WHERE s.org_id=_org AND s.active GROUP BY x.user_id)
  SELECT jsonb_agg(jsonb_build_object('user_id',u.user_id,'name',coalesce(p.full_name,p.email,'—'),'owner',u.owner,
     'role_actions',to_jsonb(coalesce(g.acts,'{}')),'granted',to_jsonb(coalesce(o.gr,'{}')),'denied',to_jsonb(coalesce(o.dn,'{}')),'outlets',to_jsonb(coalesce(ou.outs,'{}'))) ORDER BY u.owner DESC, p.full_name)
  FROM u LEFT JOIN profiles p ON p.id=u.user_id LEFT JOIN g ON g.user_id=u.user_id LEFT JOIN o ON o.user_id=u.user_id LEFT JOIN ou ON ou.user_id=u.user_id
  WHERE u.owner OR g.user_id IS NOT NULL OR o.user_id IS NOT NULL OR ou.user_id IS NOT NULL),'[]');
END $f$;
REVOKE ALL ON FUNCTION public.sf_perm_status(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_perm_status(uuid) TO authenticated, service_role;