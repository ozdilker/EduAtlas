/**
 * "Telefonu Görüntüle": a visitor asks to see an institution's private phone number.
 * We keep only an anonymous statistic (institution, day, time); the visitor's identity
 * is never stored. Recording is fail-open and never blocks the reveal itself.
 */

/** One visitor can reveal at most this many phone numbers per day. */
export const PHONE_REVEAL_DAILY_LIMIT_PER_VISITOR = 40;

export type PhoneRevealRecordInput = Readonly<{
  readonly institutionId: string;
  /** Raw client key (IP). Durable adapters must hash it before storing. */
  readonly visitorKey: string;
  readonly now: Date;
}>;

export type PhoneRevealRecordResult = Readonly<{
  /** False when this visitor is over their daily limit: the number must not be shown. */
  readonly allowed: boolean;
  /** True only for the first reveal of this institution by this visitor today. */
  readonly counted: boolean;
}>;

export type PhoneRevealEvent = Readonly<{
  readonly institutionId: string;
  readonly createdAt: string;
}>;

export interface PhoneRevealRepository {
  record(input: PhoneRevealRecordInput): Promise<PhoneRevealRecordResult>;
  listByInstitution(institutionId: string, limit: number): Promise<readonly PhoneRevealEvent[]>;
}

export type PhoneRevealSummary = Readonly<{
  readonly today: number;
  readonly last7Days: number;
  readonly last30Days: number;
  readonly recent: readonly string[];
}>;

/** Day key in Türkiye time (UTC+3, no DST), e.g. "2026-12-15". */
export function phoneRevealDayKey(now: Date): string {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function summarizePhoneReveals(
  events: readonly PhoneRevealEvent[],
  now: Date,
  recentLimit = 20,
): PhoneRevealSummary {
  const today = phoneRevealDayKey(now);
  const sevenDaysAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgo = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  let todayCount = 0;
  let week = 0;
  let month = 0;
  for (const event of events) {
    const at = Date.parse(event.createdAt);
    if (!Number.isFinite(at)) continue;
    if (phoneRevealDayKey(new Date(at)) === today) todayCount += 1;
    if (at >= sevenDaysAgo) week += 1;
    if (at >= thirtyDaysAgo) month += 1;
  }
  const recent = [...events]
    .map((event) => event.createdAt)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, recentLimit);
  return { today: todayCount, last7Days: week, last30Days: month, recent };
}

export type RevealInstitutionPhoneResult =
  | { readonly status: "ok"; readonly phone: string }
  | { readonly status: "unavailable" }
  | { readonly status: "rate_limited" };

/**
 * Returns the phone only after the reveal was recorded (or recording failed open).
 * `phone` comes from the server-side institution read, never from the client.
 */
export async function revealInstitutionPhone(
  input: {
    readonly institutionId: string;
    readonly phone: string | undefined;
    readonly visitorKey: string | undefined;
    readonly now?: Date;
  },
  deps: { readonly phoneRevealRepository: PhoneRevealRepository },
): Promise<RevealInstitutionPhoneResult> {
  const phone = input.phone?.trim();
  if (!phone) return { status: "unavailable" };

  if (input.visitorKey) {
    try {
      const result = await deps.phoneRevealRepository.record({
        institutionId: input.institutionId,
        visitorKey: input.visitorKey,
        now: input.now ?? new Date(),
      });
      if (!result.allowed) return { status: "rate_limited" };
    } catch {
      // Statistics must never block a parent from reaching the school.
    }
  }
  return { status: "ok", phone };
}

export function createInMemoryPhoneRevealRepository(): PhoneRevealRepository {
  const events: Array<PhoneRevealEvent & { readonly key: string }> = [];
  const perVisitor = new Map<string, number>();
  return {
    async record({ institutionId, visitorKey, now }) {
      const day = phoneRevealDayKey(now);
      const visitorDay = `${visitorKey}|${day}`;
      const eventKey = `${institutionId}|${visitorDay}`;
      if (events.some((event) => event.key === eventKey)) return { allowed: true, counted: false };
      const used = perVisitor.get(visitorDay) ?? 0;
      if (used >= PHONE_REVEAL_DAILY_LIMIT_PER_VISITOR) return { allowed: false, counted: false };
      perVisitor.set(visitorDay, used + 1);
      events.push({ key: eventKey, institutionId, createdAt: now.toISOString() });
      return { allowed: true, counted: true };
    },
    async listByInstitution(institutionId, limit) {
      return events
        .filter((event) => event.institutionId === institutionId)
        .slice(-limit)
        .map(({ institutionId: id, createdAt }) => ({ institutionId: id, createdAt }));
    },
  };
}
