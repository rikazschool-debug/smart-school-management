-- Preserve all existing validation; only the approved independent review actions are added.
ALTER FUNCTION public._perm_valid(text,text,text) RENAME TO _wf_perm_valid_before_document_review;
CREATE FUNCTION public._perm_valid(_section text,_action text,_scope text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE
  WHEN _section='wafeq' AND _action='branch_propose' THEN _scope IS NULL OR _scope IN('branch','org')
  WHEN _section='wafeq' AND _action='branch_approve' THEN _scope IS NULL OR _scope='org'
  ELSE public._wf_perm_valid_before_document_review(_section,_action,_scope)
 END
$$;
REVOKE ALL ON FUNCTION public._wf_perm_valid_before_document_review(text,text,text),public._perm_valid(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_perm_valid_before_document_review(text,text,text),public._perm_valid(text,text,text) TO service_role;