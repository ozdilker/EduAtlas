"use server";

import { EDUATLAS_MAIL_FROM_DEFAULT, renderEmailTemplate } from "@eduatlas/application";
import { buildLeadRateLimitKeys } from "@eduatlas/application/leads";
import { createInstitutionId, InstitutionVerification } from "@eduatlas/domain";
import type { LeadFormActionState } from "@eduatlas/ui";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getInstitutionRepository } from "../institutions/repository";
import { getLeadRateLimiter, readLeadClientKey } from "../leads/lead-rate-limiter";
import { getEmailService } from "../notifications/repository";
import { resolveLeadNotificationRecipient } from "../notifications/resolve-lead-recipient";
import { listPublicJobPostings } from "./access";
import { saveJobApplication } from "./repository";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+0-9()\s-]{7,20}$/;

const fail = (message: string): LeadFormActionState => ({ ok: false, message });

export async function submitJobApplicationAction(
  _prevState: LeadFormActionState,
  formData: FormData,
): Promise<LeadFormActionState> {
  const text = (key: string) => String(formData.get(key) ?? "").trim();
  const institutionId = text("institutionId");
  const postingId = text("postingId");
  const name = text("name");
  const phone = text("phone");
  const email = text("email").toLowerCase();
  const message = text("message");

  if (text("website")) return fail("Gönderim reddedildi.");
  if (formData.get("consentAccepted") !== "true") return fail("KVKK onayı gerekli.");
  if (!name || name.length > 120) return fail("Adınızı yazın.");
  if (!PHONE_PATTERN.test(phone)) return fail("Geçerli bir telefon numarası yazın.");
  if (!EMAIL_PATTERN.test(email) || email.length > 200) {
    return fail("Geçerli bir e-posta adresi yazın.");
  }
  if (!message || message.length > 2000) return fail("Kendinizi kısaca tanıtın.");

  try {
    const institutionRepository = await getInstitutionRepository();
    const institution = await institutionRepository.getById(createInstitutionId(institutionId));
    if (!institution || institution.verification !== InstitutionVerification.Verified) {
      return fail("Bu ilan artık yayında değil.");
    }
    const posting = (await listPublicJobPostings(institutionId)).find(
      (item) => item.id === postingId,
    );
    if (!posting) return fail("Bu ilan artık yayında değil.");

    const now = new Date();
    const keys = buildLeadRateLimitKeys({ clientKey: await readLeadClientKey(), phone });
    const allowed = await getLeadRateLimiter()
      .consume(keys, now)
      .then((result) => result.allowed)
      // A limiter outage must not lose an application.
      .catch(() => true);
    if (!allowed) return fail("Çok fazla deneme yaptınız. Lütfen sonra tekrar deneyin.");

    await saveJobApplication({
      id: `app_${crypto.randomUUID().replaceAll("-", "")}`,
      institutionId,
      postingId,
      postingTitle: posting.title,
      name,
      phone,
      email,
      message,
      consentAcceptedAt: now.toISOString(),
      createdAt: now.toISOString(),
    });
    await notifyOwner(institutionId);
    return { ok: true, message: "Başvurunuz kuruma iletildi." };
  } catch (error) {
    console.warn(
      "[eduatlas] job application failed:",
      error instanceof Error ? error.message : error,
    );
    return fail("Başvurunuz kaydedilemedi. Lütfen daha sonra tekrar deneyin.");
  }
}

/** Fail-open. The mail carries no applicant data; the owner reads it in the panel. */
async function notifyOwner(institutionId: string): Promise<void> {
  try {
    const recipient = await resolveLeadNotificationRecipient(institutionId);
    if (!recipient?.email) return;
    const rendered = renderEmailTemplate({
      title: "EduAtlas — Yeni iş başvurusu",
      preview: "İlanınıza yeni bir başvuru geldi.",
      bodyLines: ["Merhaba,", "Yayındaki iş ilanınıza yeni bir başvuru geldi."],
      ctaLabel: "Başvuruyu görüntüle",
      ctaHref: `${getSeoSiteConfig().siteUrl.replace(/\/+$/, "")}/owner/jobs`,
    });
    const emailService = await getEmailService();
    await emailService.send({
      from: process.env.EDUATLAS_MAIL_FROM?.trim() || EDUATLAS_MAIL_FROM_DEFAULT,
      to: recipient.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
  } catch (error) {
    console.warn(
      "[eduatlas] job application mail failed:",
      error instanceof Error ? error.message : error,
    );
  }
}
