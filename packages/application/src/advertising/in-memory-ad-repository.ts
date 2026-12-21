import { type AdCampaign, type AdSlot, createAdCampaign } from "@eduatlas/domain";
import type { AdRepository } from "./ad-repository";

export function createInMemoryAdRepository(seed: readonly AdCampaign[] = []): AdRepository {
  const campaigns = new Map(seed.map((c) => [c.id, c]));
  const views: { day: string; slot: AdSlot }[] = [];
  const patch = (id: string, change: Partial<AdCampaign>) => {
    const current = campaigns.get(id);
    if (current) campaigns.set(id, createAdCampaign({ ...current, ...change }));
  };
  return {
    async listAll() {
      return [...campaigns.values()];
    },
    async save(campaign) {
      campaigns.set(campaign.id, campaign);
    },
    async setActive(id, active) {
      patch(id, { active });
    },
    async recordEvents({ day, slotViews, impressions }) {
      for (const slot of slotViews) views.push({ day, slot });
      for (const id of impressions)
        patch(id, { delivered: (campaigns.get(id)?.delivered ?? 0) + 1 });
    },
    async recordClick(id) {
      patch(id, { clicks: (campaigns.get(id)?.clicks ?? 0) + 1 });
    },
    async slotViews(sinceDay) {
      const totals: Record<AdSlot, number> = {
        search_top: 0,
        list_inline: 0,
        institution_side: 0,
        home: 0,
      };
      for (const view of views) if (view.day >= sinceDay) totals[view.slot] += 1;
      return totals;
    },
  };
}
