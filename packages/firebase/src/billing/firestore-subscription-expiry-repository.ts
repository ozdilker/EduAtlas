import type { SubscriptionExpiryRepository } from "@eduatlas/application";
import { isSubscriptionEntitled, SubscriptionStatus } from "@eduatlas/domain";
import type { Firestore } from "firebase-admin/firestore";
import { INSTITUTIONS_COLLECTION } from "../institutions/firestore-institution-document";
import { countFirestoreRead, countFirestoreWrite } from "../monitoring/firestore-counter";
import {
  type FirestoreSubscriptionDocument,
  INSTITUTION_SUBSCRIPTIONS_COLLECTION,
  institutionSubscriptionFromDocument,
} from "./firestore-institution-subscription-repository";

export function createFirestoreSubscriptionExpiryRepository(
  db: Firestore,
): SubscriptionExpiryRepository {
  return {
    async listMarkedActive(limit) {
      countFirestoreRead();
      // Single-field `in` filter: no composite index; the result is the few paying/trial accounts.
      const snap = await db
        .collection(INSTITUTION_SUBSCRIPTIONS_COLLECTION)
        .where("status", "in", [SubscriptionStatus.Active, SubscriptionStatus.Trialing])
        .limit(limit)
        .get();
      return snap.docs.map((doc) =>
        institutionSubscriptionFromDocument(doc.id, doc.data() as FirestoreSubscriptionDocument),
      );
    },

    async expireIfLapsed(institutionId, now) {
      const subRef = db.collection(INSTITUTION_SUBSCRIPTIONS_COLLECTION).doc(institutionId);
      const institutionRef = db.collection(INSTITUTIONS_COLLECTION).doc(institutionId);
      return db.runTransaction(async (tx) => {
        countFirestoreRead();
        const snap = await tx.get(subRef);
        if (!snap.exists) return false;
        const current = institutionSubscriptionFromDocument(
          snap.id,
          snap.data() as FirestoreSubscriptionDocument,
        );
        if (
          current.status !== SubscriptionStatus.Active &&
          current.status !== SubscriptionStatus.Trialing
        ) {
          return false;
        }
        if (isSubscriptionEntitled(current, now)) return false;
        const nowIso = now.toISOString();
        countFirestoreWrite();
        tx.set(subRef, { status: SubscriptionStatus.Expired, updatedAt: nowIso }, { merge: true });
        countFirestoreWrite();
        tx.set(institutionRef, { isPremium: false, updatedAt: nowIso }, { merge: true });
        return true;
      });
    },
  };
}
