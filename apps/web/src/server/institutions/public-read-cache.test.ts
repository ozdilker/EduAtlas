import { beforeEach, describe, expect, it, vi } from "vitest";

const cacheStore = new Map<string, unknown>();
const listRelatedPublishedByCity = vi.fn();
const getHomeFeaturedInstitutions = vi.fn();

// Same contract as Next: results are memoised per key + args, thrown errors are not.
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
  getInstitutionRepository: async () => ({ listRelatedPublishedByCity }),
  getInstitutionSearchRepository: async () => ({}),
}));
vi.mock("@eduatlas/application", () => ({
  HOME_FEATURED_LIMIT: 6,
  getHomeFeaturedInstitutions,
}));
vi.mock("./to-search-card", () => ({
  toInstitutionCardFromSearchDocument: (document: { id: string }) => ({ id: document.id }),
}));
vi.mock("./to-profile-view", () => ({
  toInstitutionCardView: (institution: { id: string }) => ({ id: institution.id }),
}));
vi.mock("./get-public-institution-profile", () => ({
  RELATED_FIRESTORE_LIMIT: 7,
  RELATED_UI_LIMIT: 3,
}));
vi.mock("@eduatlas/domain", () => ({ institutionIdAsString: (id: string) => id }));
vi.mock("@eduatlas/firebase/server", () => ({ resolveGeoLabels: () => ({}) }));

const { getHomeFeaturedInstitutionsView } = await import("./get-home-featured-institutions");
const { loadCachedRelatedInstitutions } = await import("./load-cached-related-institutions");

function institution(id: string) {
  return { id, location: { cityId: "ankara", districtId: "ankara-cankaya" } } as never;
}

describe("public read cache", () => {
  beforeEach(() => {
    cacheStore.clear();
    listRelatedPublishedByCity.mockReset();
    getHomeFeaturedInstitutions.mockReset();
  });

  it("reads a city's related institutions once and excludes the current one", async () => {
    listRelatedPublishedByCity.mockResolvedValue(["a", "b", "c", "d", "e"].map(institution));

    const first = await loadCachedRelatedInstitutions(institution("a"));
    const second = await loadCachedRelatedInstitutions(institution("b"));

    expect(first.map((card) => card.id)).toEqual(["b", "c", "d"]);
    expect(second.map((card) => card.id)).toEqual(["a", "c", "d"]);
    expect(listRelatedPublishedByCity).toHaveBeenCalledTimes(1);
  });

  it("does not cache an empty related list", async () => {
    listRelatedPublishedByCity.mockResolvedValueOnce([]);
    listRelatedPublishedByCity.mockResolvedValue([institution("b")]);

    expect(await loadCachedRelatedInstitutions(institution("a"))).toEqual([]);
    expect(await loadCachedRelatedInstitutions(institution("a"))).toHaveLength(1);
  });

  it("computes the home strip once per city", async () => {
    getHomeFeaturedInstitutions.mockResolvedValue([{ document: { id: "a" } }]);

    await getHomeFeaturedInstitutionsView({ cityId: null });
    const view = await getHomeFeaturedInstitutionsView({ cityId: "  " });

    expect(view).toEqual({ cityId: null, institutions: [{ id: "a" }] });
    expect(getHomeFeaturedInstitutions).toHaveBeenCalledTimes(1);
  });

  it("does not cache an empty home strip", async () => {
    getHomeFeaturedInstitutions.mockResolvedValueOnce([]);
    getHomeFeaturedInstitutions.mockResolvedValue([{ document: { id: "a" } }]);

    expect((await getHomeFeaturedInstitutionsView({})).institutions).toEqual([]);
    expect((await getHomeFeaturedInstitutionsView({})).institutions).toHaveLength(1);
  });
});
