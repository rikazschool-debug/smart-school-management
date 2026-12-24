"""Actual pg_cron preparation/identity/idempotency proof in an offline empty replay."""
import argparse,json,pathlib,subprocess
from qa import Sandbox,bootstrap_roles
from automation_prepare import prepare_inactive_automation
from policy import ReleaseError

def verify(box):
    db=box.db;expected=db.identity();before=db.json("SELECT coalesce(jsonb_agg(to_jsonb(j)ORDER BY jobid),'[]')FROM cron.job j")
    result=prepare_inactive_automation(db,expected);assert result['active']is False
    assert prepare_inactive_automation(db,expected)['created']is False
    try:prepare_inactive_automation(db,{**expected,'database':'wrong-target'})
    except ReleaseError as exc:assert str(exc)=='automation_target_identity_changed'
    else:raise RuntimeError('wrong_target_not_refused')
    after=db.json("SELECT coalesce(jsonb_agg(to_jsonb(j)ORDER BY jobid),'[]')FROM cron.job j")
    assert [j for j in after if j.get('jobname')!='rikaz-automation']==[j for j in before if j.get('jobname')!='rikaz-automation']
    return {**result,'passed':True,'repeated_without_duplicate':True,'wrong_target_refused':True,'cron_executor':db.json("SELECT jsonb_build_object('active',current_setting('cron.launch_active_jobs'))")['active'],'original_database_changed':False}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--root',type=pathlib.Path,required=True);p.add_argument('--archive',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
    with Sandbox(a.root.resolve())as box:
        bootstrap_roles(box,a.root.resolve());box.db.sql('ALTER DATABASE postgres OWNER TO postgres;')
        proc=subprocess.run(['docker','exec','-i',box.name,'pg_restore','-h','/tmp','-U','qa_root','-d','postgres','--exit-on-error'],input=a.archive.read_bytes(),capture_output=True,timeout=180)
        if proc.returncode:raise RuntimeError('isolated_schedule_restore_failed')
        r=verify(box)
    a.output.write_text(json.dumps(r));print(json.dumps(r))
