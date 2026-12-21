import {
  AD_PACKAGES,
  adPackageTotalKurus,
  createInstitutionId,
  findAdPackage,
} from "@eduatlas/domain";
import { OwnerAdsPage } from "@eduatlas/ui";
import { redirect } from "next/navigation";
import { getAdRepository, getAdSalesRepository } from "@/server/advertising/repository";
import { startAdCheckoutAction } from "@/server/advertising/start-ad-checkout-action";
import { submitAdApplicationAction } from "@/server/advertising/submit-ad-application-action";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { requireOwnerContext } from "@/server/owner/require-owner-context";

export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul" });
const money = new Intl.NumberFormat("tr-TR");

export default async function OwnerAdsRoute({
  searchParams,
}: {
  searchParams?: Promise<{ notice?: string }>;
}) {
  const { institutionId } = await requireOwnerContext();
  const institutions = await getInstitutionRepository();
  const [institution, applications, campaigns, params] = await Promise.all([
    institutions.getById(createInstitutionId(institutionId)),
    getAdSalesRepository().listApplications({ institutionId }),
    getAdRepository().listAll(),
    searchParams,
  ]);
  if (!institution) redirect("/owner/onboarding?reason=missing_institution");

  return (
    <OwnerAdsPage
      institutionName={institution.name}
      {...(institution.logoUrl ? { institutionLogoUrl: institution.logoUrl } : {})}
      packages={AD_PACKAGES.map((item) => ({
        code: item.code,
        label: `${item.name}: ${money.format(item.priceTry)} TL + KDV (${money.format(
          adPackageTotalKurus(item) / 100,
        )} TL), ${item.days} gün`,
      }))}
      applications={applications.map((application) => {
        const campaign = campaigns.find((c) => c.id === `ad_${application.id}`);
        return {
          id: application.id,
          packageName: findAdPackage(application.packageCode)?.name ?? application.packageCode,
          createdAt: day.format(new Date(application.createdAt)),
          status: application.status,
          ...(application.reviewNote ? { reviewNote: application.reviewNote } : {}),
          ...(campaign
            ? {
                stats: `${day.format(new Date(campaign.startsAt))} – ${day.format(
                  new Date(campaign.endsAt),
                )} · Gösterim ${campaign.delivered} · Tıklama ${campaign.clicks}`,
              }
            : {}),
        };
      })}
      submitAction={submitAdApplicationAction}
      onPay={startAdCheckoutAction}
      {...(params?.notice ? { notice: params.notice.slice(0, 200) } : {})}
    />
  );
}
