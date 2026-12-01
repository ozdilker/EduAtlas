import type { LeadNotificationRecipient } from "@eduatlas/application";
import { getAdminAuth } from "@eduatlas/firebase/server";
import { DEV_AUTH_SEED_USERS } from "../auth/authentication-service";
import { getOwnerBindingRepository } from "../auth/owner-binding";
import {
  getOwnerDemoInstitutionId,
  isOwnerDemoInstitutionFallbackEnabled,
} from "../owner/owner-demo-context";

/**
 * Resolves which authenticated owner should receive Lead Received events.
 * Uses approved binding first; demo seed owner only when demo fallback is enabled.
 */
export async function resolveLeadNotificationRecipient(
  institutionId: string,
): Promise<LeadNotificationRecipient | null> {
  const binding = await getOwnerBindingRepository().findApprovedByInstitutionId(institutionId);
  if (binding) {
    const email = await readAccountEmail(binding.userId);
    return email ? { userId: binding.userId, email } : { userId: binding.userId };
  }

  if (
    isOwnerDemoInstitutionFallbackEnabled() &&
    institutionId.trim() === getOwnerDemoInstitutionId()
  ) {
    const demoOwner = DEV_AUTH_SEED_USERS[0];
    return {
      userId: demoOwner.uid,
      email: demoOwner.email,
    };
  }

  return null;
}

/** The owner's sign-in address. Without it the owner still gets the in-app notification. */
async function readAccountEmail(userId: string): Promise<string | undefined> {
  try {
    const record = await getAdminAuth().getUser(userId);
    return record.email?.trim() || undefined;
  } catch {
    return undefined;
  }
}
