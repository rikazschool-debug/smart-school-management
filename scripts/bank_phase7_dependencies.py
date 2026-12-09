"""Signature-aware repository restoration helpers; no credentials or network access."""
import re


def function_key(statement):
    match = re.match(r'create\s+(?:or\s+replace\s+)?function\s+((?:public|private)\.\w+)\s*\(', statement, re.I)
    if not match:
        return None
    start = match.end()
    depth = 1
    index = start
    quote = False
    while index < len(statement) and depth:
        char = statement[index]
        if char == "'":
            quote = not quote
        if not quote:
            depth += (char == '(') - (char == ')')
        index += 1
    if depth:
        raise ValueError('Unclosed function arguments')
    arguments = statement[start:index - 1]
    # Defaults do not define overload identity. Type expressions in this repository
    # are scalar/array types, and default expressions have no comma-separated calls.
    types = []
    for argument in arguments.split(','):
        argument = re.split(r'\s+default\s+|\s*=\s*', argument.strip(), maxsplit=1, flags=re.I)[0]
        words = argument.split()
        if words and words[0].lower() in ('out', 'inout', 'in', 'variadic'):
            mode = words.pop(0).lower()
            if mode == 'out':
                continue
        if len(words) > 1 and words[0].startswith('_'):
            words.pop(0)
        types.append(' '.join(words).lower().replace('public.', ''))
    return match[1].lower() + '(' + ','.join(types) + ')'


def apply_catalog_types(schema, catalog):
    for column in catalog['columns']:
        table = schema['tables'].get(column['table_name'])
        if table is None:
            raise ValueError('Catalog table absent from inventory: ' + column['table_name'])
        found = next((c for c in table['columns'] if c['name'] == column['column_name']), None)
        if found is None:
            raise ValueError('Catalog column absent from inventory: ' + column['column_name'])
        found['type'] = column['sql_type']
    return schema


def dependency_manifest(functions):
    names = {key.split('(')[0] for key in functions}
    result = []
    for signature, (source, definition) in sorted(functions.items()):
        if not signature.split('.')[-1].startswith(('_sf_', 'sf_', '_bank_', 'bank_', '_perm_', 'perm_', 'edu_perm_')):
            continue
        calls = set(re.findall(r'\b((?:public\.|private\.)?[A-Za-z_]\w*)\s*\(', definition))
        dependencies = sorted({call if '.' in call else 'public.' + call for call in calls} & names)
        result.append({'signature': signature, 'source': source, 'dependencies': dependencies,
                       'securityDefiner': bool(re.search(r'security\s+definer', definition, re.I))})
    return result