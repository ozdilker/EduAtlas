import { type Institution, institutionIdAsString } from "@eduatlas/domain";
import { EDUATLAS_MAIL_FROM_DEFAULT, type EmailService } from "../notifications/email-service";
import { renderEmailTemplate } from "../notifications/email-templates";
import type { ParentReviewRepository } from "./parent-review-repository";

export const PARENT_REVIEW_INVITE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export type ParentReviewMailResult = "owner" | "invite" | "skipped" | "failed";

/**
 * Tells the institution that a review went public: the owner when claimed, otherwise an
 * invitation to claim (at most weekly). Fail-open, and the text of the review stays on the page.
 */
export async function sendParentReviewMail(
  input: Readonly<{
    institution: Institution;
    claimed: boolean;
    recipient: string | undefined;
    siteBaseUrl: string;
    mailFrom?: string;
    now?: string;
  }>,
  deps: { emailService: EmailService; parentReviewRepository: ParentReviewRepository },
): Promise<ParentReviewMailResult> {
  const to = input.recipient?.trim();
  if (!to) return "skipped";

  try {
    const institutionId = institutionIdAsString(input.institution.id);
    const origin = input.siteBaseUrl.replace(/\/+$/, "");
    const now = input.now ?? new Date().toISOString();
    const summary = await deps.parentReviewRepository.getSummary(institutionId);

    if (!input.claimed && summary?.lastInviteAt) {
      const elapsed = Date.parse(now) - Date.parse(summary.lastInviteAt);
      if (elapsed < PARENT_REVIEW_INVITE_INTERVAL_MS) return "skipped";
    }

    const name = input.institution.name;
    const rendered = renderEmailTemplate(
      input.claimed
        ? {
            title: `${name} için yeni veli yorumu`,
            preview: "Kurum sayfanızda yeni bir veli yorumu yayınlandı.",
            bodyLines: [
              "Merhaba,",
              `${name} sayfasında yeni bir veli yorumu yayınlandı.`,
              "Yorumu panelinizden görebilir ve yanıtlayabilirsiniz.",
            ],
            ctaLabel: "Yorumu gör ve yanıtla",
            ctaHref: `${origin}/owner/reviews`,
          }
        : {
            title: `Bir veli ${name} hakkında yorum yaptı`,
            preview: "Yorumu görün; sayfanızı ücretsiz sahiplenip yanıtlayın.",
            bodyLines: [
              "Merhaba,",
              `EduAtlas'taki ${name} sayfasında bir veli yorumu yayınlandı.`,
              "Sayfanızı ücretsiz sahiplenirseniz onaydan sonra yorumu yanıtlayabilir ve bilgilerinizi güncelleyebilirsiniz.",
              'Bu maili kurumunuzun herkese açık e-posta adresine gönderdik. Yeni mail istemiyorsanız "istemiyorum" yazıp yanıtlayın.',
            ],
            ctaLabel: "Yorumu görün",
            ctaHref: `${origin}/institutions/${encodeURIComponent(input.institution.slug)}`,
          },
    );

    await deps.emailService.send({
      from: input.mailFrom?.trim() || EDUATLAS_MAIL_FROM_DEFAULT,
      to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      messageId: `parent_review_${institutionId}_${Date.parse(now)}`,
    });

    if (!input.claimed) {
      await deps.parentReviewRepository.saveSummary({
        institutionId,
        count: summary?.count ?? 0,
        ratingSum: summary?.ratingSum ?? 0,
        lastInviteAt: now,
      });
    }
    return input.claimed ? "owner" : "invite";
  } catch {
    return "failed";
  }
}
