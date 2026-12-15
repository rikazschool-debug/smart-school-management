REVOKE ALL ON public.wf_phase2_simulations,public.wf_phase2_supplier_links FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.wf_phase2_simulations,public.wf_phase2_supplier_links TO service_role;