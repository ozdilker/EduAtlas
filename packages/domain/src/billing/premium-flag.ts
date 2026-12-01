import { DefaultBillingPlanCode } from "./plan";
import { type InstitutionSubscription, isSubscriptionEntitled } from "./subscription";

/**
 * Public Premium badge / showcase flag derived from an entitled Premium subscription.
 * Pro never grants the Premium vitrin badge.
 */
export function resolveInstitutionPremiumFlag(
  subscription: InstitutionSubscription | null | undefined,
  now = new Date(),
): boolean {
  if (!subscription || !isSubscriptionEntitled(subscription, now)) return false;
  return subscription.planCode.trim().toLowerCase() === DefaultBillingPlanCode.Premium;
}
