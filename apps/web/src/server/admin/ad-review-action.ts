"use server";

import {
  EDUATLAS_MAIL_FROM_DEFAULT,
  renderEmailTemplate,
  reviewAdApplication,
} from "@eduatlas/application";
import { redirect } from "next/navigation";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getAdSalesRepository } from "@/server/advertising/repository";
import { requireAdminSession } from "@/server/auth/current-session";
import { getEmailService } from "@/server/notifications/repository";

export async function reviewAdApplicationAction(formData: FormData): Promise<void> {
  await requireAdminSession();
  const approve = formData.get("decision") === "approve";
  let notice = approve ? "Başvuru onaylandı." : "Başvuru reddedildi.";
  try {
    const application = await reviewAdApplication(
      {
        id: String(formData.get("id") ?? ""),
        approve,
        note: String(formData.get("note") ?? ""),
      },
      { sales: getAdSalesRepository() },
    );
    try {
      const rendered = renderEmailTemplate({
        title: approve ? "Reklamınız onaylandı" : "Reklamınız onaylanmadı",
        preview: "Reklam başvurunuz değerlendirildi.",
        bodyLines: [
          approve
            ? "Ödemeyi tamamladığınızda reklamınız 30 gün boyunca yayınlanır."
            : "Görseli veya bağlantıyı düzeltip yeniden başvurabilirsiniz.",
          ...(application.reviewNote ? [`Not: ${application.reviewNote}`] : []),
        ],
        ctaLabel: "Reklam sayfasını aç",
        ctaHref: `${getSeoSiteConfig().siteUrl.replace(/\/+$/, "")}/owner/ads`,
      });
      const emailService = await getEmailService();
      await emailService.send({
        from: process.env.EDUATLAS_MAIL_FROM?.trim() || EDUATLAS_MAIL_FROM_DEFAULT,
        to: application.ownerEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        messageId: `ad_review_${application.id}`,
      });
    } catch {
      notice += " E-posta gönderilemedi.";
    }
  } catch (error) {
    notice = error instanceof Error ? error.message : "Başvuru güncellenemedi.";
  }
  redirect(`/admin/ads?notice=${encodeURIComponent(notice)}`);
}
