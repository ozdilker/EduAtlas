import { createClaimRequest } from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import type { EmailService, SendEmailInput } from "./email-service";
import { sendOperatorAlertEmail } from "./send-operator-alert-email";

function fakeEmailService(failFor?: string) {
  const sent: SendEmailInput[] = [];
  const service: EmailService = {
    providerName: "fake",
    async send(input) {
      if (input.to === failFor) throw new Error("smtp down");
      sent.push(input);
      return { messageId: input.messageId ?? "m", accepted: true };
    },
  };
  return { service, sent };
}

const claimRequest = createClaimRequest({
  id: "claim_1",
  institutionId: "inst_1",
  applicantName: "Ayşe Yılmaz",
  role: "principal",
  phone: "05320000000",
  email: "mudur@example.com",
  message: "Sayfayı yönetmek istiyoruz.",
  status: "pending",
  createdAt: "2026-12-08T10:00:00.000Z",
  updatedAt: "2026-12-08T10:00:00.000Z",
});

describe("sendOperatorAlertEmail", () => {
  it("mails every operator mailbox once with the claim details", async () => {
    const { service, sent } = fakeEmailService();

    const result = await sendOperatorAlertEmail(
      {
        alert: { kind: "claim_request", claimRequest, institution: null },
        recipients: ["owner@example.com", "info@example.com", "OWNER@example.com", ""],
        siteBaseUrl: "https://example.com/",
      },
      { emailService: service },
    );

    expect(result).toEqual({ sent: 2, failed: 0 });
    expect(sent.map((mail) => mail.to)).toEqual(["owner@example.com", "info@example.com"]);
    expect(sent[0]?.subject).toBe("Sahiplenme talebi: inst_1");
    expect(sent[0]?.text).toContain("Müdür / yönetici");
    expect(sent[0]?.text).toContain("https://example.com/admin/acquisition");
  });

  it("keeps going when one mailbox fails", async () => {
    const { service, sent } = fakeEmailService("owner@example.com");

    const result = await sendOperatorAlertEmail(
      {
        alert: {
          kind: "institution_account",
          accountId: "uid_1",
          name: "Deneme Koleji",
          email: "kurum@example.com",
        },
        recipients: ["owner@example.com", "info@example.com"],
        siteBaseUrl: "https://example.com",
      },
      { emailService: service },
    );

    expect(result).toEqual({ sent: 1, failed: 1 });
    expect(sent[0]?.subject).toBe("Yeni kurum hesabı: Deneme Koleji");
  });
});
