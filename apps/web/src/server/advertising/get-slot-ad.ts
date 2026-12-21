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
  const square = slot === "institution_side" ? campaign.imageSquare : undefined;
  return {
    id: campaign.id,
    imageDesktop: square ?? campaign.imageDesktop,
    ...(!square && campaign.imageMobile ? { imageMobile: campaign.imageMobile } : {}),
    alt: campaign.alt,
  };
}
