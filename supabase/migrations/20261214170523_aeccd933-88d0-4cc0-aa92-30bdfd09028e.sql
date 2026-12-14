CREATE OR REPLACE FUNCTION public.sf_perm_status(_org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 PERFORM _sf_channel_owner(_org);
 RETURN coalesce((
  WITH acts(section, action) AS (VALUES ('student_finance','view'),('student_finance','collect'),('student_finance','discount'),('student_finance','transport'),('student_finance','export'),('student_finance','approve'),('wafeq','view')),
  u AS (SELECT m.user_id, bool_or(m.role::text='org_owner') owner FROM memberships m WHERE m.org_id=_org AND m.is_active AND m.role::text NOT IN ('student','guardian') GROUP BY m.user_id),
  sc AS (SELECT id, name FROM schools WHERE org_id=_org AND is_active),
  cell AS (SELECT u.user_id, sc.id school_id, sc.name school, a.section, a.action,
      coalesce(_perm_base(sc.id,u.user_id,a.section,a.action),false) base,
      coalesce(_perm_granted(sc.id,u.user_id,a.section,a.action),false) granted,
      coalesce(_perm_denied(_org,u.user_id,a.section,a.action),false) denied,
      u.owner OR coalesce(_perm_allows_user(sc.id,u.user_id,a.section,a.action),false) effective
    FROM u CROSS JOIN sc CROSS JOIN acts a),
  per AS (SELECT user_id, jsonb_agg(jsonb_build_object('school',school,'section',section,'action',action,'base',base,'granted',granted,'denied',denied,'effective',effective) ORDER BY school, section, action)
            FILTER (WHERE base OR granted OR denied OR effective) cells FROM cell GROUP BY user_id),
  ou AS (SELECT x.user_id, array_agg(DISTINCT s.name) outs FROM sf_outlet_users x JOIN sf_outlets s ON s.id=x.outlet_id WHERE s.org_id=_org AND s.active GROUP BY x.user_id)
  SELECT jsonb_agg(jsonb_build_object('user_id',u.user_id,'name',coalesce(p.full_name,p.email,'—'),'owner',u.owner,'cells',coalesce(per.cells,'[]'),'outlets',to_jsonb(coalesce(ou.outs,'{}'))) ORDER BY u.owner DESC, p.full_name)
  FROM u LEFT JOIN profiles p ON p.id=u.user_id LEFT JOIN per ON per.user_id=u.user_id LEFT JOIN ou ON ou.user_id=u.user_id
  WHERE u.owner OR per.cells IS NOT NULL OR ou.user_id IS NOT NULL),'[]');
END $f$;