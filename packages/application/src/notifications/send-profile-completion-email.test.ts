import { createInstitution, InstitutionStatus } from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import type { EmailService, SendEmailInput } from "./email-service";
import {
  createInMemoryProfileCompletionMailStore,
  sendProfileCompletionEmail,
} from "./send-profile-completion-email";

const base = {
  id: "inst_done_1",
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
} as const;

const complete = createInstitution({
  ...base,
  longDescription: "Uzun tanıtım metni.",
  socialLinks: {
    websiteUrl: "https://ornek.test",
    instagramUrl: "https://instagram.com/ornek",
  },
  logoUrl: "https://ornek.test/logo.png",
  galleryImages: ["https://ornek.test/1.jpg"],
  programsSummary: "İngilizce",
  amenities: ["library"],
});
const incomplete = createInstitution(base);

function setup(fail = false) {
  const sent: SendEmailInput[] = [];
  const state = { fail };
  const emailService: EmailService = {
    providerName: "fake",
    async send(input) {
      if (state.fail) throw new Error("smtp down");
      sent.push(input);
      return { messageId: "m1", accepted: true };
    },
  };
  return { sent, state, emailService, store: createInMemoryProfileCompletionMailStore() };
}

const input = (institution = complete, recipient: string | undefined = "sahip@ornek.test") => ({
  institution,
  resolveRecipient: async () => recipient,
  siteBaseUrl: "https://eduatlas.com.tr/",
});

describe("sendProfileCompletionEmail", () => {
  it("congratulates once, even when saves arrive together", async () => {
    const deps = setup();

    const results = await Promise.all([
      sendProfileCompletionEmail(input(), deps),
      sendProfileCompletionEmail(input(), deps),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(["sent", "skipped"]);
    expect(deps.sent).toHaveLength(1);
    expect(deps.sent[0]?.to).toBe("sahip@ornek.test");
    expect(deps.sent[0]?.subject).toContain("%100");
    expect(deps.sent[0]?.text).toContain("Örnek Kolej");
    expect(deps.sent[0]?.text).toContain("https://eduatlas.com.tr/institutions/ornek-kolej");
  });

  it("stays silent below 100 percent", async () => {
    const deps = setup();

    await expect(sendProfileCompletionEmail(input(incomplete), deps)).resolves.toEqual({
      status: "skipped",
      skipReason: "incomplete",
    });
    expect(deps.sent).toHaveLength(0);
  });

  it("tries again later when there was no recipient or delivery failed", async () => {
    const deps = setup(true);

    await expect(sendProfileCompletionEmail(input(complete, ""), deps)).resolves.toMatchObject({
      skipReason: "missing_recipient",
    });
    await expect(sendProfileCompletionEmail(input(), deps)).resolves.toEqual({ status: "failed" });

    deps.state.fail = false;
    await expect(sendProfileCompletionEmail(input(), deps)).resolves.toEqual({ status: "sent" });
  });
});
