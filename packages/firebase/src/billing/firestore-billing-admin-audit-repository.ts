import type { BillingAdminAuditAction, BillingAdminAuditRepository } from "@eduatlas/application";
import type { Firestore } from "firebase-admin/firestore";
import { countFirestoreWrite } from "../monitoring/firestore-counter";

export const BILLING_ADMIN_ACTIONS_COLLECTION = "billing_admin_actions";

export class FirestoreBillingAdminAuditRepository implements BillingAdminAuditRepository {
  constructor(
    private readonly db: Firestore,
    private readonly collectionPath: string = BILLING_ADMIN_ACTIONS_COLLECTION,
  ) {}

  async append(action: BillingAdminAuditAction): Promise<void> {
    countFirestoreWrite();
    await this.db.collection(this.collectionPath).doc(action.id).set(
      {
        type: action.type,
        institutionId: action.institutionId,
        adminUserId: action.adminUserId,
        reason: action.reason,
        planCode: action.planCode,
        periodStart: action.periodStart,
        periodEnd: action.periodEnd,
        paymentProvider: action.paymentProvider,
        createdAt: action.createdAt,
      },
      { merge: false },
    );
  }
}

export function createFirestoreBillingAdminAuditRepository(
  db: Firestore,
): BillingAdminAuditRepository {
  return new FirestoreBillingAdminAuditRepository(db);
}
