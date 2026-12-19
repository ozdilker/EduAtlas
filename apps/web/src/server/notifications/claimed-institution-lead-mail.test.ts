import { createInstitutionId } from "@eduatlas/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findApprovedByInstitutionId = vi.fn();
const getUser = vi.fn();
const sendInstitutionClaimInviteEmail = vi.fn();

vi.mock("../auth/owner-binding", () => ({
  getOwnerBindingRepository: () => ({ findApprovedByInstitutionId }),
}));
vi.mock("@eduatlas/firebase/server", () => ({
  getAdminAuth: () => ({ getUser }),
  getAdminFirestore: () => ({}),
  createFirestoreClaimInviteEmailRateLimitStore: () => ({}),
  createFirestoreMailDeliveryLogRepository: () => ({}),
}));
vi.mock("@eduatlas/application", () => ({
  createInMemoryClaimInviteEmailRateLimitStore: () => ({}),
  createInMemoryMailDeliveryLogRepository: () => ({}),
  EDUATLAS_MAIL_FROM_DEFAULT: "info@eduatlas.com",
  sendInstitutionClaimInviteEmail,
}));
vi.mock("@eduatlas/config", () => ({
  getFirebaseServerEnv: () => ({}),
  isFirebaseAdminCertConfigured: () => false,
  shouldUseFirebaseEmulators: () => false,
}));
vi.mock("@/server/notifications/repository", () => ({ getEmailService: async () => ({}) }));
vi.mock("@/server/claims/claim-invite-token-repository", () => ({
  getClaimInviteTokenRepository: async () => ({}),
}));
vi.mock("@/lib/seo-site", () => ({
  getSeoSiteConfig: () => ({ siteUrl: "https://example.test" }),
}));
vi.mock("../auth/authentication-service", () => ({ DEV_AUTH_SEED_USERS: [] }));
vi.mock("../owner/owner-demo-context", () => ({
  getOwnerDemoInstitutionId: () => "inst_demo",
  isOwnerDemoInstitutionFallbackEnabled: () => false,
}));

const { resolveLeadNotificationRecipient } = await import("./resolve-lead-recipient");
const { sendClaimInviteEmailAfterLead } = await import("./send-claim-invite-email");

const lead = {} as never;
const institution = { id: createInstitutionId("inst_a") } as never;

describe("lead e-mail for claimed institutions", () => {
  beforeEach(() => {
    findApprovedByInstitutionId.mockReset();
    getUser.mockReset();
    sendInstitutionClaimInviteEmail.mockReset();
  });

  it("addresses the approved owner's account e-mail", async () => {
    findApprovedByInstitutionId.mockResolvedValue({ userId: "u1" });
    getUser.mockResolvedValue({ email: "owner@example.test" });

    expect(await resolveLeadNotificationRecipient("inst_a")).toEqual({
      userId: "u1",
      email: "owner@example.test",
    });
    expect(getUser).toHaveBeenCalledWith("u1");
  });

  it("still notifies in app when the account lookup fails or has no e-mail", async () => {
    findApprovedByInstitutionId.mockResolvedValue({ userId: "u1" });
    getUser.mockRejectedValueOnce(new Error("auth unavailable"));
    getUser.mockResolvedValue({});

    expect(await resolveLeadNotificationRecipient("inst_a")).toEqual({ userId: "u1" });
    expect(await resolveLeadNotificationRecipient("inst_a")).toEqual({ userId: "u1" });
  });

  it("does not invite an already claimed institution to claim itself", async () => {
    findApprovedByInstitutionId.mockResolvedValue({ userId: "u1" });

    await sendClaimInviteEmailAfterLead({ lead, institution });

    expect(findApprovedByInstitutionId).toHaveBeenCalledWith("inst_a");
    expect(sendInstitutionClaimInviteEmail).not.toHaveBeenCalled();
  });

  it("keeps inviting unclaimed institutions", async () => {
    findApprovedByInstitutionId.mockResolvedValue(null);
    sendInstitutionClaimInviteEmail.mockResolvedValue({ status: "sent" });

    await sendClaimInviteEmailAfterLead({ lead, institution });

    expect(sendInstitutionClaimInviteEmail).toHaveBeenCalledTimes(1);
  });
});
