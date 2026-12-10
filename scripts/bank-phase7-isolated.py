"""Restore an EMPTY finance/banking logic slice to network-isolated LOCAL PostgreSQL.

Never reads credentials, connects remotely, imports original rows, or changes app config.
The input is the public type inventory, not the original data backup. Outputs stay in /tmp.
"""
import argparse
import gzip
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path
from bank_phase7_dependencies import apply_catalog_types, dependency_manifest, function_key

ROOT = Path(__file__).resolve().parents[1]
OUT = Path('/tmp/p7/isolated')
SOCKET = os.environ.get('P7_PG_SOCKET', '/tmp/p7/local-socket')
PORT = os.environ.get('P7_PG_PORT', '55437')


def statements(text):
    """Split PostgreSQL statements respecting strings, comments and dollar quotes."""
    start = i = 0
    state = None
    while i < len(text):
        if state:
            if state == "'":
                if text[i:i + 2] == "''":
                    i += 2
                    continue
                if text[i] == "'":
                    state = None
            elif state == '--':
                if text[i] == '\n':
                    state = None
            elif state == '/*':
                if text[i:i + 2] == '*/':
                    state = None
                    i += 2
                    continue
            elif text.startswith(state, i):
                i += len(state)
                state = None
                continue
        else:
            if text[i] == "'":
                state = "'"
            elif text[i:i + 2] in ('--', '/*'):
                state = text[i:i + 2]
                i += 2
                continue
            elif text[i] == '$':
                match = re.match(r'\$[A-Za-z_0-9]*\$', text[i:])
                if match:
                    state = match.group()
                    i += len(state)
                    continue
            elif text[i] == ';':
                yield text[start:i + 1].strip()
                start = i + 1
        i += 1
    if text[start:].strip():
        yield text[start:].strip()


def clean(text):
    while True:
        updated = re.sub(r'^\s*(?:--[^\n]*(?:\n|$)|/\*.*?\*/)\s*', '', text, count=1, flags=re.S)
        if updated == text:
            return text.strip()
        text = updated


def execute(text, database='p7_synthetic', strict=True):
    result = subprocess.run(['psql', '-X', '-h', SOCKET, '-p', PORT, '-U', 'nobody',
                             '-d', database, '-v', 'ON_ERROR_STOP=1', '-At'],
                            input=text, text=True, capture_output=True)
    if strict and result.returncode:
        raise RuntimeError(result.stderr[-1800:])
    return result


def restore(inventory, fullstack=False, existing=False):
    OUT.mkdir(parents=True, exist_ok=True)
    if not existing:
        execute('CREATE DATABASE p7_synthetic;', 'postgres')
    inventory_bytes = Path(inventory).read_bytes()
    if Path(inventory).suffix == '.gz':
        inventory_bytes = gzip.decompress(inventory_bytes)
    schema = json.loads(inventory_bytes)
    apply_catalog_types(schema, json.loads((ROOT / 'scripts/bank-phase7-catalog.json').read_text()))
    setup = """
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth; CREATE SCHEMA private; CREATE SCHEMA extensions; CREATE SCHEMA vault;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA public,auth,private,extensions TO authenticated,service_role;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::json->>'sub')::uuid $$;
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('request.jwt.claim.role',true),''),nullif(current_setting('request.jwt.claims',true),'')::json->>'role','authenticated') $$;
CREATE TABLE vault.decrypted_secrets(name text PRIMARY KEY,decrypted_secret text NOT NULL);
INSERT INTO vault.decrypted_secrets VALUES
 ('bank_enc_key_v1',encode(extensions.gen_random_bytes(32),'hex')),
 ('bank_hmac_key_v1',encode(extensions.gen_random_bytes(32),'hex'));
"""
    execute(setup)
    if not fullstack:
        execute('CREATE TABLE auth.users(id uuid PRIMARY KEY,email text NOT NULL);')
    sources = []
    for file in sorted((ROOT / 'supabase/migrations').glob('*.sql')):
        for stmt in statements(file.read_text()):
            sources.append((str(file.relative_to(ROOT)), clean(stmt)))
    for _, stmt in sources:
        sequence = re.match(r'create\s+sequence\s+(?:if\s+not\s+exists\s+)?public\.(\w+)', stmt, re.I)
        if sequence and sequence[1].startswith(('bank_', 'sf_')):
            execute(stmt)
    financial = lambda name: name.startswith(('sf_', 'bank_')) or name in ('banks', 'notifications', 'live_signals', 'au_events', 'api_deliveries')
    tables = {}
    functions = {}
    for path, stmt in sources:
        match = re.match(r'create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)', stmt, re.I)
        if match and financial(match[1]):
            tables.setdefault(match[1], (path, stmt))
        match = re.match(r'create\s+(?:or\s+replace\s+)?function\s+((?:public|private)\.\w+)\s*\(', stmt, re.I)
        if match:
            key = function_key(stmt)
            if key:
                functions[key] = (path, re.sub(r'^create\s+(?:or\s+replace\s+)?function', 'CREATE OR REPLACE FUNCTION', stmt, flags=re.I))
        rename = re.match(r'alter\s+function\s+((?:public|private)\.\w+)\s*\(.*?\)\s+rename\s+to\s+(\w+)', stmt, re.I | re.S)
        if rename:
            candidates = [key for key in functions if key.split('(')[0] == rename[1]]
            if len(candidates) != 1:
                continue
            old_path, old_definition = functions.pop(candidates[0])
            alias = rename[1].split('.')[0] + '.' + rename[2]
            definition = re.sub(r'(FUNCTION\s+)' + re.escape(rename[1]) + r'\s*\(', r'\g<1>' + alias + '(', old_definition, count=1, flags=re.I)
            functions[function_key(definition)] = (old_path, definition)
        # Preserve versioned permission catalogs exactly when a migration snapshots pg_get_functiondef.
        # Direct later CREATE statements for the alias must never be replaced by a self-referential copy.
        preserved = [('public._perm_base', 'private.edu_perm_base')]
        preserved += [('public.perm_catalog', match[1]) for match in re.finditer(
            r"FUNCTION\s+public\.perm_catalog\(\)['\"]\s*,\s*['\"]FUNCTION\s+((?:public|private)\.\w+)\(\)", stmt, re.I)]
        for original, alias in preserved:
            candidates = [key for key in functions if key.split('(')[0] == original]
            if 'pg_get_functiondef' in stmt and 'FUNCTION ' + alias + '(' in stmt and len(candidates) == 1:
                old_path, old_definition = functions[candidates[0]]
                definition = re.sub(r'(FUNCTION\s+)' + re.escape(original) + r'\s*\(', r'\g<1>' + alias + '(', old_definition, count=1, flags=re.I)
                functions[function_key(definition)] = (old_path, definition)
    for name, labels in schema['enums'].items():
        execute('CREATE TYPE public."' + name + '" AS ENUM (' + ','.join("'" + x.replace("'", "''") + "'" for x in labels) + ');')
    for name, table in schema['tables'].items():
        if name in tables:
            continue
        columns = [f'"{c["name"]}" {c["type"]}' + (' NOT NULL' if c['not_null'] else '') for c in table['columns']]
        if table['pk']:
            columns.append('PRIMARY KEY (' + ','.join('"' + x + '"' for x in table['pk']) + ')')
        execute(f'CREATE TABLE public."{name}" (' + ','.join(columns) + ');')
    # Table order follows original migrations; only banking/finance rows are synthesized later.
    early = [value[1] for key, value in functions.items() if key.split('(')[0] in ('public._bank_iban_ok', 'public._bank_mask', 'public._bank_norm_ref')]
    execute('SET check_function_bodies=off; SET search_path=public,extensions;\n' + '\n'.join(early))
    for path, stmt in tables.values():
        execute('SET search_path=public,extensions;\n' + stmt)
    # Reproduce all additive changes to this slice, not arbitrary unrelated migrations.
    errors = []
    for path, stmt in sources:
        match = re.match(r'alter\s+table\s+(?:only\s+)?public\.(\w+)', stmt, re.I)
        if match and match[1] in tables:
            result = execute('SET search_path=public,extensions;\n' + stmt, strict=False)
            if result.returncode:
                errors.append({'source': path, 'kind': 'alter', 'error': result.stderr[-900:]})
    # Inventory-created tables need their original foreign keys for PostgREST relationships.
    # Financial tables keep their migration-defined constraints and are not duplicated here.
    for fk in schema.get('foreign_keys', []):
        if fk['table'] in tables:
            continue
        statement = f'ALTER TABLE public."{fk["table"]}" ADD CONSTRAINT "{fk["name"]}" {fk["sql"]};'
        result = execute(statement, strict=False)
        if result.returncode:
            errors.append({'source': 'empty-schema-inventory', 'kind': 'foreign_key', 'name': fk['name'], 'error': result.stderr[-900:]})
    # Install latest functions without evaluating bodies against empty data.
    for name, (path, stmt) in functions.items():
        result = execute('SET check_function_bodies=off; SET search_path=public,private,extensions;\n' + stmt, strict=False)
        if result.returncode and (name.split('.')[-1].startswith(('_sf_', 'sf_', '_bank_', 'bank_', '_perm_', 'perm_', 'edu_perm_'))):
            errors.append({'source': path, 'kind': 'function', 'name': name, 'error': result.stderr[-900:]})
    for path, stmt in sources:
        # Restore the actual finance bank-insert gate and collection-school patch.
        if path.endswith(('20261201070037_8efacb12-2f6b-44cf-9d54-4ca6f1761812.sql',
                          '20261202140650_cbcf23b5-066b-4184-a6ba-4549f32f511e.sql')) and re.match(r'do\b', stmt, re.I):
            result = execute(stmt, strict=False)
            if result.returncode:
                errors.append({'source': path, 'kind': 'patch', 'error': result.stderr[-900:]})
    # Keep latest trigger/index/policy/grant statements for tables in the financial slice.
    recorded = {}
    for path, stmt in sources:
        dropped = re.match(r'drop\s+index\s+(?:if\s+exists\s+)?(?:public\.)?(\w+)', stmt, re.I)
        if dropped:
            recorded.pop('index:' + dropped[1], None)
        dropped = re.match(r'drop\s+trigger\s+(?:if\s+exists\s+)?(\w+)\s+on\s+public\.(\w+)', stmt, re.I)
        if dropped:
            recorded.pop('trigger:' + dropped[2] + ':' + dropped[1], None)
        match = re.match(r'create\s+(?:constraint\s+)?trigger\s+(\w+).*?on\s+public\.(\w+)', stmt, re.I | re.S)
        if match and match[2] in tables:
            recorded['trigger:' + match[2] + ':' + match[1]] = (path, stmt)
        match = re.match(r'create\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?(\w+)\s+on\s+public\.(\w+)', stmt, re.I)
        if match and match[2] in tables:
            recorded['index:' + match[1]] = (path, stmt)
    for key, (path, stmt) in recorded.items():
        result = execute('SET search_path=public,extensions;\n' + stmt, strict=False)
        if result.returncode:
            errors.append({'source': path, 'kind': key, 'error': result.stderr[-900:]})
    execute((ROOT / 'scripts/bank-phase7-fixture.sql').read_text())
    for path, stmt in sources:
        if not re.match(r'do\b', stmt, re.I):
            continue
        # Exact guarded phase-six patches, plus foundation audit/immutability/RLS loops.
        if path.endswith(('20261209093455_e1f61c47-91e0-462d-b792-cd30c1808b77.sql',
                          '20261209094048_314b8e0b-4651-4ba4-8e4d-35d104b1cfca.sql',
                          '20261209101802_7f356741-a9e7-43a3-ac6a-ba65922aeb53.sql')) or (
                path.endswith('20261209052718_4cc3c60b-10fb-46f6-9201-e25ffb87ee94.sql') and 'foreach t' in stmt.lower()):
            result = execute(stmt, strict=False)
            if result.returncode:
                errors.append({'source': path, 'kind': 'phase-six patch', 'error': result.stderr[-900:]})
    # RPC-only table access and append-only audit are not bypassed in tests.
    execute('\n'.join(f'GRANT ALL ON public.{name} TO service_role; ALTER TABLE public.{name} ENABLE ROW LEVEL SECURITY;' for name in tables))
    execute("""REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon,authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM public,anon,authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION auth.uid(),auth.role() TO authenticated,service_role;
-- Match the source catalog ACL for these existing caller-facing entry points.
GRANT EXECUTE ON FUNCTION public.perm_allows(uuid,text,text),public.sf_collect(uuid,uuid,jsonb),public.sf_transfer_submit(uuid,uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sf_transfer_decide(uuid,boolean,text),public.sf_reverse(uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sf_get(uuid,uuid),public.sf_family(text),public.sf_student_receipts(uuid),public.sf_dashboard(uuid,uuid),public.sf_report(uuid,uuid),public.sf_previous_detail(uuid,uuid,uuid),public.sf_family_previous(text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bank_txn_classify(uuid,text,text) TO authenticated;
""")
    evidence = {'scope': 'empty public typed schema and repository finance/banking logic slice',
                'originalRowsImported': 0, 'remoteConnections': 0, 'tables': len(schema['tables']),
                'financialTables': len(tables), 'sourceSha256': hashlib.sha256(Path(inventory).read_bytes()).hexdigest(),
                'errors': errors, 'financialWriteGate': 'closed until required logic and isolation checks pass'}
    (OUT / 'restore-logic.json').write_text(json.dumps(evidence, indent=2))
    (OUT / 'dependency-manifest.json').write_text(json.dumps(dependency_manifest(functions), indent=2))
    print(json.dumps({'tables': evidence['tables'], 'financialTables': len(tables), 'errors': len(errors)}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('inventory')
    parser.add_argument('--fullstack', action='store_true')
    parser.add_argument('--existing', action='store_true')
    args = parser.parse_args()
    restore(args.inventory, fullstack=args.fullstack, existing=args.existing)