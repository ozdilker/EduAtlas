import {
  createPaymentOrder,
  type InstitutionSubscription,
  type PaymentOrder,
  PaymentOrderStatus,
} from "@eduatlas/domain";
import {
  buildPaidSubscriptionState,
  type FulfillPaidOrderInput,
  type FulfillPaidOrderResult,
  type MarkOrderFailedInput,
  type MarkOrderFailedResult,
  type PaymentFulfillmentRepository,
} from "./payment-fulfillment-repository";

/**
 * Test double that serializes fulfillments and re-reads order state (simulates Firestore tx).
 */
export function createInMemoryPaymentFulfillment(seed?: {
  readonly orders?: PaymentOrder[];
  readonly subscriptions?: InstitutionSubscription[];
  readonly premiumFlags?: Map<string, boolean>;
  readonly monthlyPrices?: Readonly<Record<string, number>>;
}): PaymentFulfillmentRepository & {
  readonly orders: Map<string, PaymentOrder>;
  readonly subscriptions: Map<string, InstitutionSubscription>;
  readonly premiumFlags: Map<string, boolean>;
} {
  const orders = new Map((seed?.orders ?? []).map((o) => [o.merchantOid, o]));
  const subscriptions = new Map((seed?.subscriptions ?? []).map((s) => [s.institutionId, s]));
  const premiumFlags = seed?.premiumFlags ?? new Map<string, boolean>();
  let chain: Promise<unknown> = Promise.resolve();

  function withLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = chain.then(fn, fn);
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  return {
    orders,
    subscriptions,
    premiumFlags,
    fulfillPaidOrder(input: FulfillPaidOrderInput): Promise<FulfillPaidOrderResult> {
      return withLock(async () => {
        const order = orders.get(input.merchantOid.trim()) ?? null;
        if (!order) return { kind: "order_not_found" };
        if (order.status === PaymentOrderStatus.Paid) {
          return { kind: "already_paid" };
        }
        if (input.totalAmountKurus !== order.amountKurus) {
          return { kind: "amount_mismatch" };
        }

        const nowIso = input.now.toISOString();
        const paid = createPaymentOrder({
          merchantOid: order.merchantOid,
          institutionId: order.institutionId,
          planCode: order.planCode,
          billingPeriod: order.billingPeriod,
          amountTry: order.amountTry,
          status: PaymentOrderStatus.Paid,
          paytrStatus: input.paytrStatus,
          totalAmountKurus: input.totalAmountKurus,
          createdAt: order.createdAt,
          updatedAt: nowIso,
        });
        orders.set(paid.merchantOid, paid);

        const existing = subscriptions.get(order.institutionId) ?? null;
        const built = buildPaidSubscriptionState({
          institutionId: order.institutionId,
          planCode: order.planCode,
          billingPeriod: order.billingPeriod,
          merchantOid: order.merchantOid,
          existing,
          monthlyPriceTry: (code) => seed?.monthlyPrices?.[code],
          now: input.now,
        });
        subscriptions.set(order.institutionId, built.subscription);
        premiumFlags.set(order.institutionId, built.isPremium);

        return { kind: "ok", order: paid, subscription: built.subscription };
      });
    },
    markOrderFailed(input: MarkOrderFailedInput): Promise<MarkOrderFailedResult> {
      return withLock(async () => {
        const order = orders.get(input.merchantOid.trim()) ?? null;
        if (!order) return { kind: "order_not_found" };
        if (order.status === PaymentOrderStatus.Paid) {
          return { kind: "already_paid" };
        }
        const nowIso = input.now.toISOString();
        const failed = createPaymentOrder({
          merchantOid: order.merchantOid,
          institutionId: order.institutionId,
          planCode: order.planCode,
          billingPeriod: order.billingPeriod,
          amountTry: order.amountTry,
          status: PaymentOrderStatus.Failed,
          paytrStatus: input.paytrStatus,
          ...(typeof input.totalAmountKurus === "number"
            ? { totalAmountKurus: input.totalAmountKurus }
            : {}),
          createdAt: order.createdAt,
          updatedAt: nowIso,
        });
        orders.set(failed.merchantOid, failed);
        return { kind: "ok" };
      });
    },
  };
}
