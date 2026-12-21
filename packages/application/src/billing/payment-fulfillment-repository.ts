import {
  type BillingPeriod,
  computeSubscriptionPeriodEnd,
  createInstitutionSubscription,
  type InstitutionSubscription,
  type PaymentOrder,
  resolveInstitutionPremiumFlag,
  resolveRenewalPeriodStart,
  SubscriptionStatus,
} from "@eduatlas/domain";

export type FulfillPaidOrderInput = Readonly<{
  readonly merchantOid: string;
  readonly totalAmountKurus: number;
  readonly paytrStatus: string;
  readonly now: Date;
}>;

export type FulfillPaidOrderResult =
  | {
      readonly kind: "ok";
      readonly order: PaymentOrder;
      readonly subscription: InstitutionSubscription;
    }
  | { readonly kind: "already_paid" }
  | { readonly kind: "order_not_found" }
  | { readonly kind: "amount_mismatch" };

export type MarkOrderFailedInput = Readonly<{
  readonly merchantOid: string;
  readonly paytrStatus: string;
  readonly totalAmountKurus?: number;
  readonly now: Date;
}>;

export type MarkOrderFailedResult =
  | { readonly kind: "ok" }
  | { readonly kind: "already_paid" }
  | { readonly kind: "order_not_found" };

/**
 * Atomic PayTR success/failure fulfillment (order + subscription + premium flag).
 * Implementations must re-read the order inside the critical section / transaction.
 */
export interface PaymentFulfillmentRepository {
  fulfillPaidOrder(input: FulfillPaidOrderInput): Promise<FulfillPaidOrderResult>;
  markOrderFailed(input: MarkOrderFailedInput): Promise<MarkOrderFailedResult>;
}

export type BuiltPaidSubscription = Readonly<{
  readonly subscription: InstitutionSubscription;
  readonly isPremium: boolean;
  readonly periodStart: Date;
  readonly periodEnd: Date;
}>;

/**
 * A different plan bought while a paid period is still running: it starts now, and the days left
 * are carried over at the value ratio of the two monthly list prices (1:1 if a price is unknown).
 */
function resolvePeriod(input: {
  readonly planCode: string;
  readonly billingPeriod: BillingPeriod;
  readonly existing: InstitutionSubscription | null;
  readonly monthlyPriceTry?: (planCode: string) => number | undefined;
  readonly now: Date;
}): { periodStart: Date; periodEnd: Date } {
  const { existing, now } = input;
  const remainingMs = Date.parse(existing?.currentPeriodEnd ?? "") - now.getTime();
  if (existing && remainingMs > 0 && existing.planCode !== input.planCode) {
    const previous = input.monthlyPriceTry?.(existing.planCode) ?? 0;
    const next = input.monthlyPriceTry?.(input.planCode) ?? 0;
    const ratio = previous > 0 && next > 0 ? previous / next : 1;
    const end = computeSubscriptionPeriodEnd(now, input.billingPeriod);
    return {
      periodStart: new Date(now.getTime()),
      periodEnd: new Date(end.getTime() + Math.round(remainingMs * ratio)),
    };
  }
  const periodStart = resolveRenewalPeriodStart(existing?.currentPeriodEnd, now);
  return { periodStart, periodEnd: computeSubscriptionPeriodEnd(periodStart, input.billingPeriod) };
}

export function buildPaidSubscriptionState(input: {
  readonly institutionId: string;
  readonly planCode: string;
  readonly billingPeriod: BillingPeriod;
  readonly merchantOid: string;
  readonly existing: InstitutionSubscription | null;
  readonly monthlyPriceTry?: (planCode: string) => number | undefined;
  readonly now: Date;
}): BuiltPaidSubscription {
  const { periodStart, periodEnd } = resolvePeriod(input);
  const nowIso = input.now.toISOString();

  const subscription = createInstitutionSubscription({
    id: input.institutionId,
    institutionId: input.institutionId,
    planCode: input.planCode,
    status: SubscriptionStatus.Active,
    billingPeriod: input.billingPeriod,
    currentPeriodStart: periodStart.toISOString(),
    currentPeriodEnd: periodEnd.toISOString(),
    paymentProvider: "paytr",
    externalSubscriptionId: input.merchantOid,
    ...(input.existing?.trialEndsAt ? { trialEndsAt: input.existing.trialEndsAt } : {}),
    ...(input.existing?.grantReason ? { grantReason: input.existing.grantReason } : {}),
    ...(input.existing?.grantedByAdminId
      ? { grantedByAdminId: input.existing.grantedByAdminId }
      : {}),
    ...(input.existing?.grantedAt ? { grantedAt: input.existing.grantedAt } : {}),
    updatedAt: nowIso,
  });

  return {
    subscription,
    isPremium: resolveInstitutionPremiumFlag(subscription, input.now),
    periodStart,
    periodEnd,
  };
}
