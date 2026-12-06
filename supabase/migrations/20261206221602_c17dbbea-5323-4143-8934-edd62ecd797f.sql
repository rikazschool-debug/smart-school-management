alter function public.cr_transport_confirm(uuid,integer,uuid,integer) rename to _cr_transport_confirm_checked;
revoke all on function public._cr_transport_confirm_checked(uuid,integer,uuid,integer) from public,anon,authenticated;
grant execute on function public._cr_transport_confirm_checked(uuid,integer,uuid,integer) to service_role;
create function public.cr_transport_confirm(_response uuid,_rev integer,_bus uuid,_term integer) returns void language plpgsql security definer set search_path=public as $$ begin
if exists(select 1 from cr_responses where id=_response and transport_decision='rejected') then raise exception 'طلب المواصلات مرفوض'; end if;
perform _cr_transport_confirm_checked(_response,_rev,_bus,_term); end $$;
revoke all on function public.cr_transport_confirm(uuid,integer,uuid,integer) from public,anon;
grant execute on function public.cr_transport_confirm(uuid,integer,uuid,integer) to authenticated,service_role;