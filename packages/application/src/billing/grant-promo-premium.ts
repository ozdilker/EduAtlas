import {
  addUtcDays,
  createInstitutionId,
  createInstitutionSubscription,
  DefaultBillingPlanCode,
  type Institution,
  type InstitutionSubscription,
  isInstitutionVerified,
  resolveInstitutionPremiumFlag,
  resolveRenewalPeriodStart,
  SubscriptionStatus,
} from "@eduatlas/domain";
import type { InstitutionRepository } from "../institutions/institution-repository";
import type { BillingAdminAuditRepository } from "./billing-admin-audit-repository";
import type { InstitutionPremiumFlagRepository } from "./institution-premium-flag-repository";
import type { InstitutionSubscriptionRepository } from "./subscription-repository";

export const PROMO_PREMIUM_DURATION_DAYS = 30;
export const PROMO_PAYMENT_PROVIDER = "promo";

export class PromoGrantValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PromoGrantValidationError";
  }
}

export function isPromoGrantValidationError(error: unknown): error is PromoGrantValidationError {
  return error instanceof PromoGrantValidationError;
}

export type GrantPromoPremiumInput = Readonly<{
  readonly institutionId: string;
  readonly reason: string;
  readonly grantedByAdminId: string;
  readonly durationDays?: number;
  readonly now?: Date;
}>;

export type GrantPromoPremiumDependencies = Readonly<{
  readonly institutions: InstitutionRepository;
  readonly subscriptions: InstitutionSubscriptionRepository;
  readonly premiumFlags: InstitutionPremiumFlagRepository;
  readonly audit: BillingAdminAuditRepository;
}>;

export type GrantPromoPremiumResult = Readonly<{
  readonly institution: Institution;
  readonly subscription: InstitutionSubscription;
  readonly periodStart: string;
  readonly periodEnd: string;
}>;

export async function grantPromoPremiumSubscription(
  input: GrantPromoPremiumInput,
  deps: GrantPromoPremiumDependencies,
): Promise<GrantPromoPremiumResult> {
  const institutionId = input.institutionId.trim();
  const reason = input.reason.trim();
  const grantedByAdminId = input.grantedByAdminId.trim();
  const durationDays = input.durationDays ?? PROMO_PREMIUM_DURATION_DAYS;

  if (!institutionId) {
    throw new PromoGrantValidationError("Kurum kimliği gerekli.");
  }
  if (!reason) {
    throw new PromoGrantValidationError("Gerekçe gerekli.");
  }
  if (!grantedByAdminId) {
    throw new PromoGrantValidationError("Admin kimliği gerekli.");
  }
  if (!Number.isFinite(durationDays) || durationDays <= 0) {
    throw new PromoGrantValidationError("Süre geçersiz.");
  }

  const institution = await deps.institutions.getById(createInstitutionId(institutionId));
  if (!institution) {
    throw new PromoGrantValidationError("Kurum bulunamadı.");
  }
  if (!isInstitutionVerified(institution.verification)) {
    throw new PromoGrantValidationError(
      "Yalnızca sahiplenilmiş (claimed) kurumlara ücretsiz Premium tanımlanabilir.",
    );
  }

  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const existing = await deps.subscriptions.getByInstitutionId(institutionId);
  const periodStart = resolveRenewalPeriodStart(existing?.currentPeriodEnd, now);
  const periodEnd = addUtcDays(periodStart, durationDays);

  const subscription = createInstitutionSubscription({
    id: institutionId,
    institutionId,
    planCode: DefaultBillingPlanCode.Premium,
    status: SubscriptionStatus.Active,
    billingPeriod: existing?.billingPeriod,
    currentPeriodStart: periodStart.toISOString(),
    currentPeriodEnd: periodEnd.toISOString(),
    paymentProvider: PROMO_PAYMENT_PROVIDER,
    ...(existing?.externalSubscriptionId
      ? { externalSubscriptionId: existing.externalSubscriptionId }
      : {}),
    ...(existing?.trialEndsAt ? { trialEndsAt: existing.trialEndsAt } : {}),
    grantReason: reason,
    grantedByAdminId,
    grantedAt: nowIso,
    updatedAt: nowIso,
  });

  await deps.subscriptions.save(subscription);

  const isPremium = resolveInstitutionPremiumFlag(subscription, now);
  await deps.premiumFlags.setPremiumFlag(institutionId, isPremium, nowIso);

  await deps.audit.append({
    id: `billing_grant_${institutionId}_${now.getTime()}`,
    type: "grant_promo_premium",
    institutionId,
    adminUserId: grantedByAdminId,
    reason,
    planCode: DefaultBillingPlanCode.Premium,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    paymentProvider: PROMO_PAYMENT_PROVIDER,
    createdAt: nowIso,
  });

  return {
    institution,
    subscription,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
  };
}
