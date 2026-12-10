begin;
-- This test backend has default authenticated privileges. RLS alone does not block TRUNCATE/REFERENCES/TRIGGER.
revoke all on table public.bank_sync_schedules,public.bank_sync_jobs,public.bank_sync_events,public.bank_sync_alerts,public.bank_sync_mock_fixtures from public,anon,authenticated;
revoke all on sequence public.bank_sync_events_id_seq,public.bank_sync_alerts_id_seq from public,anon,authenticated;
commit;
