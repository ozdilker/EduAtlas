import {
  EDUATLAS_MAIL_FROM_DEFAULT,
  type OperatorAlert,
  sendOperatorAlertEmail,
} from "@eduatlas/application";
import { type ClaimRequest, DEFAULT_ORGANIZATION_CONTACT_EMAIL } from "@eduatlas/domain";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { getEmailService } from "@/server/notifications/repository";

/**
 * Fail-open operator notice, sent to the operator mailbox
 * (EDUATLAS_LEAD_ALERT_EMAIL, otherwise the SMTP account) and to the public info address.
 */
export async function notifyOperator(alert: OperatorAlert): Promise<void> {
  try {
    const result = await sendOperatorAlertEmail(
      {
        alert,
        recipients: [
          process.env.EDUATLAS_LEAD_ALERT_EMAIL?.trim() || process.env.SMTP_USER?.trim() || "",
          DEFAULT_ORGANIZATION_CONTACT_EMAIL,
        ],
        siteBaseUrl: getSeoSiteConfig().siteUrl,
        mailFrom: process.env.EDUATLAS_MAIL_FROM?.trim() || EDUATLAS_MAIL_FROM_DEFAULT,
      },
      { emailService: await getEmailService() },
    );
    if (result.failed > 0) {
      console.warn(`[operator-alert] ${alert.kind}: ${result.failed} mail(s) failed`);
    }
  } catch (error) {
    console.warn(
      `[operator-alert] ${alert.kind} not sent`,
      error instanceof Error ? error.name : "",
    );
  }
}

export async function notifyOperatorAboutClaim(claimRequest: ClaimRequest): Promise<void> {
  let institution = null;
  try {
    const repository = await getInstitutionRepository();
    institution = await repository.getById(claimRequest.institutionId);
  } catch {
    // The mail still goes out with the institution id.
  }
  await notifyOperator({ kind: "claim_request", claimRequest, institution });
}
