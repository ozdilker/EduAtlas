import {
  createInstitutionSubscription,
  createPublishedInstitution,
  type Institution,
  type InstitutionSubscription,
  InstitutionType,
  InstitutionVerification,
  SubscriptionStatus,
} from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import type { InstitutionRepository } from "../institutions/institution-repository";
import type { BillingAdminAuditRepository } from "./billing-admin-audit-repository";
import {
  grantPromoPremiumSubscription,
  isPromoGrantValidationError,
  PROMO_PAYMENT_PROVIDER,
  PromoGrantValidationError,
} from "./grant-promo-premium";
import type { InstitutionPremiumFlagRepository } from "./institution-premium-flag-repository";
import type { InstitutionSubscriptionRepository } from "./subscription-repository";

function claimedInstitution(id = "inst_claimed"): Institution {
  return createPublishedInstitution({
    id,
    name: "Test Kurum",
    slug: "test-kurum",
    primaryType: InstitutionType.EtutMerkezi,
    verification: InstitutionVerification.Verified,
    location: {
      cityId: "city_1",
      districtId: "dist_1",
      address: "Adres",
    },
    shortDescription: "Kisa",
    publishedAt: "2026-07-01T10:00:00.000Z",
    createdAt: "2026-07-01T10:00:00.000Z",
    updatedAt: "2026-07-01T10:00:00.000Z",
  });
}

function unclaimedInstitution(): Institution {
  return createPublishedInstitution({
    id: "inst_open",
    name: "Acik Kurum",
    slug: "acik-kurum",
    primaryType: InstitutionType.EtutMerkezi,
    verification: InstitutionVerification.Unclaimed,
    location: {
      cityId: "city_1",
      districtId: "dist_1",
      address: "Adres",
    },
    shortDescription: "Kisa",
    publishedAt: "2026-07-01T10:00:00.000Z",
    createdAt: "2026-07-01T10:00:00.000Z",
    updatedAt: "2026-07-01T10:00:00.000Z",
  });
}

function memoryInstitutions(seed: Institution[]): InstitutionRepository {
  const map = new Map(seed.map((i) => [String(i.id), i]));
  return {
    async getById(id) {
      return map.get(String(id)) ?? null;
    },
  } as InstitutionRepository;
}

function memorySubs(seed: InstitutionSubscription[] = []) {
  const map = new Map(seed.map((s) => [s.institutionId, s]));
  return {
    map,
    async getByInstitutionId(id: string) {
      return map.get(id) ?? null;
    },
    async save(sub: InstitutionSubscription) {
      map.set(sub.institutionId, sub);
      return sub;
    },
  } satisfies InstitutionSubscriptionRepository & {
    map: Map<string, InstitutionSubscription>;
  };
}

function memoryFlags() {
  const map = new Map<string, boolean>();
  return {
    map,
    async setPremiumFlag(institutionId: string, isPremium: boolean) {
      map.set(institutionId, isPremium);
    },
  } satisfies InstitutionPremiumFlagRepository & { map: Map<string, boolean> };
}

function memoryAudit() {
  const rows: Parameters<BillingAdminAuditRepository["append"]>[0][] = [];
  return {
    rows,
    async append(action: Parameters<BillingAdminAuditRepository["append"]>[0]) {
      rows.push(action);
    },
  } satisfies BillingAdminAuditRepository & {
    rows: Parameters<BillingAdminAuditRepository["append"]>[0][];
  };
}

describe("grantPromoPremiumSubscription", () => {
  it("rejects when grantedByAdminId is missing", async () => {
    await expect(
      grantPromoPremiumSubscription(
        {
          institutionId: "inst_claimed",
          reason: "pilot",
          grantedByAdminId: "  ",
        },
        {
          institutions: memoryInstitutions([claimedInstitution()]),
          subscriptions: memorySubs(),
          premiumFlags: memoryFlags(),
          audit: memoryAudit(),
        },
      ),
    ).rejects.toBeInstanceOf(PromoGrantValidationError);
  });

  it("rejects unclaimed institutions", async () => {
    try {
      await grantPromoPremiumSubscription(
        {
          institutionId: "inst_open",
          reason: "pilot",
          grantedByAdminId: "admin_1",
        },
        {
          institutions: memoryInstitutions([unclaimedInstitution()]),
          subscriptions: memorySubs(),
          premiumFlags: memoryFlags(),
          audit: memoryAudit(),
        },
      );
      expect.fail("expected validation error");
    } catch (error) {
      expect(isPromoGrantValidationError(error)).toBe(true);
    }
  });

  it("grants 30-day premium with audit and isPremium=true", async () => {
    const subs = memorySubs();
    const flags = memoryFlags();
    const audit = memoryAudit();
    const now = new Date("2026-11-09T12:00:00.000Z");

    const result = await grantPromoPremiumSubscription(
      {
        institutionId: "inst_claimed",
        reason: "Gokyuzu hediye",
        grantedByAdminId: "admin_1",
        now,
      },
      {
        institutions: memoryInstitutions([claimedInstitution()]),
        subscriptions: subs,
        premiumFlags: flags,
        audit,
      },
    );

    expect(result.subscription.planCode).toBe("premium");
    expect(result.subscription.paymentProvider).toBe(PROMO_PAYMENT_PROVIDER);
    expect(result.periodStart).toBe("2026-11-09T12:00:00.000Z");
    expect(result.periodEnd).toBe("2026-12-09T12:00:00.000Z");
    expect(flags.map.get("inst_claimed")).toBe(true);
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]?.type).toBe("grant_promo_premium");
    expect(audit.rows[0]?.adminUserId).toBe("admin_1");
    expect(audit.rows[0]?.reason).toBe("Gokyuzu hediye");
  });

  it("does not shorten an existing future period", async () => {
    const existing = createInstitutionSubscription({
      id: "inst_claimed",
      institutionId: "inst_claimed",
      planCode: "premium",
      status: SubscriptionStatus.Active,
      paymentProvider: "promo",
      currentPeriodStart: "2026-11-01T12:00:00.000Z",
      currentPeriodEnd: "2026-12-01T12:00:00.000Z",
    });
    const subs = memorySubs([existing]);
    const now = new Date("2026-11-09T12:00:00.000Z");

    const result = await grantPromoPremiumSubscription(
      {
        institutionId: "inst_claimed",
        reason: "uzatma",
        grantedByAdminId: "admin_1",
        now,
      },
      {
        institutions: memoryInstitutions([claimedInstitution()]),
        subscriptions: subs,
        premiumFlags: memoryFlags(),
        audit: memoryAudit(),
      },
    );

    expect(result.periodStart).toBe("2026-12-01T12:00:00.000Z");
    expect(result.periodEnd).toBe("2026-12-31T12:00:00.000Z");
  });
});
