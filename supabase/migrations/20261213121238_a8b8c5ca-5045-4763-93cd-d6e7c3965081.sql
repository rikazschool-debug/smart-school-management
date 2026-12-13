REVOKE ALL ON public.ie_algorithm_lifecycle,public.ie_algorithm_controls FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.ie_algorithm_lifecycle,public.ie_algorithm_controls TO service_role;