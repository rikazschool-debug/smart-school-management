create policy pg_gateway_server on public.pg_gateways for all to service_role using(true) with check(true);
create policy pg_school_server on public.pg_school_gateways for all to service_role using(true) with check(true);
create policy pg_request_server on public.pg_requests for all to service_role using(true) with check(true);
create policy pg_event_server on public.pg_events for all to service_role using(true) with check(true);
create index pg_gateways_org on pg_gateways(org_id);
create index pg_school_gateway on pg_school_gateways(gateway_id);
create index pg_school_org on pg_school_gateways(org_id);
create index pg_requests_org on pg_requests(org_id);
create index pg_requests_school on pg_requests(school_id);
create index pg_requests_student on pg_requests(student_id);
create index pg_requests_obligation on pg_requests(obligation_id);
create index pg_requests_collection on pg_requests(collection_id);
create index pg_events_org on pg_events(org_id);
create index pg_events_gateway on pg_events(gateway_id);
create index pg_events_request on pg_events(request_id);
create function public._pg_config_guard() returns trigger language plpgsql security definer set search_path=public as $$begin
if new.config is distinct from old.config or new.credential_cipher is distinct from old.credential_cipher then
if exists(select 1 from pg_requests where gateway_id=old.id and status='pending') or exists(select 1 from pg_school_gateways where gateway_id=old.id) then raise exception 'عطّل البوابة وأنهِ طلباتها المعلّقة قبل تعديل إعداداتها';end if;end if;return new;end$$;
revoke all on function public._pg_config_guard() from public,anon,authenticated;grant execute on function public._pg_config_guard() to service_role;
create trigger pg_config_guard before update on pg_gateways for each row execute function _pg_config_guard();
comment on function public.pg_list(uuid) is 'Intentional authenticated SECURITY DEFINER owner-only safe projection; no credential ciphertext.';
comment on function public.pg_school_set(uuid,uuid,uuid[],uuid[]) is 'Intentional authenticated SECURITY DEFINER owner-only school activation after verified tests.';
comment on function public.pg_begin(uuid,uuid,numeric,uuid) is 'Intentional authenticated SECURITY DEFINER guardian-only actual-obligation intent; never confirms collection.';
comment on function public.pg_request_get(uuid) is 'Intentional authenticated SECURITY DEFINER own linked guardian or org owner only.';