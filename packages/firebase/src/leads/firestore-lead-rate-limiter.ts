import {
  isOverLeadRateLimit,
  type LeadRateLimiter,
  pruneLeadRateLimitHits,
} from "@eduatlas/application/leads";
import type { Firestore } from "firebase-admin/firestore";
import { createHmac } from "node:crypto";

export const LEAD_RATE_LIMITS_COLLECTION = "lead_rate_limits";

/**
 * Transactional counters shared by all serverless instances.
 * Only keyed hashes are stored, never the IP or phone number.
 */
export function createFirestoreLeadRateLimiter(db: Firestore, hashSecret: string): LeadRateLimiter {
  return {
    async consume(keys, now) {
      if (keys.length === 0) return { allowed: true };
      const nowMs = now.getTime();
      const refs = keys.map((key) => {
        const digest = createHmac("sha256", hashSecret).update(key.value).digest("hex");
        return db.collection(LEAD_RATE_LIMITS_COLLECTION).doc(`${key.scope}_${digest}`);
      });

      return db.runTransaction(async (transaction) => {
        const snaps = await Promise.all(refs.map((ref) => transaction.get(ref)));
        const hits = snaps.map((snap) => {
          const stored: unknown = snap.exists ? snap.data()?.hits : [];
          return pruneLeadRateLimitHits(
            Array.isArray(stored) ? stored.filter((hit) => typeof hit === "number") : [],
            nowMs,
          );
        });
        if (keys.some((key, i) => isOverLeadRateLimit(key.scope, hits[i] ?? [], nowMs))) {
          return { allowed: false };
        }
        refs.forEach((ref, i) => {
          transaction.set(ref, {
            hits: [...(hits[i] ?? []), nowMs],
            updatedAt: now.toISOString(),
          });
        });
        return { allowed: true };
      });
    },
  };
}
