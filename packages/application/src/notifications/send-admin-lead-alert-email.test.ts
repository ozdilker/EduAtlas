import {
  createInstitution,
  createLead,
  InstitutionStatus,
  LeadRole,
  LeadStatus,
} from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import type { EmailService, SendEmailInput } from "./email-service";
import { createInMemoryMailDeliveryLogRepository } from "./in-memory-mail-delivery";
import { sendAdminLeadAlertEmail } from "./send-admin-lead-alert-email";

const institution = createInstitution({
  id: "inst_alert_1",
  name: "Örnek Kolej",
  slug: "ornek-kolej",
  primaryType: "private_school",
  status: InstitutionStatus.Published,
  location: { cityId: "city_istanbul", districtId: "dist_kadikoy", address: "Kadıköy" },
  contact: { phone: "+90 216 000 00 00" },
  shortDescription: "Test kurum kısa açıklaması buraya yazılır.",
  createdAt: "2026-07-01T09:00:00.000Z",
  updatedAt: "2026-07-01T09:00:00.000Z",
  publishedAt: "2026-07-01T09:00:00.000Z",
});

const lead = createLead({
  id: "lead_alert_1",
  institutionId: "inst_alert_1",
  parentName: "Ayşe Yılmaz",
  phone: "+90 532 000 00 00",
  message: "<script>x</script> Bilgi almak istiyorum",
  role: LeadRole.Parent,
  status: LeadStatus.New,
  consentAcceptedAt: "2026-07-29T10:00:00.000Z",
  consentPolicyVersion: "kvkk-lead-v1",
  createdAt: "2026-07-29T10:00:00.000Z",
  updatedAt: "2026-07-29T10:00:00.000Z",
});

function setup(fail = false) {
  const sent: SendEmailInput[] = [];
  const emailService: EmailService = {
    providerName: "fake",
    async send(input) {
      if (fail) throw new Error("smtp down");
      sent.push(input);
      return { messageId: "m1", accepted: true };
    },
  };
  return {
    sent,
    emailService,
    mailDeliveryLogRepository: createInMemoryMailDeliveryLogRepository(),
  };
}

const input = {
  lead,
  institution,
  to: "yonetici@example.test",
  reason: "missing_institution_email" as const,
  siteBaseUrl: "https://eduatlas.com.tr/",
};

describe("sendAdminLeadAlertEmail", () => {
  it("mails the request and both phone numbers to the operator", async () => {
    const deps = setup();

    const result = await sendAdminLeadAlertEmail(input, deps);

    expect(result.status).toBe("sent");
    expect(deps.sent).toHaveLength(1);
    const mail = deps.sent[0]!;
    expect(mail.to).toBe("yonetici@example.test");
    expect(mail.subject).toContain("Örnek Kolej");
    expect(mail.text).toContain("Ayşe Yılmaz");
    expect(mail.text).toContain("+90 532 000 00 00");
    expect(mail.text).toContain("+90 216 000 00 00");
    expect(mail.text).toContain("https://eduatlas.com.tr/institutions/ornek-kolej");
    expect(mail.text).toContain("e-posta adresi yok");
    expect(mail.html).not.toContain("<script>");
  });

  it("never throws when delivery fails", async () => {
    await expect(sendAdminLeadAlertEmail(input, setup(true))).resolves.toEqual({
      status: "failed",
    });
  });

  it("skips without a recipient", async () => {
    const deps = setup();

    const result = await sendAdminLeadAlertEmail({ ...input, to: "  " }, deps);

    expect(result.status).toBe("skipped");
    expect(deps.sent).toHaveLength(0);
  });
});
