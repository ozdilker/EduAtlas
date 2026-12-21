import {
  AD_MONTHLY_CAPACITY,
  AD_UNLIMITED_QUOTA,
  type AdCampaign,
  type AdSlot,
  type CreateAdCampaignInput,
  createAdCampaign,
  isAdSlot,
  isCampaignServable,
} from "@eduatlas/domain";
import type { AdRepository } from "./ad-repository";

export function adDayKey(now: Date): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

export async function createCampaignWithCapacity(
  input: CreateAdCampaignInput,
  deps: { ads: AdRepository; now: Date },
): Promise<AdCampaign> {
  const campaign = createAdCampaign(input);
  const committed = (await deps.ads.listAll())
    .filter((c) => c.id !== campaign.id && c.active && Date.parse(c.endsAt) > deps.now.getTime())
    .filter((c) => c.quota !== AD_UNLIMITED_QUOTA)
    .reduce((sum, c) => sum + Math.max(0, c.quota - c.delivered), 0);
  if (committed + campaign.quota > AD_MONTHLY_CAPACITY) {
    throw new Error(
      `Aylık gösterim kapasitesi aşılıyor. Kalan: ${Math.max(0, AD_MONTHLY_CAPACITY - committed)}.`,
    );
  }
  await deps.ads.save(campaign);
  return campaign;
}

export async function recordAdEvents(
  raw: unknown,
  deps: { ads: AdRepository; knownIds: ReadonlySet<string>; now: Date },
): Promise<void> {
  const body = (raw ?? {}) as { slotViews?: unknown; impressions?: unknown };
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, 10) : []);
  const slotViews: AdSlot[] = [...new Set(list(body.slotViews).filter(isAdSlot))];
  const impressions = [
    ...new Set(
      list(body.impressions).filter(
        (id): id is string => typeof id === "string" && deps.knownIds.has(id),
      ),
    ),
  ];
  if (slotViews.length === 0 && impressions.length === 0) return;
  await deps.ads.recordEvents({ day: adDayKey(deps.now), slotViews, impressions });
}

export async function resolveAdClick(
  id: string,
  deps: { ads: AdRepository; campaigns: readonly AdCampaign[]; now: Date },
): Promise<string | null> {
  const campaign = deps.campaigns.find((c) => c.id === id);
  if (!campaign || !isCampaignServable(campaign, deps.now)) return null;
  await deps.ads.recordClick(id, adDayKey(deps.now)).catch(() => undefined);
  return campaign.targetUrl;
}
