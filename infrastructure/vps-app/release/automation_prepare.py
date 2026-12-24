"""Prepare the missing central schedule inactive; never execute it or touch old jobs."""
import re
from policy import ReleaseError

NAME='rikaz-automation'

def prepare_inactive_automation(db,expected_identity):
    if db.identity()!=expected_identity:raise ReleaseError('automation_target_identity_changed')
    def jobs():
        return db.json("SELECT coalesce(jsonb_agg(to_jsonb(j)ORDER BY jobid),'[]')FROM cron.job j")
    before=jobs();existing=[j for j in before if j.get('jobname')==NAME]
    if len(existing)>1:raise ReleaseError('automation_job_identity_conflict')
    if existing:
        row=existing[0]
        if row['schedule']!='* * * * *'or not re.fullmatch(r'\s*select\s+(?:public\.)?automation_tick\(\s*(?:[0-9]{1,3})?\s*\)\s*;?\s*',row['command'],re.I):raise ReleaseError('existing_automation_schedule_requires_review')
        return {'prepared':True,'created':False,'active':row['active'],'existing_jobs_unchanged':True,'jobs_executed':0}
    db.sql("""BEGIN;SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='10s';
LOCK TABLE cron.job IN SHARE ROW EXCLUSIVE MODE;
DO $guard$ BEGIN
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='rikaz-automation') THEN RAISE EXCEPTION 'automation schedule changed';END IF;
 IF to_regprocedure('public.automation_tick(integer)')IS NULL THEN RAISE EXCEPTION 'automation function missing';END IF;
END $guard$;
SELECT cron.schedule('rikaz-automation','* * * * *','SELECT public.automation_tick(200);');
UPDATE cron.job SET active=false WHERE jobname='rikaz-automation';COMMIT;""")
    after=jobs();added=[j for j in after if j.get('jobname')==NAME]
    if len(added)!=1 or added[0]['active']is not False or [j for j in after if j.get('jobname')!=NAME]!=before:raise ReleaseError('automation_preparation_verification_failed')
    return {'prepared':True,'created':True,'active':False,'existing_jobs_unchanged':True,'jobs_executed':0,'activation_requires_separate_cutover_review':True}
