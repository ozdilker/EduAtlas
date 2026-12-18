import { describe, expect, it } from "vitest";
import { createAdCampaign, isCampaignServable, selectCampaign } from "./ad-campaign";

const now = new Date("2026-12-20T00:00:00.000Z");
const base = {
  id: "ad_1",
  name: "Test",
  slots: ["search_top"] as const,
  imageDesktop: "/ads/a.png",
  alt: "Test reklamı",
  targetUrl: "https://example.com",
  quota: 1000,
  startsAt: "2026-12-01T00:00:00.000Z",
  endsAt: "2026-12-31T00:00:00.000Z",
};

describe("createAdCampaign", () => {
  it("rejects non-https targets and images outside /ads/", () => {
    expect(() => createAdCampaign({ ...base, targetUrl: "javascript:alert(1)" })).toThrow(/https/);
    expect(() => createAdCampaign({ ...base, imageDesktop: "https://x.com/a.png" })).toThrow(/ads/);
    expect(() => createAdCampaign({ ...base, slots: [] })).toThrow(/slot/);
    expect(() => createAdCampaign({ ...base, quota: 0 })).toThrow(/quota/);
  });
});

describe("serving", () => {
  it("stops when paused, expired or out of quota", () => {
    const ok = createAdCampaign(base);
    expect(isCampaignServable(ok, now)).toBe(true);
    expect(isCampaignServable(createAdCampaign({ ...base, active: false }), now)).toBe(false);
    expect(isCampaignServable(createAdCampaign({ ...base, delivered: 1000 }), now)).toBe(false);
    expect(isCampaignServable(ok, new Date("2027-01-02T00:00:00.000Z"))).toBe(false);
  });

  it("applies slot, city and category targeting", () => {
    const c = createAdCampaign({ ...base, cityId: "ankara", category: "dershane" });
    const match = { slot: "search_top", cityId: "ankara", category: "dershane", now } as const;
    expect(selectCampaign([c], match)?.id).toBe("ad_1");
    expect(selectCampaign([c], { ...match, cityId: "izmir" })).toBeNull();
    expect(selectCampaign([c], { ...match, cityId: undefined })).toBeNull();
    expect(selectCampaign([c], { ...match, slot: "list_inline" })).toBeNull();
  });

  it("weights by remaining quota per remaining day", () => {
    const small = createAdCampaign({ ...base, id: "small", quota: 100 });
    const big = createAdCampaign({ ...base, id: "big", quota: 900 });
    const req = { slot: "search_top", now } as const;
    expect(selectCampaign([small, big], req, () => 0.05)?.id).toBe("small");
    expect(selectCampaign([small, big], req, () => 0.5)?.id).toBe("big");
  });
});
