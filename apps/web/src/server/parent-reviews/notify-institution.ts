import { EDUATLAS_MAIL_FROM_DEFAULT, sendParentReviewMail } from "@eduatlas/application";
import { createInstitutionId } from "@eduatlas/domain";
import {
  createFirestoreInstitutionPrivateContactRepository,
  getAdminFirestore,
} from "@eduatlas/firebase/server";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { getEmailService } from "@/server/notifications/repository";
import { resolveLeadNotificationRecipient } from "@/server/notifications/resolve-lead-recipient";
import { getParentReviewRepository } from "./repository";

/** Fail-open: approving a review must succeed even when the mail cannot go out. */
export async function notifyInstitutionAboutReview(institutionId: string): Promise<void> {
  try {
    const institutions = await getInstitutionRepository();
    const institution = await institutions.getById(createInstitutionId(institutionId));
    if (!institution) return;

    const owner = await resolveLeadNotificationRecipient(institutionId);
    const recipient = owner
      ? owner.email
      : ((await readPrivateEmail(institutionId)) ?? institution.contact.email);

    const result = await sendParentReviewMail(
      {
        institution,
        claimed: Boolean(owner),
        recipient,
        siteBaseUrl: getSeoSiteConfig().siteUrl,
        mailFrom: process.env.EDUATLAS_MAIL_FROM?.trim() || EDUATLAS_MAIL_FROM_DEFAULT,
      },
      {
        emailService: await getEmailService(),
        parentReviewRepository: await getParentReviewRepository(),
      },
    );
    if (result === "failed") console.warn("[parent-review-mail] not sent");
  } catch (error) {
    console.warn("[parent-review-mail] not sent", error instanceof Error ? error.name : "");
  }
}

async function readPrivateEmail(institutionId: string): Promise<string | undefined> {
  try {
    const contacts = createFirestoreInstitutionPrivateContactRepository(getAdminFirestore());
    return (await contacts.getByInstitutionId(institutionId))?.email;
  } catch {
    return undefined;
  }
}
