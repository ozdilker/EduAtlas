import type { AdCampaign, AdSlot } from "@eduatlas/domain";

export type AdEvents = Readonly<{
  /** yyyy-mm-dd in Europe/Istanbul. */
  day: string;
  slotViews: readonly AdSlot[];
  /** Campaign ids. */
  impressions: readonly string[];
}>;

export interface AdRepository {
  listAll(): Promise<readonly AdCampaign[]>;
  save(campaign: AdCampaign): Promise<void>;
  setActive(id: string, active: boolean): Promise<void>;
  recordEvents(events: AdEvents): Promise<void>;
  recordClick(id: string, day: string): Promise<void>;
  slotViews(sinceDay: string): Promise<Readonly<Record<AdSlot, number>>>;
}
