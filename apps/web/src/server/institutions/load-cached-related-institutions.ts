import { type Institution, institutionIdAsString } from "@eduatlas/domain";
import { resolveGeoLabels } from "@eduatlas/firebase/server";
import type { InstitutionCardViewData } from "@eduatlas/ui";
import { unstable_cache } from "next/cache";
import { RELATED_FIRESTORE_LIMIT, RELATED_UI_LIMIT } from "./get-public-institution-profile";
import { getInstitutionRepository } from "./repository";
import { toInstitutionCardView } from "./to-profile-view";

const RELATED_REVALIDATE_SECONDS = 86_400;

/** Thrown inside the cache callback so an empty (e.g. quota fallback) result is not stored. */
class EmptyRelatedResult extends Error {}

// Every profile in a city shows candidates from the same short list, so cache it per city.
const loadCityCards = unstable_cache(
  async (cityId: string): Promise<InstitutionCardViewData[]> => {
    const repository = await getInstitutionRepository();
    if (!repository.listRelatedPublishedByCity) {
      throw new Error(
        "InstitutionRepository.listRelatedPublishedByCity is required for related institution queries.",
      );
    }
    const candidates = await repository.listRelatedPublishedByCity(cityId, RELATED_FIRESTORE_LIMIT);
    if (candidates.length === 0) {
      throw new EmptyRelatedResult();
    }
    return candidates.map((item) =>
      toInstitutionCardView(item, resolveGeoLabels(item.location.cityId, item.location.districtId)),
    );
  },
  ["eduatlas-related-city-cards-v1"],
  { revalidate: RELATED_REVALIDATE_SECONDS },
);

export async function loadCachedRelatedInstitutions(
  institution: Institution,
): Promise<readonly InstitutionCardViewData[]> {
  const currentId = institutionIdAsString(institution.id);
  let cards: InstitutionCardViewData[];
  try {
    cards = await loadCityCards(institution.location.cityId);
  } catch (error) {
    if (error instanceof EmptyRelatedResult) return [];
    throw error;
  }
  return cards.filter((card) => card.id !== currentId).slice(0, RELATED_UI_LIMIT);
}
