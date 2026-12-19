export const AD_SLOTS = ["search_top", "list_inline", "institution_side", "home"] as const;
export type AdSlot = (typeof AD_SLOTS)[number];
export const AD_MONTHLY_CAPACITY = 40_000;

export function isAdSlot(value: unknown): value is AdSlot {
  return typeof value === "string" && (AD_SLOTS as readonly string[]).includes(value);
}

export type AdCampaign = Readonly<{
  id: string;
  name: string;
  slots: readonly AdSlot[];
  imageDesktop: string;
  imageMobile?: string;
  alt: string;
  targetUrl: string;
  cityId?: string;
  category?: string;
  quota: number;
  delivered: number;
  clicks: number;
  startsAt: string;
  endsAt: string;
  active: boolean;
}>;

export type CreateAdCampaignInput = Omit<AdCampaign, "delivered" | "clicks" | "active"> & {
  delivered?: number;
  clicks?: number;
  active?: boolean;
};

const IMAGE_PATH = /^\/ads\/[a-z0-9._-]+\.(png|jpe?g|webp)$/i;

export function createAdCampaign(input: CreateAdCampaignInput): AdCampaign {
  if (!input.id.trim() || !input.name.trim())
    throw new Error("AdCampaign id and name are required.");
  if (input.slots.length === 0 || !input.slots.every(isAdSlot)) {
    throw new Error("AdCampaign needs at least one valid slot.");
  }
  for (const path of [input.imageDesktop, input.imageMobile]) {
    if (path !== undefined && !IMAGE_PATH.test(path)) {
      throw new Error("AdCampaign images must be files under /ads/.");
    }
  }
  if (!input.alt.trim()) throw new Error("AdCampaign alt text is required.");
  if (!/^https:\/\/[^\s]+$/i.test(input.targetUrl)) {
    throw new Error("AdCampaign target must be an https URL.");
  }
  if (!Number.isInteger(input.quota) || input.quota <= 0) {
    throw new Error("AdCampaign quota must be a positive integer.");
  }
  if (!(Date.parse(input.startsAt) < Date.parse(input.endsAt))) {
    throw new Error("AdCampaign end must be after start.");
  }
  return Object.freeze({
    ...input,
    slots: Object.freeze([...input.slots]),
    delivered: input.delivered ?? 0,
    clicks: input.clicks ?? 0,
    active: input.active ?? true,
  });
}

export function isCampaignServable(campaign: AdCampaign, now: Date): boolean {
  const time = now.getTime();
  return (
    campaign.active &&
    campaign.delivered < campaign.quota &&
    time >= Date.parse(campaign.startsAt) &&
    time < Date.parse(campaign.endsAt)
  );
}

export type AdRequest = Readonly<{
  slot: AdSlot;
  cityId?: string | undefined;
  category?: string | undefined;
  now: Date;
}>;

const DAY_MS = 86_400_000;

export function selectCampaign(
  campaigns: readonly AdCampaign[],
  request: AdRequest,
  random: () => number = Math.random,
): AdCampaign | null {
  const eligible = campaigns.filter(
    (c) =>
      isCampaignServable(c, request.now) &&
      c.slots.includes(request.slot) &&
      (!c.cityId || c.cityId === request.cityId) &&
      (!c.category || c.category === request.category),
  );
  const weights = eligible.map((c) => {
    const days = Math.max(1, (Date.parse(c.endsAt) - request.now.getTime()) / DAY_MS);
    return (c.quota - c.delivered) / days;
  });
  let point = random() * weights.reduce((sum, w) => sum + w, 0);
  for (const [index, campaign] of eligible.entries()) {
    point -= weights[index] ?? 0;
    if (point < 0) return campaign;
  }
  return eligible.at(-1) ?? null;
}
