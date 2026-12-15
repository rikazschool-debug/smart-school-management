CREATE TABLE public.site_texts (key text PRIMARY KEY, value text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.site_texts TO anon, authenticated;
GRANT ALL ON public.site_texts TO service_role;
ALTER TABLE public.site_texts ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_texts_public_read ON public.site_texts FOR SELECT TO anon, authenticated USING (true);
CREATE FUNCTION public.site_texts_touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER site_texts_updated_at BEFORE UPDATE ON public.site_texts FOR EACH ROW EXECUTE FUNCTION public.site_texts_touch_updated_at();
INSERT INTO public.site_texts(key,value) VALUES ('text_edit_test','hello');