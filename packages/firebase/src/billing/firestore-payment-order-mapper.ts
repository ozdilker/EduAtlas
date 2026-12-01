import {
  type BillingPeriod,
  createPaymentOrder,
  type PaymentOrder,
  type PaymentOrderStatus,
} from "@eduatlas/domain";

export type FirestorePaymentOrderDocument = {
  merchantOid: string;
  institutionId: string;
  planCode: string;
  billingPeriod: string;
  amountTry: number;
  amountKurus: number;
  status: string;
  paytrStatus?: string;
  totalAmountKurus?: number;
  createdAt: string;
  updatedAt: string;
};

export function paymentOrderFromDocument(data: FirestorePaymentOrderDocument): PaymentOrder {
  return createPaymentOrder({
    merchantOid: data.merchantOid,
    institutionId: data.institutionId,
    planCode: data.planCode,
    billingPeriod: data.billingPeriod as BillingPeriod,
    amountTry: data.amountTry,
    status: data.status as PaymentOrderStatus,
    ...(data.paytrStatus ? { paytrStatus: data.paytrStatus } : {}),
    ...(typeof data.totalAmountKurus === "number"
      ? { totalAmountKurus: data.totalAmountKurus }
      : {}),
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  });
}

export function paymentOrderToDocument(order: PaymentOrder): FirestorePaymentOrderDocument {
  return {
    merchantOid: order.merchantOid,
    institutionId: order.institutionId,
    planCode: order.planCode,
    billingPeriod: order.billingPeriod,
    amountTry: order.amountTry,
    amountKurus: order.amountKurus,
    status: order.status,
    ...(order.paytrStatus ? { paytrStatus: order.paytrStatus } : {}),
    ...(typeof order.totalAmountKurus === "number"
      ? { totalAmountKurus: order.totalAmountKurus }
      : {}),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}
