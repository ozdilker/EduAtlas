import { createAdCampaign } from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import {
  adDayKey,
  createCampaignWithCapacity,
  recordAdEvents,
  resolveAdClick,
} from "./advertising";
import { createInMemoryAdRepository } from "./in-memory-ad-repository";

const now = new Date("2026-12-20T22:30:00.000Z");
const input = {
  id: "ad_1",
  name: "Test",
  slots: ["search_top"] as const,
  imageDesktop: "/ads/a.png",
  alt: "Reklam",
  targetUrl: "https://example.com",
  quota: 30_000,
  startsAt: "2026-12-01T00:00:00.000Z",
  endsAt: "2027-01-01T00:00:00.000Z",
};

describe("advertising", () => {
  it("uses the Istanbul day", () => {
    expect(adDayKey(now)).toBe("2026-12-21");
  });

  it("refuses a campaign beyond monthly capacity", async () => {
    const ads = createInMemoryAdRepository([createAdCampaign(input)]);
    await expect(
      createCampaignWithCapacity({ ...input, id: "ad_2", quota: 10_001 }, { ads, now }),
    ).rejects.toThrow(/kapasite/i);
  });

  it("counts only known campaigns and valid slots, once per request", async () => {
    const ads = createInMemoryAdRepository([createAdCampaign(input)]);
    await recordAdEvents(
      { slotViews: ["search_top", "search_top", "nope"], impressions: ["ad_1", "ad_1", "x"] },
      { ads, knownIds: new Set(["ad_1"]), now },
    );
    expect((await ads.slotViews("2026-12-01")).search_top).toBe(1);
    expect((await ads.listAll())[0]?.delivered).toBe(1);
  });

  it("returns only the stored target for a servable campaign", async () => {
    const ads = createInMemoryAdRepository([createAdCampaign(input)]);
    const campaigns = await ads.listAll();
    expect(await resolveAdClick("ad_1", { ads, campaigns, now })).toBe("https://example.com");
    expect(await resolveAdClick("missing", { ads, campaigns, now })).toBeNull();
    expect((await ads.listAll())[0]?.clicks).toBe(1);
  });
});
