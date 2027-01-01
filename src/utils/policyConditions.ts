// The backend accepts only these condition keys and answers 400 for others
// (validate_policy_conditions). A stored policy may still carry an old one.
export const SUPPORTED_POLICY_CONDITIONS = ['time_range', 'ip_whitelist', 'weekdays'] as const;

export function unsupportedConditionKeys(
  raw: Record<string, unknown> | null | undefined,
): string[] {
  if (!raw) return [];
  return Object.keys(raw).filter(
    (key) => !(SUPPORTED_POLICY_CONDITIONS as readonly string[]).includes(key),
  );
}

// The form would silently discard a nested field or a filtered array item.
export function uneditableConditionKeys(raw: Record<string, unknown>): string[] {
  const keys = unsupportedConditionKeys(raw);
  const range = raw.time_range;
  if (
    'time_range' in raw &&
    (!range ||
      typeof range !== 'object' ||
      !('start' in range) ||
      typeof range.start !== 'string' ||
      !('end' in range) ||
      typeof range.end !== 'string' ||
      Object.keys(range).length !== 2)
  )
    keys.push('time_range');
  for (const [key, kind] of [
    ['weekdays', 'number'],
    ['ip_whitelist', 'string'],
  ] as const) {
    const list = raw[key];
    if (
      key in raw &&
      (!Array.isArray(list) || !list.length || list.some((value) => typeof value !== kind))
    )
      keys.push(key);
  }
  return keys;
}
