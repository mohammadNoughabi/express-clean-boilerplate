const UNIT_MS: Readonly<Record<string, number>> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/** Converts strings such as "500ms", "15m", "7d" into milliseconds. */
export function parseDuration(value: string): number {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid duration "${value}". Use a value such as 500ms, 15m, or 7d.`);
  }
  const amount = Number(match[1]);
  const unit = match[2] ?? '';
  return amount * (UNIT_MS[unit] ?? 0);
}
