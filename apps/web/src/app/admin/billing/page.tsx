import { AdminBillingPage } from "@eduatlas/ui";
import { updateAdminBillingPlanAction } from "@/server/admin/billing-plan-action";
import { grantPromoPremiumAction } from "@/server/admin/grant-promo-premium-action";
import {
  ensureDefaultBillingPlansSeeded,
  getBillingPlanRepository,
} from "@/server/billing/repository";

export const dynamic = "force-dynamic";

type AdminBillingRouteProps = {
  searchParams?: Promise<{
    grantNotice?: string;
    grantNoticeTone?: string;
  }>;
};

export default async function AdminBillingRoute({ searchParams }: AdminBillingRouteProps) {
  await ensureDefaultBillingPlansSeeded().catch(() => undefined);
  const plans = await (await getBillingPlanRepository()).listAll();
  const params = searchParams ? await searchParams : undefined;
  const grantStatusMessage = params?.grantNotice?.trim() || undefined;

  return (
    <AdminBillingPage
      plans={plans.map((plan) => ({
        id: plan.id,
        code: plan.code,
        name: plan.name,
        monthlyPriceTry: plan.monthlyPriceTry,
        yearlyPriceTry: plan.yearlyPriceTry,
        trialDays: plan.trialDays,
        active: plan.active,
        sortOrder: plan.sortOrder,
      }))}
      updateAction={updateAdminBillingPlanAction}
      grantPromoAction={grantPromoPremiumAction}
      {...(grantStatusMessage ? { grantStatusMessage } : {})}
    />
  );
}
