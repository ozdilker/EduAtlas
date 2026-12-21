import {
  ClaimApplicantRole,
  type ClaimRequest,
  type Institution,
  institutionIdAsString,
} from "@eduatlas/domain";
import type { EmailService } from "./email-service";
import { renderEmailTemplate } from "./email-templates";

/** What happened that the platform operator should hear about. */
export type OperatorAlert =
  | Readonly<{ kind: "claim_request"; claimRequest: ClaimRequest; institution: Institution | null }>
  | Readonly<{ kind: "institution_account"; accountId: string; name: string; email: string }>
  | Readonly<{
      kind: "ad_application";
      applicationId: string;
      institutionName: string;
      packageName: string;
    }>
  | Readonly<{
      kind: "parent_review";
      target: "review" | "reply";
      reviewId: string;
      institution: Institution;
      text: string;
    }>;

const ROLE_LABELS: Record<ClaimApplicantRole, string> = {
  [ClaimApplicantRole.Owner]: "Kurum sahibi",
  [ClaimApplicantRole.Principal]: "Müdür / yönetici",
  [ClaimApplicantRole.Admissions]: "Kayıt / danışmanlık",
  [ClaimApplicantRole.Marketing]: "Pazarlama / iletişim",
  [ClaimApplicantRole.Other]: "Diğer",
};

export type SendOperatorAlertEmailInput = {
  alert: OperatorAlert;
  /** Operator mailboxes; blanks and duplicates are ignored. */
  recipients: readonly string[];
  siteBaseUrl: string;
  mailFrom?: string;
};

/**
 * Tells the operator about a claim request or a new institution account.
 * Fail-open: never throws, and one failing mailbox does not stop the others.
 */
export async function sendOperatorAlertEmail(
  input: SendOperatorAlertEmailInput,
  deps: { emailService: EmailService },
): Promise<Readonly<{ sent: number; failed: number }>> {
  const recipients = [
    ...new Set(input.recipients.map((value) => value.trim().toLowerCase()).filter(Boolean)),
  ];
  let sent = 0;
  let failed = 0;

  for (const [index, to] of recipients.entries()) {
    try {
      const { messageId, ...content } = describeAlert(input.alert, input.siteBaseUrl);
      const rendered = renderEmailTemplate(content);
      await deps.emailService.send({
        ...(input.mailFrom?.trim() ? { from: input.mailFrom.trim() } : {}),
        to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        messageId: `${messageId}_${index}`,
      });
      sent += 1;
    } catch {
      failed += 1;
    }
  }

  return Object.freeze({ sent, failed });
}

function describeAlert(alert: OperatorAlert, siteBaseUrl: string) {
  const origin = siteBaseUrl.replace(/\/+$/, "");

  if (alert.kind === "institution_account") {
    return {
      messageId: `institution_account_${alert.accountId}`,
      title: `Yeni kurum hesabı: ${alert.name}`,
      preview: "EduAtlas'ta yeni bir kurum hesabı açıldı.",
      bodyLines: [
        "Kurum sahibi olarak yeni bir hesap açıldı.",
        `Ad: ${alert.name}`,
        `E-posta: ${alert.email}`,
        "Hesap henüz bir kuruma bağlı değil. Sahiplenme talebi gelirse ayrıca mail alırsınız.",
      ],
    };
  }

  if (alert.kind === "ad_application") {
    return {
      messageId: `ad_application_${alert.applicationId}`,
      title: `Onay bekleyen reklam: ${alert.institutionName}`,
      preview: "Yeni bir reklam başvurusu onayınızı bekliyor.",
      bodyLines: [`Kurum: ${alert.institutionName}`, `Paket: ${alert.packageName}`],
      ctaLabel: "Başvuruyu incele",
      ctaHref: `${origin}/admin/ads`,
    };
  }

  if (alert.kind === "parent_review") {
    const what = alert.target === "reply" ? "kurum yanıtı" : "veli yorumu";
    return {
      messageId: `parent_review_${alert.target}_${alert.reviewId}`,
      title: `Onay bekleyen ${what}: ${alert.institution.name}`,
      preview: `Yeni bir ${what} onayınızı bekliyor.`,
      bodyLines: [`Kurum: ${alert.institution.name}`, `Metin: ${alert.text}`],
      ctaLabel: "Yorumu incele",
      ctaHref: `${origin}/admin/parent-reviews`,
    };
  }

  const { claimRequest, institution } = alert;
  const institutionName = institution?.name ?? institutionIdAsString(claimRequest.institutionId);
  return {
    messageId: `claim_alert_${claimRequest.id.value}`,
    title: `Sahiplenme talebi: ${institutionName}`,
    preview: "Bir kurum sayfasını sahiplenmek istiyor. Onayınızı bekliyor.",
    bodyLines: [
      `Kurum: ${institutionName}`,
      ...(institution
        ? [`Kurum sayfası: ${origin}/institutions/${encodeURIComponent(institution.slug)}`]
        : []),
      `Başvuran: ${claimRequest.applicantName}`,
      `Görevi: ${ROLE_LABELS[claimRequest.role]}`,
      `Telefon: ${claimRequest.phone}`,
      `E-posta: ${claimRequest.email}`,
      `Mesaj: ${claimRequest.message.trim() || "(mesaj yok)"}`,
      ...(claimRequest.evidenceUrl ? [`Kanıt bağlantısı: ${claimRequest.evidenceUrl}`] : []),
    ],
    ctaLabel: "Talebi incele",
    ctaHref: `${origin}/admin/acquisition`,
  };
}
