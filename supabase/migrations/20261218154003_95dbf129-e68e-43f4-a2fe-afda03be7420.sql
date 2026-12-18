CREATE OR REPLACE FUNCTION public.wf_overview(_org uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cs jsonb;
begin
  perform public._wf_guard(_org,auth.uid(),'view');
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'name',c.name,'environment',c.environment,'auth_method',c.auth_method,'status',c.status,
    'wafeq_organization_id',c.wafeq_organization_id,'wafeq_organization_name',c.wafeq_organization_name,
    'oauth_client_id',case when public._wf_owner(_org,auth.uid()) then c.oauth_client_id end,
    'credentials_saved',c.api_key_cipher is not null or c.oauth_access_cipher is not null,
    'webhook_saved',c.webhook_cipher is not null,'revision',c.revision,
    'financial_posting_enabled',c.financial_posting_enabled,
    'sync_enabled',c.sync_enabled,'last_test_at',c.last_test_at,'last_test_ok',c.last_test_ok,
    'last_sync_at',c.last_sync_at,'last_sync_ok',c.last_sync_ok,'archived_at',c.archived_at,
    'archive_reason',case when public._wf_owner(_org,auth.uid()) then c.archive_reason end,
    'can_delete',case when public._wf_owner(_org,auth.uid()) then public._wf_connection_deletable(c.id) else false end
  ) order by c.created_at),'[]') into cs from public.wf_connections c where c.org_id=_org;
  return jsonb_build_object(
    'connections',cs,
    'schools',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'kind',s.kind)) from public.schools s where public._wf_school_allowed(_org,auth.uid(),s.id,'view')),'[]'),
    'counts',jsonb_build_object('operations',(select count(*) from public.wf_operations x join public.wf_connections c on c.id=x.connection_id where c.org_id=_org and (public._wf_owner(_org,auth.uid()) or x.school_id in(select school_id from public._wf_read_schools(_org,auth.uid(),'view'))))),
    'sf_mode',coalesce((select mode from public.sf_settings where org_id=_org),'disabled'),
    'worker',jsonb_build_object(
      'enabled',exists(select 1 from public.wf_connections c where c.org_id=_org and c.financial_posting_enabled and c.status='connected' and c.environment='demo'),
      'processed',(select count(*) from public.wf_operations x join public.wf_connections c on c.id=x.connection_id where c.org_id=_org and x.state='succeeded' and (public._wf_owner(_org,auth.uid()) or x.school_id in(select school_id from public._wf_read_schools(_org,auth.uid(),'view'))))
    )
  );
end
$function$;