import {
  buildPaidSubscriptionState,
  type FulfillPaidOrderInput,
  type FulfillPaidOrderResult,
  type MarkOrderFailedInput,
  type MarkOrderFailedResult,
  type PaymentFulfillmentRepository,
} from "@eduatlas/application";
import { createPaymentOrder, type PaymentOrder, PaymentOrderStatus } from "@eduatlas/domain";
import type { Firestore } from "firebase-admin/firestore";
import { INSTITUTIONS_COLLECTION } from "../institutions/firestore-institution-document";
import { countFirestoreRead, countFirestoreWrite } from "../monitoring/firestore-counter";
import { BILLING_PLANS_COLLECTION } from "./firestore-billing-plan-repository";
import {
  type FirestoreSubscriptionDocument,
  INSTITUTION_SUBSCRIPTIONS_COLLECTION,
  institutionSubscriptionFromDocument,
  institutionSubscriptionToDocument,
} from "./firestore-institution-subscription-repository";
import {
  type FirestorePaymentOrderDocument,
  paymentOrderFromDocument,
  paymentOrderToDocument,
} from "./firestore-payment-order-mapper";
import { PAYMENT_ORDERS_COLLECTION } from "./firestore-payment-order-repository";

export class FirestorePaymentFulfillmentRepository implements PaymentFulfillmentRepository {
  constructor(private readonly db: Firestore) {}

  async fulfillPaidOrder(input: FulfillPaidOrderInput): Promise<FulfillPaidOrderResult> {
    const merchantOid = input.merchantOid.trim();
    if (!merchantOid) return { kind: "order_not_found" };

    const orderRef = this.db.collection(PAYMENT_ORDERS_COLLECTION).doc(merchantOid);

    return this.db.runTransaction(async (tx) => {
      countFirestoreRead();
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        return { kind: "order_not_found" as const };
      }

      const order = paymentOrderFromDocument(orderSnap.data() as FirestorePaymentOrderDocument);

      if (order.status === PaymentOrderStatus.Paid) {
        return { kind: "already_paid" as const };
      }

      if (input.totalAmountKurus !== order.amountKurus) {
        return { kind: "amount_mismatch" as const };
      }

      const subRef = this.db
        .collection(INSTITUTION_SUBSCRIPTIONS_COLLECTION)
        .doc(order.institutionId);
      countFirestoreRead();
      const subSnap = await tx.get(subRef);
      const existing = subSnap.exists
        ? institutionSubscriptionFromDocument(
            subSnap.id,
            subSnap.data() as FirestoreSubscriptionDocument,
          )
        : null;

      // Prices are only needed to convert the days left when the plan changes.
      const prices = new Map<string, number>();
      if (existing && existing.planCode !== order.planCode) {
        for (const code of [existing.planCode, order.planCode]) {
          countFirestoreRead();
          const planSnap = await tx.get(
            this.db.collection(BILLING_PLANS_COLLECTION).where("code", "==", code).limit(1),
          );
          const price = Number(planSnap.docs[0]?.data().monthlyPriceTry);
          if (price > 0) prices.set(code, price);
        }
      }

      const nowIso = input.now.toISOString();
      const paid: PaymentOrder = createPaymentOrder({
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

      const built = buildPaidSubscriptionState({
        institutionId: order.institutionId,
        planCode: order.planCode,
        billingPeriod: order.billingPeriod,
        merchantOid: order.merchantOid,
        existing,
        monthlyPriceTry: (code) => prices.get(code),
        now: input.now,
      });

      const institutionRef = this.db.collection(INSTITUTIONS_COLLECTION).doc(order.institutionId);

      countFirestoreWrite();
      tx.set(orderRef, paymentOrderToDocument(paid), { merge: false });
      countFirestoreWrite();
      tx.set(subRef, institutionSubscriptionToDocument(built.subscription), {
        merge: false,
      });
      countFirestoreWrite();
      tx.set(institutionRef, { isPremium: built.isPremium, updatedAt: nowIso }, { merge: true });

      return {
        kind: "ok" as const,
        order: paid,
        subscription: built.subscription,
      };
    });
  }

  async markOrderFailed(input: MarkOrderFailedInput): Promise<MarkOrderFailedResult> {
    const merchantOid = input.merchantOid.trim();
    if (!merchantOid) return { kind: "order_not_found" };

    const orderRef = this.db.collection(PAYMENT_ORDERS_COLLECTION).doc(merchantOid);

    return this.db.runTransaction(async (tx) => {
      countFirestoreRead();
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        return { kind: "order_not_found" as const };
      }

      const order = paymentOrderFromDocument(orderSnap.data() as FirestorePaymentOrderDocument);
      if (order.status === PaymentOrderStatus.Paid) {
        return { kind: "already_paid" as const };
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

      countFirestoreWrite();
      tx.set(orderRef, paymentOrderToDocument(failed), { merge: false });
      return { kind: "ok" as const };
    });
  }
}

export function createFirestorePaymentFulfillmentRepository(
  db: Firestore,
): PaymentFulfillmentRepository {
  return new FirestorePaymentFulfillmentRepository(db);
}
