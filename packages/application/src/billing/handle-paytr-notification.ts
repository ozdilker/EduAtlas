import { PaymentOrderStatus } from "@eduatlas/domain";
import type { PaymentFulfillmentRepository } from "./payment-fulfillment-repository";
import type { PaymentOrderRepository } from "./payment-order-repository";
import { verifyPaytrNotificationHash } from "./paytr-crypto";

export type PaytrNotificationResult =
  | { readonly kind: "ok" }
  | { readonly kind: "bad_hash" }
  | { readonly kind: "order_not_found" }
  | { readonly kind: "amount_mismatch" };

export type HandlePaytrNotificationInput = {
  readonly merchantOid: string;
  readonly status: string;
  readonly totalAmount: string;
  readonly hash: string;
  readonly merchantSalt: string;
  readonly merchantKey: string;
  readonly now?: Date;
};

export type HandlePaytrNotificationDeps = {
  readonly fulfillment: PaymentFulfillmentRepository;
  /** Optional pre-check only; transactional fulfillment re-reads the order. */
  readonly paymentOrders?: PaymentOrderRepository;
};

export async function handlePaytrNotification(
  input: HandlePaytrNotificationInput,
  deps: HandlePaytrNotificationDeps,
): Promise<PaytrNotificationResult> {
  if (
    !verifyPaytrNotificationHash({
      merchantOid: input.merchantOid,
      status: input.status,
      totalAmount: input.totalAmount,
      hash: input.hash,
      merchantSalt: input.merchantSalt,
      merchantKey: input.merchantKey,
    })
  ) {
    return { kind: "bad_hash" };
  }

  const now = input.now ?? new Date();
  const totalAmountKurus = Number.parseInt(input.totalAmount, 10);

  if (input.status === "success") {
    if (!Number.isFinite(totalAmountKurus)) {
      return { kind: "amount_mismatch" };
    }
    const result = await deps.fulfillment.fulfillPaidOrder({
      merchantOid: input.merchantOid,
      totalAmountKurus,
      paytrStatus: input.status,
      now,
    });
    if (result.kind === "already_paid" || result.kind === "ok") {
      return { kind: "ok" };
    }
    if (result.kind === "order_not_found") {
      return { kind: "order_not_found" };
    }
    return { kind: "amount_mismatch" };
  }

  if (deps.paymentOrders) {
    const order = await deps.paymentOrders.getByMerchantOid(input.merchantOid);
    if (!order) return { kind: "order_not_found" };
    if (order.status === PaymentOrderStatus.Paid) {
      return { kind: "ok" };
    }
  }

  const failed = await deps.fulfillment.markOrderFailed({
    merchantOid: input.merchantOid,
    paytrStatus: input.status,
    ...(Number.isFinite(totalAmountKurus) ? { totalAmountKurus } : {}),
    now,
  });
  if (failed.kind === "order_not_found") {
    return { kind: "order_not_found" };
  }
  return { kind: "ok" };
}
