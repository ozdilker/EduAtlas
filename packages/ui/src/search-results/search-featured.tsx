import { InstitutionCard } from "../institution/institution-card";
import type { InstitutionCardViewData } from "../institution/institution-card-content";

/** Paid "Öne çıkan" placement above the search results. Renders nothing when empty. */
export function SearchFeatured({ institutions }: { institutions: InstitutionCardViewData[] }) {
  if (institutions.length === 0) {
    return null;
  }

  return (
    <section
      className="ea-search-results__featured"
      aria-labelledby="search-results-featured-heading"
    >
      <h2 id="search-results-featured-heading" className="ea-search-results__featured-title">
        Öne çıkan kurumlar
      </h2>
      <ul className="ea-search-results__grid">
        {institutions.map((institution) => (
          <li key={institution.id} className="ea-search-results__grid-item">
            <InstitutionCard
              data={institution}
              layout="horizontal"
              actions={{ showFavorite: true, showCta: true }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
