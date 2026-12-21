import { BillingPeriod, createInstitutionSubscription, SubscriptionStatus } from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import { buildPaidSubscriptionState } from "./payment-fulfillment-repository";

const now = new Date("2026-12-01T00:00:00.000Z");
const prices: Record<string, number> = { pro: 500, premium: 1000 };

function buy(planCode: string, currentPlan: string, endsAt: string) {
  return buildPaidSubscriptionState({
    institutionId: "inst_1",
    planCode,
    billingPeriod: BillingPeriod.Monthly,
    merchantOid: "ea1",
    existing: createInstitutionSubscription({
      id: "inst_1",
      institutionId: "inst_1",
      planCode: currentPlan,
      status: SubscriptionStatus.Active,
      currentPeriodEnd: endsAt,
      updatedAt: now.toISOString(),
    }),
    monthlyPriceTry: (code) => prices[code],
    now,
  });
}

// 20 days left on the current plan.
const in20Days = "2026-12-21T00:00:00.000Z";

describe("buying a plan while a period is running", () => {
  it("appends a renewal of the same plan", () => {
    expect(buy("pro", "pro", in20Days).periodEnd.toISOString()).toBe("2027-01-20T00:00:00.000Z");
  });

  it("converts the days left by value on upgrade and downgrade", () => {
    // 20 Pro days are worth 10 Premium days.
    const up = buy("premium", "pro", in20Days);
    expect(up.periodStart.toISOString()).toBe(now.toISOString());
    expect(up.periodEnd.toISOString()).toBe("2027-01-10T00:00:00.000Z");
    // 20 Premium days are worth 40 Pro days.
    expect(buy("pro", "premium", in20Days).periodEnd.toISOString()).toBe(
      "2027-02-09T00:00:00.000Z",
    );
  });

  it("keeps the days one to one when a price is unknown, and ignores lapsed periods", () => {
    expect(buy("premium", "gold", in20Days).periodEnd.toISOString()).toBe(
      "2027-01-20T00:00:00.000Z",
    );
    expect(buy("premium", "pro", "2026-11-01T00:00:00.000Z").periodEnd.toISOString()).toBe(
      "2026-12-31T00:00:00.000Z",
    );
  });
});
