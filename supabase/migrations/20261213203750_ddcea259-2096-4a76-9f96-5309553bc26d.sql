create index wf_supplier_contact_lookup on public.wf_operations(connection_id,school_id,(source_snapshot->>'supplier_id')) where source_type='pc_expenses' and operation='contact.create';
do $$declare d text; begin d:=pg_get_functiondef('public._wf_stage_journey(uuid,uuid,uuid,jsonb,uuid)'::regprocedure); d:=replace(d,$q$plan_hash text; begin$q$,$q$plan_hash text; src jsonb; reused jsonb:='{}'; begin$q$);
 d:=replace(d,$q$plan_hash:=encode(extensions.digest(n::text,'sha256'),'hex');$q$,$q$if n->>'source_type'='pc_expenses' and n->>'operation'='contact.create' then
  src:=_wf_source(_org,'pc_expenses',(n->>'source_id')::uuid);
  if encode(extensions.digest(src::text,'sha256'),'hex') is distinct from n->>'source_hash' or n->'mapping' is distinct from _wf_snapshot(_connection,src) or not _wf_school_allowed(_org,_actor,(src->>'school_id')::uuid,'view') then raise exception 'supplier_source_changed'; end if;
  if nullif(src->>'supplier_id','') is not null then
   if (select count(*) from wf_operations x where x.connection_id=_connection and x.school_id=(src->>'school_id')::uuid and x.operation='contact.create' and x.source_type='pc_expenses' and x.source_snapshot->>'supplier_id'=src->>'supplier_id')>1 then raise exception 'supplier_contact_ambiguous'; end if;
   select * into o from wf_operations x where x.connection_id=_connection and x.school_id=(src->>'school_id')::uuid and x.operation='contact.create' and x.source_type='pc_expenses' and x.source_snapshot->>'supplier_id'=src->>'supplier_id';
   if o.id is not null then
    if o.request_payload->>'name' is distinct from n->'request'->>'name' then raise exception 'supplier_contact_metadata_changed'; end if;
    ids:=ids||jsonb_build_object(n->>'key',o.id);reused:=reused||jsonb_build_object(n->>'key',true);continue;
   end if;
  end if;
 end if;
 plan_hash:=encode(extensions.digest(n::text,'sha256'),'hex');$q$);
 d:=replace(d,$q$v:=(ids->>(n->>'key'))::uuid; select * into o$q$,$q$if reused ? (n->>'key') then continue; end if;
  v:=(ids->>(n->>'key'))::uuid; select * into o$q$); execute d; end$$;