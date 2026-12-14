DO $d$ DECLARE s text; BEGIN
 s := pg_get_functiondef('public.wf_prior_decide(uuid,uuid,text,text,text,text)'::regprocedure);
 s := replace(s, 'sf_channel_log(org_id,action,details,actor)', 'sf_channel_log(org_id,action,data,actor)');
 EXECUTE s; END $d$;
CREATE INDEX IF NOT EXISTS wf_prior_reviews_org_idx ON public.wf_prior_reviews(org_id);