import {
  EDUATLAS_MAIL_FROM_DEFAULT,
  type EmailService,
  renderEmailTemplate,
} from "@eduatlas/application";
import { type Institution, type Lead, leadIdAsString } from "@eduatlas/domain";
import { getSeoSiteConfig } from "@/lib/seo-site";

/**
 * Tells a job applicant that the institution has not claimed its page, so the application
 * may not have reached it. The text holds nothing the visitor typed: the form is public
 * and the address is unverified.
 */
export async function sendJobApplicantNotice(
  input: { lead: Lead; institution: Institution },
  deps: { emailService: EmailService },
): Promise<void> {
  const to = input.lead.email?.trim();
  if (!to) return;

  const origin = getSeoSiteConfig().siteUrl.replace(/\/+$/, "");
  const pageHref = `${origin}/institutions/${encodeURIComponent(input.institution.slug)}`;
  const rendered = renderEmailTemplate({
    title: "EduAtlas — İş başvurunuz hakkında",
    preview: "Kurum henüz EduAtlas sayfasını sahiplenmedi.",
    bodyLines: [
      "Merhaba,",
      `EduAtlas üzerinden ${input.institution.name} için iş başvurusu gönderdiniz.`,
      "Bu kurum EduAtlas sayfasını henüz sahiplenmediği için başvurunuz kuruma ulaşmamış olabilir.",
      "Başvurunuzu kuruma doğrudan da iletmenizi öneririz. Varsa iletişim bilgilerine kurum sayfasından bakabilirsiniz.",
      "Bu başvuruyu siz göndermediyseniz bu e-postayı dikkate almayın.",
    ],
    ctaLabel: "Kurum sayfasını aç",
    ctaHref: pageHref,
  });

  await deps.emailService.send({
    from: process.env.EDUATLAS_MAIL_FROM?.trim() || EDUATLAS_MAIL_FROM_DEFAULT,
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    messageId: `job_applicant_notice_${leadIdAsString(input.lead.id)}`,
  });
}
