import { type FeaturedCandidate, isInstitutionVerified, pickFeatured } from "@eduatlas/domain";
import { resolveGeoLabels } from "@eduatlas/firebase/server";
import type { InstitutionCardViewData } from "@eduatlas/ui";
import { unstable_cache } from "next/cache";
import { getInstitutionRepository } from "./repository";
import { toInstitutionCardView } from "./to-profile-view";

/** A bought or expired Premium shows up within this window. */
const FEATURED_REVALIDATE_SECONDS = 600;
const FEATURED_QUERY_LIMIT = 30;

type CachedCandidate = FeaturedCandidate & { readonly card: InstitutionCardViewData };

// Plain objects only: unstable_cache serialises to JSON. An empty list is cached too,
// so a city without Premium institutions costs one read per window.
const loadCityPremium = unstable_cache(
  async (cityId: string): Promise<CachedCandidate[]> => {
    const repository = await getInstitutionRepository();
    if (!repository.listPremiumByCity) {
      throw new Error("InstitutionRepository.listPremiumByCity is required.");
    }
    const institutions = await repository.listPremiumByCity(cityId, FEATURED_QUERY_LIMIT);
    return institutions.map((item) => {
      const card = toInstitutionCardView(
        item,
        resolveGeoLabels(item.location.cityId, item.location.districtId),
      );
      return {
        districtId: item.location.districtId,
        primaryType: item.primaryType,
        verified: isInstitutionVerified(item.verification),
        card: { ...card, badges: { ...card.badges, featured: true } },
      };
    });
  },
  ["eduatlas-featured-premium-v1"],
  { revalidate: FEATURED_REVALIDATE_SECONDS },
);

/**
 * Cards for the "Öne çıkan" box: first page of a city search without text.
 * Fails open: any backend error hides the box.
 */
export async function loadFeaturedInstitutions(input: {
  text: string;
  page: number;
  cursor?: string | undefined;
  filters: {
    cityId?: string;
    districtId?: string;
    primaryType?: string;
    verification?: string;
  };
}): Promise<InstitutionCardViewData[]> {
  const cityId = input.filters.cityId?.trim();
  if (!cityId || input.text.trim() || input.cursor || input.page > 1) {
    return [];
  }

  try {
    const candidates = await loadCityPremium(cityId);
    return pickFeatured(candidates, {
      districtId: input.filters.districtId,
      primaryType: input.filters.primaryType,
      verifiedOnly: Boolean(input.filters.verification),
    }).map((item) => item.card);
  } catch (error) {
    console.warn(
      "[eduatlas] Featured institutions hidden:",
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}
