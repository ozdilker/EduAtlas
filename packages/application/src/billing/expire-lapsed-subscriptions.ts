import { type InstitutionSubscription, isSubscriptionEntitled } from "@eduatlas/domain";

/**
 * Port for closing subscriptions whose paid period has ended.
 * `expireIfLapsed` must re-read the subscription inside one critical section, so a payment that
 * lands between listing and expiring is never undone.
 */
export interface SubscriptionExpiryRepository {
  /** Subscriptions still marked active/trialing (a small set, bounded by `limit`). */
  listMarkedActive(limit: number): Promise<readonly InstitutionSubscription[]>;
  /**
   * Marks the subscription expired and clears the institution's Premium flag, but only if it is
   * still lapsed at `now`. Returns true when it changed anything.
   */
  expireIfLapsed(institutionId: string, now: Date): Promise<boolean>;
}

export type ExpireLapsedSubscriptionsResult = Readonly<{
  readonly checked: number;
  readonly expired: readonly string[];
  readonly failed: number;
}>;

export const EXPIRY_SWEEP_LIMIT = 500;

export async function expireLapsedSubscriptions(
  deps: { readonly subscriptions: SubscriptionExpiryRepository },
  now = new Date(),
): Promise<ExpireLapsedSubscriptionsResult> {
  const marked = await deps.subscriptions.listMarkedActive(EXPIRY_SWEEP_LIMIT);
  const lapsed = marked.filter((subscription) => !isSubscriptionEntitled(subscription, now));
  const expired: string[] = [];
  let failed = 0;
  for (const subscription of lapsed) {
    try {
      if (await deps.subscriptions.expireIfLapsed(subscription.institutionId, now)) {
        expired.push(subscription.institutionId);
      }
    } catch {
      failed += 1;
    }
  }
  return { checked: marked.length, expired, failed };
}
