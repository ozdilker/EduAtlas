import {
  createInMemoryProfileCompletionMailStore,
  EDUATLAS_MAIL_FROM_DEFAULT,
  type ProfileCompletionMailStore,
  sendProfileCompletionEmail,
} from "@eduatlas/application";
import {
  getFirebaseServerEnv,
  isFirebaseAdminCertConfigured,
  shouldUseFirebaseEmulators,
} from "@eduatlas/config";
import { createInstitutionId } from "@eduatlas/domain";
import {
  createFirestoreProfileCompletionMailStore,
  getAdminFirestore,
} from "@eduatlas/firebase/server";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { getEmailService } from "@/server/notifications/repository";
import { resolveLeadNotificationRecipient } from "@/server/notifications/resolve-lead-recipient";

let store: ProfileCompletionMailStore | undefined;

function getStore(): ProfileCompletionMailStore {
  if (!store) {
    const env = getFirebaseServerEnv();
    const projectId = env.FIREBASE_ADMIN_PROJECT_ID ?? env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    const firebase =
      Boolean(projectId) &&
      (shouldUseFirebaseEmulators(env) ||
        isFirebaseAdminCertConfigured(env) ||
        Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS));
    store = firebase
      ? createFirestoreProfileCompletionMailStore(getAdminFirestore())
      : createInMemoryProfileCompletionMailStore();
  }
  return store;
}

/**
 * Call after an owner changed the profile or its images. Fail-open.
 * Recipient: the owner's sign-in address, otherwise the institution's own e-mail.
 */
export async function notifyProfileCompletion(institutionId: string): Promise<void> {
  try {
    const repository = await getInstitutionRepository();
    const institution = await repository.getById(createInstitutionId(institutionId));
    if (!institution) return;
    await sendProfileCompletionEmail(
      {
        institution,
        resolveRecipient: async () =>
          (await resolveLeadNotificationRecipient(institutionId))?.email ??
          institution.contact.email,
        siteBaseUrl: getSeoSiteConfig().siteUrl,
        mailFrom: process.env.EDUATLAS_MAIL_FROM?.trim() || EDUATLAS_MAIL_FROM_DEFAULT,
      },
      { emailService: await getEmailService(), store: getStore() },
    );
  } catch (error) {
    console.warn("[profile-completion-mail] skipped", {
      institutionId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}
