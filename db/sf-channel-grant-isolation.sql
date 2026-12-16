-- Method-only grants must not create broad outlet membership. Existing memberships stay untouched.
DO $grant_scope$
DECLARE d text; old text;
BEGIN
 d:=pg_get_functiondef('public.sf_method_access_save(uuid,uuid,uuid,uuid[])'::regprocedure);
 old:='INSERT INTO sf_outlet_users(outlet_id,user_id) VALUES(_outlet,u) ON CONFLICT DO NOTHING;';
 IF strpos(d,old)=0 THEN RAISE EXCEPTION 'method_grant_writer_changed'; END IF;
 EXECUTE replace(d,old,'-- A method grant is not an all-method outlet grant.');

 d:=pg_get_functiondef('public._sf_collection_channel()'::regprocedure);
 old:='IF NOT is_org_owner(x.org_id) AND NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) THEN';
 IF strpos(d,old)=0 THEN RAISE EXCEPTION 'collection_outlet_authority_changed'; END IF;
 EXECUTE replace(d,old,'IF NOT is_org_owner(x.org_id) AND NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) AND NOT EXISTS(SELECT 1 FROM sf_method_access WHERE outlet_id=x.id AND method_id=mt AND auth.uid()=ANY(user_ids)) THEN');

 d:=pg_get_functiondef('public.sf_my_channels(uuid)'::regprocedure);
 old:='is_org_owner(org) OR a.outlet_id IS NULL OR auth.uid()=ANY(a.user_ids)';
 IF strpos(d,old)=0 THEN RAISE EXCEPTION 'collection_method_read_changed'; END IF;
 d:=replace(d,old,'is_org_owner(org) OR (a.outlet_id IS NULL AND EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=o.id AND user_id=auth.uid())) OR auth.uid()=ANY(a.user_ids)');
 old:='is_org_owner(org) OR EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=o.id AND user_id=auth.uid())';
 IF strpos(d,old)=0 THEN RAISE EXCEPTION 'collection_outlet_read_changed'; END IF;
 d:=replace(d,old,'is_org_owner(org) OR EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=o.id AND user_id=auth.uid()) OR EXISTS(SELECT 1 FROM sf_method_access WHERE outlet_id=o.id AND auth.uid()=ANY(user_ids))');
 EXECUTE d;

 d:=pg_get_functiondef('public.sf_outlet_save(uuid,jsonb)'::regprocedure);
 old:='IF NOT EXISTS(SELECT 1 FROM memberships WHERE user_id=u AND org_id=_org AND is_active) THEN RAISE EXCEPTION ''الموظف ليس عضوًا في المجموعة''; END IF;';
 IF strpos(d,old)=0 THEN RAISE EXCEPTION 'outlet_staff_writer_changed'; END IF;
 d:=replace(d,old,'IF NOT EXISTS(SELECT 1 FROM memberships WHERE user_id=u AND org_id=_org AND is_active AND role NOT IN (''student'',''guardian'') AND (school_id=(SELECT school_id FROM sf_outlets WHERE id=v) OR school_id IS NULL)) THEN RAISE EXCEPTION ''channel_staff_branch_required'' USING errcode=''42501''; END IF;');
 old:=' RETURN v;';
 IF strpos(d,old)=0 THEN RAISE EXCEPTION 'outlet_return_changed'; END IF;
 d:=replace(d,old,' IF EXISTS(SELECT 1 FROM sf_outlet_users ou WHERE ou.outlet_id=v AND NOT EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=ou.user_id AND m.org_id=_org AND m.is_active AND m.role NOT IN (''student'',''guardian'') AND (m.school_id=(SELECT school_id FROM sf_outlets WHERE id=v) OR m.school_id IS NULL))) OR EXISTS(SELECT 1 FROM sf_method_access a CROSS JOIN LATERAL unnest(a.user_ids) assigned(user_id) WHERE a.outlet_id=v AND NOT EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=assigned.user_id AND m.org_id=_org AND m.is_active AND m.role NOT IN (''student'',''guardian'') AND (m.school_id=(SELECT school_id FROM sf_outlets WHERE id=v) OR m.school_id IS NULL))) THEN RAISE EXCEPTION ''channel_staff_branch_required'' USING errcode=''42501''; END IF;
 RETURN v;');
 EXECUTE d;
END $grant_scope$;