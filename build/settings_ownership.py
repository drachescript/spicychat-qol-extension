"""Read reviewed static Settings ownership without executing JavaScript."""
import json
import re


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'Duplicate Settings owner: {key}')
        result[key] = value
    return result


def parse_setting_owners(source):
    # Only the existing static Object.freeze declaration is supported.
    source = re.sub(r'(?m)^[ \t]*//[^\r\n]*', '', source).strip()
    match = re.fullmatch(
        r'window\.__DSQ_FEATURE_SETTING_OWNERS__\s*=\s*Object\.freeze\(\s*(\{[\s\S]*\})\s*\);',
        source)
    if not match:
        raise ValueError('Unsupported Settings ownership declaration')
    # Permit the trailing comma on the outer JavaScript object only.
    body = re.sub(r',(\s*\})$', r'\1', match.group(1))
    owners = json.loads(body, object_pairs_hook=unique_object)
    for owner, keys in owners.items():
        if not re.fullmatch(r'[a-z0-9-]+', owner) or not isinstance(keys, list):
            raise ValueError(f'Invalid Settings owner: {owner}')
        if any(not isinstance(key, str) or not re.fullmatch(r'[A-Za-z_$][A-Za-z0-9_$]*', key)
               for key in keys):
            raise ValueError(f'Invalid Settings key for {owner}')
        if len(set(keys)) != len(keys):
            raise ValueError(f'Duplicate Settings key for {owner}')
    return owners


def reviewed_setting_keys(owners, owner):
    if owner not in owners:
        raise ValueError(f'Missing explicit Settings owner: {owner}')
    return owners[owner]
