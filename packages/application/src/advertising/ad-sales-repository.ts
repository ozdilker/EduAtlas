import type { AdApplication, AdCampaign, AdOrder } from "@eduatlas/domain";

export type AdActivationResult =
  | "activated"
  | "already_paid"
  | "order_not_found"
  | "amount_mismatch";

export interface AdSalesRepository {
  saveApplication(application: AdApplication): Promise<void>;
  getApplication(id: string): Promise<AdApplication | null>;
  /** Newest first. */
  listApplications(filter?: { institutionId?: string }): Promise<readonly AdApplication[]>;
  saveOrder(order: AdOrder): Promise<void>;
  /** Unpaid orders created at or after `sinceIso`. */
  listPendingOrders(sinceIso: string): Promise<readonly AdOrder[]>;
  /**
   * Atomically marks the order paid and stores the campaign built from its application.
   * Safe to call more than once for the same order.
   */
  activatePaidOrder(input: {
    merchantOid: string;
    totalAmountKurus: number;
    buildCampaign: (application: AdApplication) => AdCampaign;
  }): Promise<AdActivationResult>;
  markOrderFailed(merchantOid: string): Promise<"ok" | "order_not_found">;
}
