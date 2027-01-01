"use server";

import {
  isLeadRateLimitedError,
  isLeadSpamRejectedError,
  isLeadValidationError,
  LeadInstitutionNotFoundError,
  submitLead,
} from "@eduatlas/application";
import { LeadRole } from "@eduatlas/domain";
import type { LeadFormActionState } from "@eduatlas/ui";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { getNotificationService } from "@/server/notifications/repository";
import { resolveLeadNotificationRecipient } from "@/server/notifications/resolve-lead-recipient";
import { sendClaimInviteEmailAfterLead } from "@/server/notifications/send-claim-invite-email";
import { getLeadRepository } from "@/server/owner/lead-repository";
import { grantInstitutionContactUnlock } from "./contact-unlock-cookie";
import { getLeadRateLimiter, readLeadClientKey } from "./lead-rate-limiter";
import { leadSubmitFailureState, leadSubmitSuccessState } from "./lead-submit-result";

/**
 * Server action: institution page lead form → application service → repository.
 * Contact unlock cookie is set only after a successful lead persist.
 */
export async function submitInstitutionLeadAction(
  _prevState: LeadFormActionState,
  formData: FormData,
): Promise<LeadFormActionState> {
  const institutionId = String(formData.get("institutionId") ?? "").trim();
  const parentName = String(formData.get("parentName") ?? "");
  const phone = String(formData.get("phone") ?? "");
  const message = String(formData.get("message") ?? "");
  const honeypot = String(formData.get("website") ?? "");
  const consentAccepted = formData.get("consentAccepted") === "true";
  const role =
    formData.get("requestType") === LeadRole.JobApplicant ? LeadRole.JobApplicant : LeadRole.Parent;
  const email =
    role === LeadRole.JobApplicant ? String(formData.get("email") ?? "").trim() : undefined;
  if (email === "") {
    return leadSubmitFailureState("İş başvurusu için e-posta adresi gerekli.");
  }

  try {
    const [institutionRepository, leadRepository, notificationService] = await Promise.all([
      getInstitutionRepository(),
      getLeadRepository(),
      getNotificationService(),
    ]);

    const { rateLimitVerified } = await submitLead(
      {
        institutionId,
        parentName,
        phone,
        message,
        role,
        email,
        consentAccepted,
        honeypot,
        clientKey: await readLeadClientKey(),
      },
      {
        institutionRepository,
        leadRepository,
        rateLimiter: getLeadRateLimiter(),
        notificationService,
        resolveLeadRecipient: resolveLeadNotificationRecipient,
        sendClaimInviteEmail: sendClaimInviteEmailAfterLead,
      },
    );

    // Never reveal contact channels unless the limiter vouched for this submission.
    const contactUnlocked =
      rateLimitVerified && (await grantInstitutionContactUnlock(institutionId));
    return leadSubmitSuccessState(contactUnlocked);
  } catch (error) {
    if (isLeadSpamRejectedError(error)) {
      return leadSubmitFailureState("Gönderim reddedildi.");
    }
    if (isLeadRateLimitedError(error)) {
      return leadSubmitFailureState("Çok fazla deneme yaptınız. Lütfen sonra tekrar deneyin.");
    }
    if (isLeadValidationError(error)) {
      return leadSubmitFailureState(error.message);
    }
    if (error instanceof LeadInstitutionNotFoundError) {
      return leadSubmitFailureState("Kurum bulunamadı.");
    }

    return leadSubmitFailureState("Talebiniz kaydedilemedi. Lütfen daha sonra tekrar deneyin.");
  }
}
