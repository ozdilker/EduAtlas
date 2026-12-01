import { createHmac } from "node:crypto";
import {
  BillingPeriod,
  createInstitutionSubscription,
  createPaymentOrder,
  type PaymentOrder,
  PaymentOrderStatus,
  SubscriptionStatus,
} from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import { handlePaytrNotification } from "./handle-paytr-notification";
import { createInMemoryPaymentFulfillment } from "./in-memory-payment-fulfillment";

const key = "merchant_key_example";
const salt = "merchant_salt_example";

function sign(merchantOid: string, status: string, totalAmount: string): string {
  return createHmac("sha256", key)
    .update(merchantOid + salt + status + totalAmount)
    .digest("base64");
}

function pendingOrder(overrides: Partial<PaymentOrder> = {}): PaymentOrder {
  return createPaymentOrder({
    merchantOid: "eaorder1",
    institutionId: "inst_1",
    planCode: "pro",
    billingPeriod: BillingPeriod.Monthly,
    amountTry: 499,
    ...overrides,
  });
}

describe("handlePaytrNotification", () => {
  it("rejects bad hash without mutating order", async () => {
    const order = pendingOrder();
    const fulfillment = createInMemoryPaymentFulfillment({ orders: [order] });
    const result = await handlePaytrNotification(
      {
        merchantOid: order.merchantOid,
        status: "success",
        totalAmount: "49900",
        hash: "bad",
        merchantSalt: salt,
        merchantKey: key,
      },
      { fulfillment },
    );
    expect(result).toEqual({ kind: "bad_hash" });
    expect(fulfillment.orders.get(order.merchantOid)?.status).toBe(PaymentOrderStatus.Pending);
    expect(fulfillment.subscriptions.size).toBe(0);
  });

  it("returns order_not_found for unknown oid", async () => {
    const fulfillment = createInMemoryPaymentFulfillment();
    const result = await handlePaytrNotification(
      {
        merchantOid: "missing",
        status: "success",
        totalAmount: "49900",
        hash: sign("missing", "success", "49900"),
        merchantSalt: salt,
        merchantKey: key,
      },
      { fulfillment },
    );
    expect(result).toEqual({ kind: "order_not_found" });
  });

  it("activates subscription on success", async () => {
    const order = pendingOrder();
    const fulfillment = createInMemoryPaymentFulfillment({ orders: [order] });
    const now = new Date("2026-08-03T12:00:00.000Z");
    const result = await handlePaytrNotification(
      {
        merchantOid: order.merchantOid,
        status: "success",
        totalAmount: "49900",
        hash: sign(order.merchantOid, "success", "49900"),
        merchantSalt: salt,
        merchantKey: key,
        now,
      },
      { fulfillment },
    );
    expect(result).toEqual({ kind: "ok" });
    expect(fulfillment.orders.get(order.merchantOid)?.status).toBe(PaymentOrderStatus.Paid);
    const sub = fulfillment.subscriptions.get("inst_1");
    expect(sub?.status).toBe(SubscriptionStatus.Active);
    expect(sub?.paymentProvider).toBe("paytr");
    expect(sub?.planCode).toBe("pro");
    expect(sub?.currentPeriodEnd).toBe("2026-09-02T12:00:00.000Z");
    expect(fulfillment.premiumFlags.get("inst_1")).toBe(false);
  });

  it("does not extend subscription when order already paid", async () => {
    const order = pendingOrder({ status: PaymentOrderStatus.Paid });
    const existing = createInstitutionSubscription({
      id: "inst_1",
      institutionId: "inst_1",
      planCode: "pro",
      status: SubscriptionStatus.Active,
      paymentProvider: "paytr",
      currentPeriodStart: "2026-08-01T12:00:00.000Z",
      currentPeriodEnd: "2026-08-31T12:00:00.000Z",
    });
    const fulfillment = createInMemoryPaymentFulfillment({
      orders: [order],
      subscriptions: [existing],
    });
    const result = await handlePaytrNotification(
      {
        merchantOid: order.merchantOid,
        status: "success",
        totalAmount: "49900",
        hash: sign(order.merchantOid, "success", "49900"),
        merchantSalt: salt,
        merchantKey: key,
        now: new Date("2026-08-10T12:00:00.000Z"),
      },
      { fulfillment },
    );
    expect(result).toEqual({ kind: "ok" });
    expect(fulfillment.subscriptions.get("inst_1")?.currentPeriodEnd).toBe(
      "2026-08-31T12:00:00.000Z",
    );
  });

  it("renews from existing future period end", async () => {
    const order = pendingOrder({ planCode: "premium" });
    const existing = createInstitutionSubscription({
      id: "inst_1",
      institutionId: "inst_1",
      planCode: "premium",
      status: SubscriptionStatus.Active,
      paymentProvider: "promo",
      currentPeriodStart: "2026-08-01T12:00:00.000Z",
      currentPeriodEnd: "2026-09-01T12:00:00.000Z",
      grantReason: "pilot",
      grantedByAdminId: "admin_1",
      grantedAt: "2026-08-01T12:00:00.000Z",
    });
    const fulfillment = createInMemoryPaymentFulfillment({
      orders: [order],
      subscriptions: [existing],
    });
    const now = new Date("2026-08-15T12:00:00.000Z");
    const result = await handlePaytrNotification(
      {
        merchantOid: order.merchantOid,
        status: "success",
        totalAmount: "49900",
        hash: sign(order.merchantOid, "success", "49900"),
        merchantSalt: salt,
        merchantKey: key,
        now,
      },
      { fulfillment },
    );
    expect(result).toEqual({ kind: "ok" });
    const sub = fulfillment.subscriptions.get("inst_1");
    expect(sub?.currentPeriodStart).toBe("2026-09-01T12:00:00.000Z");
    expect(sub?.currentPeriodEnd).toBe("2026-10-01T12:00:00.000Z");
    expect(sub?.paymentProvider).toBe("paytr");
    expect(sub?.grantReason).toBe("pilot");
    expect(fulfillment.premiumFlags.get("inst_1")).toBe(true);
  });

  it("does not double-extend under concurrent success callbacks", async () => {
    const order = pendingOrder({ planCode: "premium" });
    const fulfillment = createInMemoryPaymentFulfillment({ orders: [order] });
    const now = new Date("2026-08-03T12:00:00.000Z");
    const payload = {
      merchantOid: order.merchantOid,
      status: "success",
      totalAmount: "49900",
      hash: sign(order.merchantOid, "success", "49900"),
      merchantSalt: salt,
      merchantKey: key,
      now,
    } as const;

    const [a, b] = await Promise.all([
      handlePaytrNotification(payload, { fulfillment }),
      handlePaytrNotification(payload, { fulfillment }),
    ]);
    expect(a).toEqual({ kind: "ok" });
    expect(b).toEqual({ kind: "ok" });
    expect(fulfillment.subscriptions.get("inst_1")?.currentPeriodEnd).toBe(
      "2026-09-02T12:00:00.000Z",
    );
  });

  it("marks failed without changing subscription", async () => {
    const order = pendingOrder();
    const fulfillment = createInMemoryPaymentFulfillment({ orders: [order] });
    const result = await handlePaytrNotification(
      {
        merchantOid: order.merchantOid,
        status: "failed",
        totalAmount: "49900",
        hash: sign(order.merchantOid, "failed", "49900"),
        merchantSalt: salt,
        merchantKey: key,
      },
      { fulfillment },
    );
    expect(result).toEqual({ kind: "ok" });
    expect(fulfillment.orders.get(order.merchantOid)?.status).toBe(PaymentOrderStatus.Failed);
    expect(fulfillment.subscriptions.size).toBe(0);
  });

  it("rejects amount mismatch", async () => {
    const order = pendingOrder();
    const fulfillment = createInMemoryPaymentFulfillment({ orders: [order] });
    const result = await handlePaytrNotification(
      {
        merchantOid: order.merchantOid,
        status: "success",
        totalAmount: "100",
        hash: sign(order.merchantOid, "success", "100"),
        merchantSalt: salt,
        merchantKey: key,
      },
      { fulfillment },
    );
    expect(result).toEqual({ kind: "amount_mismatch" });
    expect(fulfillment.subscriptions.size).toBe(0);
  });

  it("fulfills success after a prior failed order", async () => {
    const order = pendingOrder({ status: PaymentOrderStatus.Failed });
    const fulfillment = createInMemoryPaymentFulfillment({ orders: [order] });
    const now = new Date("2026-08-03T12:00:00.000Z");
    const result = await handlePaytrNotification(
      {
        merchantOid: order.merchantOid,
        status: "success",
        totalAmount: "49900",
        hash: sign(order.merchantOid, "success", "49900"),
        merchantSalt: salt,
        merchantKey: key,
        now,
      },
      { fulfillment },
    );
    expect(result).toEqual({ kind: "ok" });
    expect(fulfillment.orders.get(order.merchantOid)?.status).toBe(PaymentOrderStatus.Paid);
    expect(fulfillment.subscriptions.get("inst_1")?.status).toBe(SubscriptionStatus.Active);
  });
});
