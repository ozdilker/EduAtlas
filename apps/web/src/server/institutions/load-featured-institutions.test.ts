import { beforeEach, describe, expect, it, vi } from "vitest";

const cacheStore = new Map<string, string>();
const listPremiumByCity = vi.fn();

vi.mock("next/cache", () => ({
  unstable_cache:
    (load: (...args: unknown[]) => Promise<unknown>, keys: string[]) =>
    async (...args: unknown[]) => {
      const key = JSON.stringify([keys, args]);
      if (!cacheStore.has(key)) {
        cacheStore.set(key, JSON.stringify(await load(...args)));
      }
      return JSON.parse(cacheStore.get(key) as string);
    },
}));
vi.mock("./repository", () => ({
  getInstitutionRepository: async () => ({ listPremiumByCity }),
}));
vi.mock("./to-profile-view", () => ({
  toInstitutionCardView: (institution: { id: string }) => ({ id: institution.id, badges: {} }),
}));
vi.mock("@eduatlas/firebase/server", () => ({ resolveGeoLabels: () => ({}) }));

const { loadFeaturedInstitutions } = await import("./load-featured-institutions");

const institution = (id: string, districtId = "d1") =>
  ({
    id,
    primaryType: "school",
    verification: "verified",
    location: { cityId: "ankara", districtId },
  }) as never;

const request = { text: "", page: 1, filters: { cityId: "ankara" } };

describe("loadFeaturedInstitutions", () => {
  beforeEach(() => {
    cacheStore.clear();
    listPremiumByCity.mockReset();
    listPremiumByCity.mockResolvedValue([institution("a"), institution("b", "d2")]);
  });

  it("marks cards as featured and reads the city once", async () => {
    const cards = await loadFeaturedInstitutions(request);
    await loadFeaturedInstitutions(request);

    expect(cards.map((card) => card.id).sort()).toEqual(["a", "b"]);
    expect(cards.every((card) => card.badges?.featured)).toBe(true);
    expect(listPremiumByCity).toHaveBeenCalledTimes(1);
  });

  it("applies the district filter", async () => {
    const cards = await loadFeaturedInstitutions({
      ...request,
      filters: { cityId: "ankara", districtId: "d2" },
    });
    expect(cards.map((card) => card.id)).toEqual(["b"]);
  });

  it.each([
    ["search text", { ...request, text: "kolej" }],
    ["no city", { ...request, filters: {} }],
    ["a cursor", { ...request, cursor: "abc" }],
    ["a later page", { ...request, page: 2 }],
  ])("shows nothing and reads nothing with %s", async (_label, input) => {
    expect(await loadFeaturedInstitutions(input)).toEqual([]);
    expect(listPremiumByCity).not.toHaveBeenCalled();
  });

  it("hides the box when the query fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    listPremiumByCity.mockRejectedValue(new Error("RESOURCE_EXHAUSTED"));
    expect(await loadFeaturedInstitutions(request)).toEqual([]);
  });
});
