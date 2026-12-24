-- Audit identifiers are generated internally. Keep the logger and service grants intact.
REVOKE ALL PRIVILEGES ON SEQUENCE public.sanad_audit_id_seq FROM PUBLIC, anon, authenticated;
