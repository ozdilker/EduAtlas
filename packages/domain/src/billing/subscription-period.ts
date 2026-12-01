import { BillingPeriod } from "./subscription";

export function computeSubscriptionPeriodEnd(start: Date, period: BillingPeriod): Date {
  const end = new Date(start.getTime());
  if (period === BillingPeriod.Yearly) {
    end.setUTCDate(end.getUTCDate() + 365);
  } else {
    end.setUTCDate(end.getUTCDate() + 30);
  }
  return end;
}

/**
 * Renewal period start: if the existing period end is still in the future, continue from it;
 * otherwise start from `now` (expired / missing end).
 */
export function resolveRenewalPeriodStart(
  existingPeriodEnd: string | null | undefined,
  now: Date,
): Date {
  if (!existingPeriodEnd?.trim()) {
    return new Date(now.getTime());
  }
  const endMs = Date.parse(existingPeriodEnd.trim());
  if (!Number.isFinite(endMs)) {
    return new Date(now.getTime());
  }
  if (endMs > now.getTime()) {
    return new Date(endMs);
  }
  return new Date(now.getTime());
}

/** Add whole UTC days to a start instant (promo grants). */
export function addUtcDays(start: Date, days: number): Date {
  const end = new Date(start.getTime());
  end.setUTCDate(end.getUTCDate() + days);
  return end;
}
