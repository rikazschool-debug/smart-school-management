CREATE OR REPLACE FUNCTION public.sf_channel_report(_org uuid, _from date, _to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 PERFORM _sf_channel_owner(_org);
 RETURN jsonb_build_object(
  'collections', coalesce((SELECT jsonb_agg(x ORDER BY x->>'outlet', x->>'method') FROM (
     SELECT jsonb_build_object('outlet',coalesce(o.name,'بدون منفذ'),'method',coalesce(pm.name,c.method),'collector',coalesce(p.full_name,'—'),
       'count',count(*),'amount',sum(c.amount)) x
     FROM sf_collections c LEFT JOIN sf_outlets o ON o.id=c.outlet_id LEFT JOIN sf_pay_methods pm ON pm.id=c.method_id LEFT JOIN profiles p ON p.id=c.collector_id
     WHERE c.org_id=_org AND c.status<>'reversed' AND c.paid_at::date BETWEEN _from AND _to
     GROUP BY o.name, coalesce(pm.name,c.method), p.full_name) t),'[]'),
  'boxes', coalesce((SELECT jsonb_agg(jsonb_build_object('outlet',o.name,'opened_at',b.opened_at,'status',b.status,'expected',b.expected,'counted',b.counted,'difference',b.difference) ORDER BY b.opened_at)
     FROM sf_box_sessions b JOIN sf_outlets o ON o.id=b.outlet_id WHERE b.org_id=_org AND b.opened_at::date BETWEEN _from AND _to),'[]'),
  'pos', coalesce((SELECT jsonb_agg(jsonb_build_object('outlet',o.name,'day',s.day,'gross',s.gross,'fee',s.fee,'fee_vat',s.fee_vat,'net',s.net,
       'matched',EXISTS(SELECT 1 FROM sf_deposit_matches m WHERE m.kind='pos' AND m.source_id=s.id AND m.status='matched')) ORDER BY s.day)
     FROM sf_pos_settlements s JOIN sf_outlets o ON o.id=s.outlet_id WHERE s.org_id=_org AND s.day BETWEEN _from AND _to),'[]'));
END $f$;
REVOKE ALL ON FUNCTION public.sf_channel_report(uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_channel_report(uuid,date,date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.sf_post_gate(_collection uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE c sf_collections; v_iss jsonb;
BEGIN
 SELECT * INTO c FROM sf_collections WHERE id=_collection;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'issues',jsonb_build_array('collection_missing')); END IF;
 IF c.outlet_id IS NULL THEN RETURN jsonb_build_object('ok',false,'issues',jsonb_build_array('outlet_missing')); END IF;
 SELECT o->'issues' INTO v_iss FROM jsonb_array_elements((SELECT sf_outlet_readiness(c.org_id))->'outlets') o WHERE (o->>'id')::uuid=c.outlet_id;
 RETURN jsonb_build_object('ok', coalesce(jsonb_array_length(v_iss),1)=0, 'issues', coalesce(v_iss,jsonb_build_array('outlet_inactive')));
END $f$;
REVOKE ALL ON FUNCTION public.sf_post_gate(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sf_post_gate(uuid) TO service_role;