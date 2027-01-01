import {
  createInMemoryClaimInviteEmailRateLimitStore,
  createInMemoryMailDeliveryLogRepository,
  EDUATLAS_MAIL_FROM_DEFAULT,
  sendAdminLeadAlertEmail,
  sendInstitutionClaimInviteEmail,
  type ClaimInviteEmailRateLimitStore,
  type MailDeliveryLogRepository,
} from "@eduatlas/application";
import { type Institution, institutionIdAsString, type Lead, LeadRole } from "@eduatlas/domain";
import {
  getFirebaseServerEnv,
  isFirebaseAdminCertConfigured,
  shouldUseFirebaseEmulators,
} from "@eduatlas/config";
import {
  createFirestoreClaimInviteEmailRateLimitStore,
  createFirestoreMailDeliveryLogRepository,
  getAdminFirestore,
} from "@eduatlas/firebase/server";
import { getOwnerBindingRepository } from "../auth/owner-binding";
import { getEmailService } from "@/server/notifications/repository";
import { getClaimInviteTokenRepository } from "@/server/claims/claim-invite-token-repository";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { sendJobApplicantNotice } from "./send-job-applicant-notice";

let mailDeliveryLogRepositoryPromise: Promise<MailDeliveryLogRepository> | undefined;
let rateLimitStorePromise: Promise<ClaimInviteEmailRateLimitStore> | undefined;

function canUseFirebaseBackend(): boolean {
  const env = getFirebaseServerEnv();
  const projectId = env.FIREBASE_ADMIN_PROJECT_ID ?? env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    return false;
  }
  if (shouldUseFirebaseEmulators(env)) {
    return true;
  }
  return isFirebaseAdminCertConfigured(env) || Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
}

export function getMailDeliveryLogRepository(): Promise<MailDeliveryLogRepository> {
  if (!mailDeliveryLogRepositoryPromise) {
    mailDeliveryLogRepositoryPromise = Promise.resolve(
      canUseFirebaseBackend()
        ? createFirestoreMailDeliveryLogRepository(getAdminFirestore())
        : createInMemoryMailDeliveryLogRepository(),
    );
  }
  return mailDeliveryLogRepositoryPromise;
}

export function getClaimInviteEmailRateLimitStore(): Promise<ClaimInviteEmailRateLimitStore> {
  if (!rateLimitStorePromise) {
    rateLimitStorePromise = Promise.resolve(
      canUseFirebaseBackend()
        ? createFirestoreClaimInviteEmailRateLimitStore(getAdminFirestore())
        : createInMemoryClaimInviteEmailRateLimitStore(),
    );
  }
  return rateLimitStorePromise;
}

/**
 * Fail-open claim-invite sender wired for submitLead.
 * From address is always info@eduatlas.com (override via EDUATLAS_MAIL_FROM).
 * When the institution cannot be e-mailed, the request goes to the operator mailbox
 * (EDUATLAS_LEAD_ALERT_EMAIL, otherwise the SMTP account itself).
 */
export async function sendClaimInviteEmailAfterLead(input: {
  lead: Lead;
  institution: Institution;
}): Promise<void> {
  // A claimed institution's owner is told about the lead directly; never invite them to claim.
  const owner = await getOwnerBindingRepository().findApprovedByInstitutionId(
    institutionIdAsString(input.institution.id),
  );
  if (owner) {
    return;
  }

  if (input.lead.role === LeadRole.JobApplicant) {
    // Fail-open: the institution's own mail below must still go out.
    try {
      await sendJobApplicantNotice(input, { emailService: await getEmailService() });
    } catch (error) {
      console.warn(
        "[eduatlas] job applicant notice failed:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  const [emailService, claimInviteTokenRepository, mailDeliveryLogRepository, rateLimitStore] =
    await Promise.all([
      getEmailService(),
      getClaimInviteTokenRepository(),
      getMailDeliveryLogRepository(),
      getClaimInviteEmailRateLimitStore(),
    ]);

  const site = getSeoSiteConfig();
  const mailFrom = process.env.EDUATLAS_MAIL_FROM?.trim() || EDUATLAS_MAIL_FROM_DEFAULT;

  const invite = await sendInstitutionClaimInviteEmail(
    {
      lead: input.lead,
      institution: input.institution,
      siteBaseUrl: site.siteUrl,
      mailFrom,
    },
    {
      emailService,
      claimInviteTokenRepository,
      mailDeliveryLogRepository,
      rateLimitStore,
    },
  );

  const missingEmail = invite.skipReason === "missing_institution_email";
  if (!missingEmail && invite.status !== "failed") {
    return;
  }
  await sendAdminLeadAlertEmail(
    {
      lead: input.lead,
      institution: input.institution,
      to: process.env.EDUATLAS_LEAD_ALERT_EMAIL?.trim() || process.env.SMTP_USER?.trim() || "",
      reason: missingEmail ? "missing_institution_email" : "institution_mail_failed",
      siteBaseUrl: site.siteUrl,
      mailFrom,
    },
    { emailService, mailDeliveryLogRepository },
  );
}
