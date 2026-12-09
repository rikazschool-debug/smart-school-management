"""Signature-aware repository restoration helpers; no credentials or network access."""
import re


def split_arguments(arguments):
    """Split arguments without losing commas in defaults or numeric typmods."""
    parts = []
    start = depth = index = 0
    quote = None
    while index < len(arguments):
        char = arguments[index]
        if quote:
            if char == quote:
                if index + 1 < len(arguments) and arguments[index + 1] == quote:
                    index += 2
                    continue
                quote = None
        elif char in ("'", '"'):
            quote = char
        elif char in '([':
            depth += 1
        elif char in ')]':
            depth -= 1
        elif char == ',' and depth == 0:
            parts.append(arguments[start:index])
            start = index + 1
        index += 1
    if quote or depth:
        raise ValueError('Unclosed argument expression')
    if arguments[start:].strip():
        parts.append(arguments[start:])
    return parts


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
    # Defaults and parameter names do not define overload identity.
    types = []
    for argument in split_arguments(arguments):
        argument = re.split(r'\s+default\s+|\s*=\s*', argument.strip(), maxsplit=1, flags=re.I)[0]
        words = argument.split()
        if words and words[0].lower() in ('out', 'inout', 'in', 'variadic'):
            mode = words.pop(0).lower()
            if mode == 'out':
                continue
        multiword_types = {'double', 'timestamp', 'time', 'character', 'bit', 'interval'}
        if len(words) > 1 and words[0].lower() not in multiword_types:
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
                       'securityDefiner': bool(re.search(r'security\s+definer', definition, re.I)),
                       'dynamicSqlNeedsReview': bool(re.search(r'\bexecute\b', definition, re.I)),
                       'definitionSha256': __import__('hashlib').sha256(definition.encode()).hexdigest(),
                       'dependencySignatures': sorted(key for key in functions if key.split('(')[0] in dependencies)})
    return result