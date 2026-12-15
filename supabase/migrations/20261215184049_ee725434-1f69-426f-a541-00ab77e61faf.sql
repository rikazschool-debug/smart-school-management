CREATE FUNCTION public._wf_p2_csmart_auto() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE og uuid; BEGIN
SELECT org_id INTO og FROM public.schools WHERE id=NEW.school_id;
IF coalesce(NEW.csmart_no,'')<>'' AND EXISTS(SELECT 1 FROM public.wf_connections WHERE org_id=og AND environment='demo' AND status='connected') THEN PERFORM public._wf_p2_csmart_sync(og,NEW.id); END IF; RETURN NEW; END$$;
REVOKE ALL ON FUNCTION public._wf_p2_csmart_auto() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_csmart_auto() TO service_role;
CREATE TRIGGER wf_p2_csmart_auto AFTER INSERT OR UPDATE OF csmart_no,school_id ON public.students FOR EACH ROW EXECUTE FUNCTION public._wf_p2_csmart_auto();