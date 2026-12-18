import { type AdSlot, selectCampaign } from "@eduatlas/domain";
import { getCachedCampaigns } from "./repository";

export async function getSlotAd(
  slot: AdSlot,
  target: { cityId?: string | undefined; category?: string | undefined } = {},
) {
  const campaign = selectCampaign(await getCachedCampaigns(), {
    slot,
    ...target,
    now: new Date(),
  });
  if (!campaign) return null;
  return {
    id: campaign.id,
    imageDesktop: campaign.imageDesktop,
    ...(campaign.imageMobile ? { imageMobile: campaign.imageMobile } : {}),
    alt: campaign.alt,
  };
}
