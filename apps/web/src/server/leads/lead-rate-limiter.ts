import { createInMemoryLeadRateLimiter, type LeadRateLimiter } from "@eduatlas/application/leads";
import { getFirebaseServerEnv, shouldUseFirebaseEmulators } from "@eduatlas/config";
import { createFirestoreLeadRateLimiter } from "@eduatlas/firebase/leads";
import { getAdminFirestore } from "@eduatlas/firebase/server";
import { headers } from "next/headers";
import { createHash } from "node:crypto";

let limiter: LeadRateLimiter | undefined;

export function getLeadRateLimiter(): LeadRateLimiter {
  if (limiter) return limiter;
  const env = getFirebaseServerEnv();
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.trim();
  if (privateKey || shouldUseFirebaseEmulators(env)) {
    // Server-only secret that every instance shares; used solely to key the hashes.
    const hashSecret = createHash("sha256")
      .update(`lead-rate-limit:${privateKey ?? "emulator"}`)
      .digest("hex");
    limiter = createFirestoreLeadRateLimiter(getAdminFirestore(), hashSecret);
  } else {
    limiter = createInMemoryLeadRateLimiter();
  }
  return limiter;
}

/** Client IP as set by the Vercel edge. */
export async function readLeadClientKey(): Promise<string | undefined> {
  const list = await headers();
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
  return list.get("x-real-ip")?.trim() || forwarded || undefined;
}
