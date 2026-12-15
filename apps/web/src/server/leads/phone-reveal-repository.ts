import { createHash } from "node:crypto";
import {
  createInMemoryPhoneRevealRepository,
  type PhoneRevealRepository,
} from "@eduatlas/application/contact-access";
import { getFirebaseServerEnv, shouldUseFirebaseEmulators } from "@eduatlas/config";
import { createFirestorePhoneRevealRepository } from "@eduatlas/firebase/leads";
import { getAdminFirestore } from "@eduatlas/firebase/server";

let repository: PhoneRevealRepository | undefined;

export function getPhoneRevealRepository(): PhoneRevealRepository {
  if (repository) return repository;
  const env = getFirebaseServerEnv();
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.trim();
  if (privateKey || shouldUseFirebaseEmulators(env)) {
    // Server-only secret shared by all instances; used solely to key the visitor hash.
    const hashSecret = createHash("sha256")
      .update(`phone-reveal:${privateKey ?? "emulator"}`)
      .digest("hex");
    repository = createFirestorePhoneRevealRepository(getAdminFirestore(), hashSecret);
  } else {
    repository = createInMemoryPhoneRevealRepository();
  }
  return repository;
}
