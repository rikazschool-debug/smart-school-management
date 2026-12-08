-- These tables are RPC-only. Managed default grants may otherwise give
-- authenticated callers TRUNCATE/REFERENCES/TRIGGER, which RLS cannot replace.
-- Retain the original service_role grants, policies, RPCs and every saved row.
revoke all privileges on table
  public.cr_campaigns,
  public.cr_responses,
  public.cr_events
from public, anon, authenticated;
