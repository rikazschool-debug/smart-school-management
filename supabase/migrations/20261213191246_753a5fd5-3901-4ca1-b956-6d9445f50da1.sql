create policy wf_sync_queue_no_client on public.wf_sync_queue for all to authenticated using(false) with check(false);
create index wf_sync_queue_org on public.wf_sync_queue(org_id,last_success_at);