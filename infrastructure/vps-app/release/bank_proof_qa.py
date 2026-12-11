"""Proofless/late-proof SQL acceptance using only the registered isolated fixture.

Attachment metadata is synthetic. This does not claim browser or Storage upload acceptance.
"""
import json,uuid

def verify(f,fixture):
    checks=[]
    def check(name,ok):
        assert ok,name
        checks.append({'name':name,'passed':True})
    def refuse(name,sql,user):
        before=f.counts()
        f.run(sql,user=user,fail=True)
        check(name,before==f.counts())
    tx=str(uuid.uuid4())
    _,_,_,children=fixture(10000,3)
    for child,amount in zip(children,(5000,3000,2000)):
        child['allocations'][0]['amount']=amount
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}';INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status)VALUES('{tx}','{f.ACCOUNT}','in','mock','SAR','NO-PROOF-{tx}','NO-PROOF-{tx}',10000,'2026-12-10','confirmed');")
    selected=[c['student_id']for c in children]
    arr='ARRAY['+','.join(f.lit(s)for s in selected)+']::uuid[]'
    call=f"SELECT bank_finance_prepare('{tx}',{arr},'isolated proofless allocation');"
    refuse('guardian_cannot_prepare',call,f.GUARDIAN)
    before=f.counts();mid=f.run(call,user=f.ACCOUNTANT)
    check('preparation_posts_no_finance',before==f.counts())
    check('preparation_creates_no_claim',f.scalar(f"SELECT claim_id FROM bank_transaction_matches WHERE id='{mid}'")['claim_id']is None)
    detail=json.loads(f.run(f"SELECT bank_finance_detail('{mid}');",user=f.ACCOUNTANT))
    check('three_selected_students',len(detail['students'])==3)
    key=str(uuid.uuid4());payload={'revision':detail['revision'],'students':children}
    approval=f.approve(mid,key,payload)
    result=json.loads(f.run(approval,user=f.ACCOUNTANT));after=f.counts()
    check('approval_uses_existing_collection_engine',result['linked_amount']==10000 and after['collections']-before['collections']==3)
    check('one_group_three_receipts',after['groups']-before['groups']==1 and after['receipts']-before['receipts']==3)
    check('exact_approval_replay',json.loads(f.run(approval,user=f.ACCOUNTANT))==result and f.counts()==after)
    refuse('second_preparation_refused',call,f.ACCOUNTANT)
    claim=str(uuid.uuid4())
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}';SET rikaz.bank_action='claim_submit';INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,amount,transfer_date,request_key,status,claim_no)VALUES('{claim}','{f.PARENT}','{f.SCHOOL}','{f.ACCOUNT}',5000,'2026-12-10',gen_random_uuid(),'pending_financial','LATE-{claim[:8]}');INSERT INTO bank_transfer_claim_students(claim_id,student_id,amount)VALUES('{claim}','{selected[0]}',5000);")
    f.run(f"SET request.jwt.claim.sub='{f.OWNER}';INSERT INTO bank_transfer_claim_attachments(claim_id,org_id,school_id,version,storage_path,file_name,mime,size,sha256)VALUES('{claim}','{f.ORG}','{f.SCHOOL}',1,'synthetic/{claim}/proof.png','proof.png','image/png',1,repeat('a',64));")
    key2=str(uuid.uuid4());attach=f"SELECT bank_claim_attach('{tx}','{claim}','{key2}');"
    before_attach=f.counts();attached=json.loads(f.run(attach,user=f.ACCOUNTANT))
    check('late_proof_posts_no_second_payment',attached['amount']==5000 and attached['new_amount']==0 and len(attached['collections'])==1 and before_attach==f.counts())
    check('late_proof_replay',json.loads(f.run(attach,user=f.ACCOUNTANT))==attached and before_attach==f.counts())
    refuse('changed_idempotency_payload_refused',f"SELECT bank_claim_attach('{tx}',gen_random_uuid(),'{key2}');",f.ACCOUNTANT)
    refuse('guardian_cannot_use_accountant_attach',attach,f.GUARDIAN)
    family=json.loads(f.run(f"SELECT bank_family_collection_summary('{claim}');",user=f.GUARDIAN))
    check('family_receives_only_entitled_amount',len(family['groups'])==1 and family['groups'][0]['total']==5000 and len(family['receipts'])==1)
    refuse('other_family_cannot_read',f"SELECT bank_family_collection_summary('{claim}');",'71000000-0000-0000-0000-000000000006')
    return {'suite':'proofless_late_proof','checks':len(checks),'passed':True,'attachmentMetadataOnly':True,'browserUploadTested':False,'results':checks}
