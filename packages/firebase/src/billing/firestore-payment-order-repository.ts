import type { PaymentOrderRepository } from "@eduatlas/application";
import type { PaymentOrder } from "@eduatlas/domain";
import type { Firestore } from "firebase-admin/firestore";
import { countFirestoreRead, countFirestoreWrite } from "../monitoring/firestore-counter";
import {
  type FirestorePaymentOrderDocument,
  paymentOrderFromDocument,
  paymentOrderToDocument,
} from "./firestore-payment-order-mapper";

export const PAYMENT_ORDERS_COLLECTION = "payment_orders";

export class FirestorePaymentOrderRepository implements PaymentOrderRepository {
  constructor(
    private readonly db: Firestore,
    private readonly collectionPath: string = PAYMENT_ORDERS_COLLECTION,
  ) {}

  private collection() {
    return this.db.collection(this.collectionPath);
  }

  async getByMerchantOid(merchantOid: string): Promise<PaymentOrder | null> {
    const id = merchantOid.trim();
    if (!id) return null;
    countFirestoreRead();
    const snap = await this.collection().doc(id).get();
    if (!snap.exists) return null;
    return paymentOrderFromDocument(snap.data() as FirestorePaymentOrderDocument);
  }

  async save(order: PaymentOrder): Promise<PaymentOrder> {
    countFirestoreWrite();
    await this.collection().doc(order.merchantOid).set(paymentOrderToDocument(order), {
      merge: false,
    });
    return order;
  }
}

export function createFirestorePaymentOrderRepository(db: Firestore): PaymentOrderRepository {
  return new FirestorePaymentOrderRepository(db);
}
