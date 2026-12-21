"use server";

import {
  grantPromoPremiumSubscription,
  isPromoGrantValidationError,
  isUnauthorizedError,
} from "@eduatlas/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminSession } from "@/server/auth/current-session";
import {
  getBillingAdminAuditRepository,
  getInstitutionPremiumFlagRepository,
  getInstitutionSubscriptionRepository,
} from "@/server/billing/repository";
import { getInstitutionRepository } from "@/server/institutions/repository";

function withGrantNotice(message: string, tone: "info" | "error"): never {
  const params = new URLSearchParams();
  params.set("grantNotice", message);
  params.set("grantNoticeTone", tone);
  redirect(`/admin/billing?${params.toString()}`);
}

/**
 * Admin: grant 30-day promo Premium to a claimed institution (no payment order).
 */
export async function grantPromoPremiumAction(formData: FormData): Promise<void> {
  // redirect() works by throwing, so it must stay outside the try block.
  const notice = await grantFromForm(formData);
  withGrantNotice(notice.message, notice.tone);
}

async function grantFromForm(
  formData: FormData,
): Promise<{ message: string; tone: "info" | "error" }> {
  try {
    const session = await requireAdminSession();
    const institutionId = String(formData.get("institutionId") ?? "").trim();
    const reason = String(formData.get("reason") ?? "").trim();

    const [institutions, subscriptions, premiumFlags, audit] = await Promise.all([
      getInstitutionRepository(),
      getInstitutionSubscriptionRepository(),
      getInstitutionPremiumFlagRepository(),
      getBillingAdminAuditRepository(),
    ]);

    const result = await grantPromoPremiumSubscription(
      { institutionId, reason, grantedByAdminId: session.user.uid },
      { institutions, subscriptions, premiumFlags, audit },
    );

    revalidatePath("/admin/billing");
    revalidatePath(`/institutions/${result.institution.slug}`);
    revalidatePath("/owner/billing");

    return {
      message: `Premium promo tanımlandı (${result.periodStart.slice(0, 10)} → ${result.periodEnd.slice(0, 10)}).`,
      tone: "info",
    };
  } catch (error) {
    if (isUnauthorizedError(error)) {
      return { message: "Yönetim paneli için yetkiniz yok.", tone: "error" };
    }
    if (isPromoGrantValidationError(error)) {
      return { message: error.message, tone: "error" };
    }
    return {
      message: error instanceof Error ? error.message : "Promo tanımlanamadı.",
      tone: "error",
    };
  }
}
