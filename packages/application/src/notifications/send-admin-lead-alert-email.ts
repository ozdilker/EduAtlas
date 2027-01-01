import { randomBytes } from "node:crypto";
import {
  createMailDeliveryLog,
  type Institution,
  institutionIdAsString,
  type Lead,
  leadIdAsString,
  LeadRole,
} from "@eduatlas/domain";
import type { EmailService } from "./email-service";
import { renderEmailTemplate } from "./email-templates";
import type { MailDeliveryLogRepository } from "./mail-delivery-log-repository";

export const MAIL_NOTIFICATION_KIND_ADMIN_LEAD_ALERT = "admin_lead_alert";

export type SendAdminLeadAlertEmailInput = {
  lead: Lead;
  institution: Institution;
  /** Platform operator mailbox. */
  to: string;
  /** Why the institution itself did not receive a mail. */
  reason: "missing_institution_email" | "institution_mail_failed";
  siteBaseUrl: string;
  mailFrom?: string;
  now?: string;
};

/**
 * Fail-open fallback: when an institution cannot be e-mailed, hand the request to the
 * platform operator so it is never silently lost. No rate limit: every request matters.
 */
export async function sendAdminLeadAlertEmail(
  input: SendAdminLeadAlertEmailInput,
  deps: { emailService: EmailService; mailDeliveryLogRepository: MailDeliveryLogRepository },
): Promise<Readonly<{ status: "sent" | "failed" | "skipped" }>> {
  const to = input.to.trim();
  if (!to) return Object.freeze({ status: "skipped" });

  const { lead, institution } = input;
  const leadId = leadIdAsString(lead.id);
  const origin = input.siteBaseUrl.replace(/\/+$/, "");
  let status: "sent" | "failed" = "sent";
  let errorMessage: string | undefined;

  try {
    const isJobApplication = lead.role === LeadRole.JobApplicant;
    const sender = isJobApplication ? "Başvuran" : "Veli";
    const rendered = renderEmailTemplate({
      title: `${isJobApplication ? "İş başvurusu" : "Bilgi talebi"} iletilemedi: ${institution.name}`,
      preview: "Bu talebi kuruma sizin iletmeniz gerekiyor.",
      bodyLines: [
        input.reason === "missing_institution_email"
          ? "Kurumun kayıtlı e-posta adresi yok, bu yüzden talep kuruma mail olarak gitmedi."
          : "Kuruma mail gönderimi başarısız oldu.",
        `Kurum: ${institution.name}`,
        `Kurum telefonu: ${institution.contact.phone?.trim() || "kayıtlı değil"}`,
        `Kurum sayfası: ${origin}/institutions/${encodeURIComponent(institution.slug)}`,
        `${sender}: ${lead.parentName}`,
        `${sender} telefonu: ${lead.phone}`,
        `Mesaj: ${lead.message.trim() || "(mesaj yok)"}`,
      ],
    });
    await deps.emailService.send({
      ...(input.mailFrom?.trim() ? { from: input.mailFrom.trim() } : {}),
      to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      messageId: `lead_alert_${leadId}`,
    });
  } catch (error) {
    status = "failed";
    errorMessage = error instanceof Error ? error.message : String(error);
  }

  try {
    await deps.mailDeliveryLogRepository.save(
      createMailDeliveryLog({
        id: `mdl_${randomBytes(12).toString("hex")}`,
        leadId,
        institutionId: institutionIdAsString(institution.id),
        status,
        provider: deps.emailService.providerName?.trim() || "unknown",
        attemptedAt: input.now ?? new Date().toISOString(),
        notificationKind: MAIL_NOTIFICATION_KIND_ADMIN_LEAD_ALERT,
        errorMessage,
      }),
    );
  } catch {
    // Logging must never break the lead flow.
  }

  return Object.freeze({ status });
}
