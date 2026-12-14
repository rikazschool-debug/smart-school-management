CREATE TABLE public.sf_channel_log(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES public.organizations(id),
 action text NOT NULL, subject_id uuid, data jsonb, actor uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX sf_channel_log_org_idx ON public.sf_channel_log(org_id, created_at DESC);
GRANT ALL ON public.sf_channel_log TO service_role;
ALTER TABLE public.sf_channel_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.sf_channels_set_enforced(_org uuid, _on boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM _sf_channel_owner(_org);
 INSERT INTO sf_channel_settings(org_id,enforced,updated_by) VALUES(_org,_on,auth.uid()) ON CONFLICT(org_id) DO UPDATE SET enforced=excluded.enforced, updated_at=now(), updated_by=auth.uid();
 INSERT INTO sf_channel_log(org_id,action,data,actor) VALUES(_org,'enforced',jsonb_build_object('enforced',_on),auth.uid());
END $$;

-- Audit every method/outlet write and deletion.
CREATE OR REPLACE FUNCTION public._sf_channel_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record := coalesce(new, old);
BEGIN
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) VALUES(r.org_id, tg_table_name||'.'||lower(tg_op), r.id,
  CASE WHEN tg_op='DELETE' THEN to_jsonb(old) ELSE to_jsonb(new) END, auth.uid());
 RETURN NULL;
END $$;
CREATE TRIGGER sf_pay_methods_audit AFTER INSERT OR UPDATE OR DELETE ON public.sf_pay_methods FOR EACH ROW EXECUTE FUNCTION public._sf_channel_audit();
CREATE TRIGGER sf_outlets_audit AFTER INSERT OR UPDATE OR DELETE ON public.sf_outlets FOR EACH ROW EXECUTE FUNCTION public._sf_channel_audit();
REVOKE ALL ON FUNCTION public._sf_channel_audit() FROM PUBLIC, anon, authenticated;

-- Outlet staff/method links are logged on the outlet itself.
CREATE OR REPLACE FUNCTION public._sf_outlet_link_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record := coalesce(new, old);
BEGIN
 INSERT INTO sf_channel_log(org_id,action,subject_id,data,actor) SELECT o.org_id, tg_table_name||'.'||lower(tg_op), r.outlet_id, to_jsonb(r), auth.uid() FROM sf_outlets o WHERE o.id=r.outlet_id;
 RETURN NULL;
END $$;
CREATE TRIGGER sf_outlet_users_audit AFTER INSERT OR DELETE ON public.sf_outlet_users FOR EACH ROW EXECUTE FUNCTION public._sf_outlet_link_audit();
CREATE TRIGGER sf_outlet_methods_audit AFTER INSERT OR DELETE ON public.sf_outlet_methods FOR EACH ROW EXECUTE FUNCTION public._sf_outlet_link_audit();
REVOKE ALL ON FUNCTION public._sf_outlet_link_audit() FROM PUBLIC, anon, authenticated;