DO $patch$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public._ie_run_execute_core(uuid)'::regprocedure) INTO definition;
 IF position($old$SELECT regr_slope(v::text::double precision,i::double precision),regr_intercept(v::text::double precision,i::double precision) INTO slope,intercept FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i) WHERE i<=train;
last_value:=(r.inputs->'series'->>(train-1))::double precision;
SELECT avg(abs(v::text::double precision-(slope*i+intercept))),avg(abs(v::text::double precision-last_value)) INTO mae,bmae FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i) WHERE i>train;
SELECT regr_slope(v::text::double precision,i::double precision),regr_intercept(v::text::double precision,i::double precision) INTO slope,intercept FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i);$old$ IN definition)=0 THEN RAISE EXCEPTION 'intelligence core baseline mismatch'; END IF;
 definition:=replace(definition,$old$SELECT regr_slope(v::text::double precision,i::double precision),regr_intercept(v::text::double precision,i::double precision) INTO slope,intercept FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i) WHERE i<=train;
last_value:=(r.inputs->'series'->>(train-1))::double precision;
SELECT avg(abs(v::text::double precision-(slope*i+intercept))),avg(abs(v::text::double precision-last_value)) INTO mae,bmae FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i) WHERE i>train;
SELECT regr_slope(v::text::double precision,i::double precision),regr_intercept(v::text::double precision,i::double precision) INTO slope,intercept FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY x(v,i);$old$,$new$WITH values_once AS MATERIALIZED (
 SELECT v::text::double precision AS y,i::double precision AS x FROM jsonb_array_elements(r.inputs->'series') WITH ORDINALITY a(v,i)
), fits AS (
 SELECT regr_slope(y,x) FILTER(WHERE x<=train) AS ts,regr_intercept(y,x) FILTER(WHERE x<=train) AS ti,
 regr_slope(y,x) AS fs,regr_intercept(y,x) AS fi,max(y) FILTER(WHERE x=train) AS lv FROM values_once
)
SELECT fs,fi,lv,(SELECT avg(abs(y-(ts*x+ti))) FROM values_once WHERE x>train),
 (SELECT avg(abs(y-lv)) FROM values_once WHERE x>train)
 INTO slope,intercept,last_value,mae,bmae FROM fits;$new$);
 IF position('RETURN to_jsonb(r); END' IN definition)=0 THEN RAISE EXCEPTION 'intelligence return baseline mismatch'; END IF;
 definition:=replace(definition,'RETURN to_jsonb(r); END','r.inputs:=NULL; RETURN to_jsonb(r); END');
 EXECUTE definition;
END $patch$;
CREATE INDEX ie_runs_org_daily_budget ON public.ie_runs(org_id,created_at) INCLUDE(resource_units);
CREATE INDEX ie_runs_org_pending_budget ON public.ie_runs(org_id,created_at) WHERE state='pending';