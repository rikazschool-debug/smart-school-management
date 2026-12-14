CREATE OR REPLACE FUNCTION public._sf_reversal_payload(_collection uuid, _connection uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c record; p jsonb;
BEGIN
 SELECT * INTO c FROM sf_collections WHERE id=_collection;
 IF c.id IS NULL THEN RETURN jsonb_build_object('ok',false,'issues','["collection_missing"]'); END IF;
 IF c.status<>'reversed' THEN RETURN jsonb_build_object('ok',false,'issues','["collection_not_reversed"]'); END IF;
 p := _sf_post_payload(_collection,_connection);
 RETURN jsonb_build_object('ok',(p->>'ok')::boolean,'issues',p->'issues',
  'credit_note',jsonb_build_object('contact',p#>>'{invoice,contact}','original_reference',c.id,'notes',p#>>'{invoice,notes}',
     'lines',p#>'{invoice,lines}','tax','same_rates_as_original'),
  'opening_restore',p->'opening_settlement',
  'refund',jsonb_build_object('contact',p#>>'{payment,contact}','amount',c.amount,'account',p#>>'{payment,account}'),
  'commission','not_reversed_by_pos_provider');
END $function$;
REVOKE ALL ON FUNCTION public._sf_reversal_payload(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sf_reversal_payload(uuid,uuid) TO service_role;