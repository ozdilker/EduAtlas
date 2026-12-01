import { describe, expect, it } from "vitest";
import { resolveInstitutionPremiumFlag } from "./premium-flag";
import {
  BillingPeriod,
  createInstitutionSubscription,
  isSubscriptionEntitled,
  SubscriptionStatus,
} from "./subscription";
import {
  addUtcDays,
  computeSubscriptionPeriodEnd,
  resolveRenewalPeriodStart,
} from "./subscription-period";

const now = new Date("2026-11-09T12:00:00.000Z");

function sub(overrides: Partial<Parameters<typeof createInstitutionSubscription>[0]> = {}) {
  return createInstitutionSubscription({
    id: "inst_1",
    institutionId: "inst_1",
    planCode: "pro",
    status: SubscriptionStatus.Active,
    currentPeriodStart: "2026-10-01T12:00:00.000Z",
    currentPeriodEnd: "2026-12-01T12:00:00.000Z",
    paymentProvider: "paytr",
    ...overrides,
  });
}

describe("isSubscriptionEntitled", () => {
  it("grants access for active subscription with future currentPeriodEnd", () => {
    expect(isSubscriptionEntitled(sub(), now)).toBe(true);
  });

  it("denies access for active subscription with past currentPeriodEnd", () => {
    expect(isSubscriptionEntitled(sub({ currentPeriodEnd: "2026-09-01T12:00:00.000Z" }), now)).toBe(
      false,
    );
  });

  it("denies access for active subscription missing currentPeriodEnd", () => {
    expect(
      isSubscriptionEntitled(
        createInstitutionSubscription({
          id: "inst_1",
          institutionId: "inst_1",
          planCode: "pro",
          status: SubscriptionStatus.Active,
          paymentProvider: "paytr",
        }),
        now,
      ),
    ).toBe(false);
  });

  it("denies access for trialing without trialEndsAt", () => {
    expect(
      isSubscriptionEntitled(
        createInstitutionSubscription({
          id: "inst_1",
          institutionId: "inst_1",
          planCode: "premium",
          status: SubscriptionStatus.Trialing,
          paymentProvider: "none",
        }),
        now,
      ),
    ).toBe(false);
  });

  it("denies access for trialing with past trialEndsAt", () => {
    expect(
      isSubscriptionEntitled(
        sub({
          status: SubscriptionStatus.Trialing,
          trialEndsAt: "2026-10-01T12:00:00.000Z",
          currentPeriodEnd: undefined,
        }),
        now,
      ),
    ).toBe(false);
  });

  it("grants access for trialing with future trialEndsAt", () => {
    expect(
      isSubscriptionEntitled(
        sub({
          status: SubscriptionStatus.Trialing,
          trialEndsAt: "2026-12-01T12:00:00.000Z",
        }),
        now,
      ),
    ).toBe(true);
  });

  it("denies canceled and expired", () => {
    expect(isSubscriptionEntitled(sub({ status: SubscriptionStatus.Canceled }), now)).toBe(false);
    expect(isSubscriptionEntitled(sub({ status: SubscriptionStatus.Expired }), now)).toBe(false);
  });
});

describe("resolveRenewalPeriodStart", () => {
  it("continues from future existing end", () => {
    const start = resolveRenewalPeriodStart("2026-12-01T12:00:00.000Z", now);
    expect(start.toISOString()).toBe("2026-12-01T12:00:00.000Z");
  });

  it("starts from now when existing end is past", () => {
    const start = resolveRenewalPeriodStart("2026-09-01T12:00:00.000Z", now);
    expect(start.toISOString()).toBe(now.toISOString());
  });
});

describe("computeSubscriptionPeriodEnd / addUtcDays", () => {
  it("adds 30 days for monthly", () => {
    expect(computeSubscriptionPeriodEnd(now, BillingPeriod.Monthly).toISOString()).toBe(
      "2026-12-09T12:00:00.000Z",
    );
  });

  it("adds 30 utc days for promo", () => {
    expect(addUtcDays(now, 30).toISOString()).toBe("2026-12-09T12:00:00.000Z");
  });
});

describe("resolveInstitutionPremiumFlag", () => {
  it("is false for entitled pro", () => {
    expect(resolveInstitutionPremiumFlag(sub({ planCode: "pro" }), now)).toBe(false);
  });

  it("is true for entitled premium", () => {
    expect(resolveInstitutionPremiumFlag(sub({ planCode: "premium" }), now)).toBe(true);
  });

  it("is false for expired premium", () => {
    expect(
      resolveInstitutionPremiumFlag(
        sub({
          planCode: "premium",
          currentPeriodEnd: "2026-09-01T12:00:00.000Z",
        }),
        now,
      ),
    ).toBe(false);
  });
});
