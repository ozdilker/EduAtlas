import {
  getHomeFeaturedInstitutions,
  HOME_FEATURED_LIMIT,
} from "@eduatlas/application";
import type { InstitutionCardViewData } from "@eduatlas/ui";
import { unstable_cache } from "next/cache";
import { getInstitutionRepository, getInstitutionSearchRepository } from "./repository";
import { toInstitutionCardFromSearchDocument } from "./to-search-card";

export type HomeFeaturedInstitutionsView = Readonly<{
  readonly cityId: string | null;
  readonly institutions: readonly InstitutionCardViewData[];
}>;

/** Thrown inside the cache callback so an empty (e.g. quota fallback) result is not stored. */
class EmptyHomeFeatured extends Error {}

// One uncached computation costs about two hundred Firestore reads.
const HOME_FEATURED_REVALIDATE_SECONDS = 86_400;

const loadHomeFeaturedCards = unstable_cache(
  async (cityId: string | null, limit: number): Promise<InstitutionCardViewData[]> => {
    const [institutionRepository, institutionSearchRepository] = await Promise.all([
      getInstitutionRepository(),
      getInstitutionSearchRepository(),
    ]);
    const ranked = await getHomeFeaturedInstitutions(
      {
        ...(cityId ? { cityId } : {}),
        limit,
      },
      {
        institutionSearchRepository,
        institutionRepository,
      },
    );
    if (ranked.length === 0) {
      throw new EmptyHomeFeatured();
    }
    return ranked.map((item) => toInstitutionCardFromSearchDocument(item.document));
  },
  ["eduatlas-home-featured-v1"],
  { revalidate: HOME_FEATURED_REVALIDATE_SECONDS },
);

/**
 * Homepage Keşfet featured institutions ranked by profile completeness.
 */
export async function getHomeFeaturedInstitutionsView(options: {
  cityId?: string | null;
  limit?: number;
}): Promise<HomeFeaturedInstitutionsView> {
  const cityId = options.cityId?.trim() || null;
  let cards: InstitutionCardViewData[] = [];
  try {
    cards = await loadHomeFeaturedCards(cityId, options.limit ?? HOME_FEATURED_LIMIT);
  } catch (error) {
    if (!(error instanceof EmptyHomeFeatured)) throw error;
  }

  return Object.freeze({
    cityId,
    institutions: Object.freeze(cards),
  });
}
