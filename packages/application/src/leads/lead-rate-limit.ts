/** Fixed limits for the public lead form. */
export type LeadRateLimitRule = Readonly<{
  readonly max: number;
  readonly windowMs: number;
}>;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Every rule must pass. A submission that is rejected does not use up quota. */
export const LEAD_RATE_LIMIT_RULES = Object.freeze({
  ip: Object.freeze([
    { max: 5, windowMs: HOUR_MS },
    { max: 15, windowMs: DAY_MS },
  ]),
  phone: Object.freeze([
    { max: 5, windowMs: HOUR_MS },
    { max: 10, windowMs: DAY_MS },
  ]),
});

export type LeadRateLimitScope = keyof typeof LEAD_RATE_LIMIT_RULES;

export type LeadRateLimitKey = Readonly<{
  readonly scope: LeadRateLimitScope;
  /** Raw client IP or phone digits. Durable adapters must hash it before storing. */
  readonly value: string;
}>;

export interface LeadRateLimiter {
  /** Atomically counts one submission against every key, or rejects it. */
  consume(keys: readonly LeadRateLimitKey[], now: Date): Promise<{ readonly allowed: boolean }>;
}

/** Hit timestamps (ms) that can still count towards a rule. */
export function pruneLeadRateLimitHits(hits: readonly number[], nowMs: number): number[] {
  return hits.filter((hit) => nowMs - hit < DAY_MS);
}

export function isOverLeadRateLimit(
  scope: LeadRateLimitScope,
  hits: readonly number[],
  nowMs: number,
): boolean {
  return LEAD_RATE_LIMIT_RULES[scope].some(
    (rule) => hits.filter((hit) => nowMs - hit < rule.windowMs).length >= rule.max,
  );
}

export function buildLeadRateLimitKeys(input: {
  readonly clientKey?: string;
  readonly phone?: string;
}): LeadRateLimitKey[] {
  const keys: LeadRateLimitKey[] = [];
  const ip = input.clientKey?.trim();
  if (ip) keys.push({ scope: "ip", value: ip });
  // Last 10 digits, so "+90 532…", "0532…" and "532…" count as one phone.
  const digits = (input.phone ?? "").replace(/\D/g, "").slice(-10);
  if (digits) keys.push({ scope: "phone", value: digits });
  return keys;
}

export function createInMemoryLeadRateLimiter(): LeadRateLimiter {
  const store = new Map<string, number[]>();
  return {
    async consume(keys, now) {
      const nowMs = now.getTime();
      const entries = keys.map((key) => {
        const id = `${key.scope}:${key.value}`;
        return { id, key, hits: pruneLeadRateLimitHits(store.get(id) ?? [], nowMs) };
      });
      if (entries.some((entry) => isOverLeadRateLimit(entry.key.scope, entry.hits, nowMs))) {
        return { allowed: false };
      }
      for (const entry of entries) store.set(entry.id, [...entry.hits, nowMs]);
      return { allowed: true };
    },
  };
}
