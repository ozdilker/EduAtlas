import {
  BillingPeriod,
  createInstitutionSubscription,
  type InstitutionSubscription,
  isSubscriptionEntitled,
  SubscriptionStatus,
} from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import {
  expireLapsedSubscriptions,
  type SubscriptionExpiryRepository,
} from "./expire-lapsed-subscriptions";

const NOW = new Date("2026-12-15T12:00:00.000Z");

function sub(id: string, planCode: string, end: string, status = SubscriptionStatus.Active) {
  return createInstitutionSubscription({
    id,
    institutionId: id,
    planCode,
    status,
    billingPeriod: BillingPeriod.Monthly,
    currentPeriodEnd: end,
  });
}

function fakeRepo(initial: InstitutionSubscription[]) {
  const store = new Map(initial.map((s) => [s.institutionId, s]));
  const premium = new Map(initial.map((s) => [s.institutionId, s.planCode === "premium"]));
  const repo: SubscriptionExpiryRepository = {
    async listMarkedActive() {
      return [...store.values()].filter((s) => s.status === SubscriptionStatus.Active);
    },
    async expireIfLapsed(institutionId, now) {
      const current = store.get(institutionId);
      if (!current || isSubscriptionEntitled(current, now)) return false;
      store.set(institutionId, { ...current, status: SubscriptionStatus.Expired });
      premium.set(institutionId, false);
      return true;
    },
  };
  return { repo, store, premium };
}

describe("expireLapsedSubscriptions", () => {
  it("expires lapsed subscriptions, clears the premium flag and keeps live ones", async () => {
    const { repo, store, premium } = fakeRepo([
      sub("a", "premium", "2026-12-01T00:00:00.000Z"),
      sub("b", "premium", "2027-01-10T00:00:00.000Z"),
      sub("c", "pro", "2026-12-14T00:00:00.000Z"),
    ]);
    const result = await expireLapsedSubscriptions({ subscriptions: repo }, NOW);
    expect([...result.expired].sort()).toEqual(["a", "c"]);
    expect(result.checked).toBe(3);
    expect(store.get("a")?.status).toBe("expired");
    expect(premium.get("a")).toBe(false);
    expect(store.get("b")?.status).toBe("active");
    expect(premium.get("b")).toBe(true);
  });

  it("does not touch a subscription that was renewed after listing", async () => {
    const { repo, store } = fakeRepo([sub("a", "premium", "2026-12-01T00:00:00.000Z")]);
    const stale = await repo.listMarkedActive(10);
    store.set("a", sub("a", "premium", "2027-01-15T00:00:00.000Z"));
    const racing: SubscriptionExpiryRepository = {
      listMarkedActive: async () => stale,
      expireIfLapsed: repo.expireIfLapsed,
    };
    const result = await expireLapsedSubscriptions({ subscriptions: racing }, NOW);
    expect(result.expired).toEqual([]);
    expect(store.get("a")?.status).toBe("active");
  });

  it("counts failures and keeps going", async () => {
    const lapsed = [
      sub("a", "pro", "2026-12-01T00:00:00.000Z"),
      sub("b", "pro", "2026-12-02T00:00:00.000Z"),
    ];
    const repo: SubscriptionExpiryRepository = {
      listMarkedActive: async () => lapsed,
      expireIfLapsed: async (id) => {
        if (id === "a") throw new Error("boom");
        return true;
      },
    };
    const result = await expireLapsedSubscriptions({ subscriptions: repo }, NOW);
    expect(result).toEqual({ checked: 2, expired: ["b"], failed: 1 });
  });
});
