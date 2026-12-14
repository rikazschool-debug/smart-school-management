ALTER FUNCTION public._sf_extra_fee_id(text) SET search_path TO 'public';
REVOKE ALL ON FUNCTION public._sf_year_closed(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sf_year_closed(uuid) TO service_role;