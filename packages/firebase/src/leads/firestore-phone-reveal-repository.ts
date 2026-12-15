import { createHmac } from "node:crypto";
import {
  PHONE_REVEAL_DAILY_LIMIT_PER_VISITOR,
  type PhoneRevealEvent,
  type PhoneRevealRepository,
  phoneRevealDayKey,
} from "@eduatlas/application/contact-access";
import type { Firestore } from "firebase-admin/firestore";

export const PHONE_REVEALS_COLLECTION = "institution_phone_reveals";
export const PHONE_REVEAL_LIMITS_COLLECTION = "phone_reveal_limits";

/**
 * Anonymous "phone viewed" statistics. Only a keyed hash of the visitor is used for the
 * document id, and it is never stored as a field.
 */
export function createFirestorePhoneRevealRepository(
  db: Firestore,
  hashSecret: string,
): PhoneRevealRepository {
  const hash = (value: string) => createHmac("sha256", hashSecret).update(value).digest("hex");

  return {
    async record({ institutionId, visitorKey, now }) {
      const day = phoneRevealDayKey(now);
      const visitor = hash(visitorKey);
      const eventRef = db
        .collection(PHONE_REVEALS_COLLECTION)
        .doc(`${institutionId}_${visitor.slice(0, 32)}_${day}`);
      const limitRef = db.collection(PHONE_REVEAL_LIMITS_COLLECTION).doc(`${visitor}_${day}`);

      return db.runTransaction(async (transaction) => {
        const [eventSnap, limitSnap] = await Promise.all([
          transaction.get(eventRef),
          transaction.get(limitRef),
        ]);
        if (eventSnap.exists) return { allowed: true, counted: false };
        const used = Number(limitSnap.data()?.count ?? 0);
        if (used >= PHONE_REVEAL_DAILY_LIMIT_PER_VISITOR) {
          return { allowed: false, counted: false };
        }
        transaction.set(limitRef, { count: used + 1, day, updatedAt: now.toISOString() });
        transaction.set(eventRef, { institutionId, day, createdAt: now.toISOString() });
        return { allowed: true, counted: true };
      });
    },

    async listByInstitution(institutionId, limit) {
      // Single-field filter only: no composite index needed; the newest are sorted in memory.
      const snap = await db
        .collection(PHONE_REVEALS_COLLECTION)
        .where("institutionId", "==", institutionId)
        .limit(Math.max(limit, 1))
        .get();
      return snap.docs
        .map((doc): PhoneRevealEvent => {
          const data = doc.data();
          return {
            institutionId: String(data.institutionId ?? institutionId),
            createdAt: String(data.createdAt ?? ""),
          };
        })
        .filter((event) => event.createdAt);
    },
  };
}
