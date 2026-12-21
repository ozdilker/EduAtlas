import { adDayKey } from "@eduatlas/application";
import { AD_SLOTS, AD_UNLIMITED_QUOTA, type AdSlot, findAdPackage } from "@eduatlas/domain";
import { AdminAdsPage } from "@eduatlas/ui";
import { createAdCampaignAction, toggleAdCampaignAction } from "@/server/admin/ad-campaign-action";
import { reviewAdApplicationAction } from "@/server/admin/ad-review-action";
import { getAdRepository, getAdSalesRepository } from "@/server/advertising/repository";

export const dynamic = "force-dynamic";

const SLOT_LABELS: Record<AdSlot, string> = {
  search_top: "Liste üstü",
  list_inline: "Liste arası",
  institution_side: "Kurum sayfası",
  home: "Ana sayfa",
};

const day = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul" });

export default async function AdminAdsRoute({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;
  const ads = getAdRepository();
  const [applications, campaigns, views] = await Promise.all([
    getAdSalesRepository()
      .listApplications()
      .catch(() => []),
    ads.listAll().catch(() => []),
    ads.slotViews(adDayKey(new Date(Date.now() - 30 * 86_400_000))).catch(() => undefined),
  ]);

  return (
    <AdminAdsPage
      applications={applications
        .filter((a) => a.status === "pending_review")
        .map((a) => ({
          id: a.id,
          institutionName: a.institutionName,
          packageName: findAdPackage(a.packageCode)?.name ?? a.packageCode,
          targetUrl: a.targetUrl,
          alt: a.alt,
          images: [a.imageDesktop, a.imageMobile, a.imageSquare].filter((src): src is string =>
            Boolean(src),
          ),
        }))}
      reviewAction={reviewAdApplicationAction}
      campaigns={campaigns.map((c) => ({
        id: c.id,
        name: c.name,
        slots: c.slots.map((slot) => SLOT_LABELS[slot]).join(", "),
        targeting: [c.cityId, c.category].filter(Boolean).join(" / ") || "Tüm site",
        dates: `${day.format(new Date(c.startsAt))} – ${day.format(new Date(c.endsAt))}`,
        delivered: c.delivered,
        quota: c.quota === AD_UNLIMITED_QUOTA ? 0 : c.quota,
        clicks: c.clicks,
        active: c.active,
      }))}
      slotViews={AD_SLOTS.map((slot) => ({ label: SLOT_LABELS[slot], views: views?.[slot] ?? 0 }))}
      slots={AD_SLOTS.map((slot) => ({ key: slot, label: SLOT_LABELS[slot] }))}
      createAction={createAdCampaignAction}
      toggleAction={toggleAdCampaignAction}
      {...(notice ? { notice } : {})}
    />
  );
}
