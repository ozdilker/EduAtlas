"use client";

import { Fragment, type ReactNode } from "react";
import { InstitutionCard } from "../institution/institution-card";
import type { InstitutionCardViewData } from "../institution/institution-card-content";
import { cn } from "../lib/cn";
import { getStaticSearchResultInstitutions } from "./search-results-content";

export type SearchResultsGridProps = {
  institutions?: InstitutionCardViewData[];
  className?: string;
  /** Rendered as its own row after the fifth result. */
  inlineAd?: ReactNode;
};

/**
 * Responsive grid of static institution cards.
 */
export function SearchResultsGrid({
  institutions = getStaticSearchResultInstitutions(),
  className,
  inlineAd,
}: SearchResultsGridProps) {
  return (
    <section
      className={cn("ea-search-results__grid-section", className)}
      aria-labelledby="search-results-grid-heading"
    >
      <h2 id="search-results-grid-heading" className="ea-sr-only">
        Arama sonuçları
      </h2>
      <ul className="ea-search-results__grid">
        {institutions.map((institution, index) => (
          <Fragment key={institution.id}>
            <li className="ea-search-results__grid-item">
              <InstitutionCard
                data={institution}
                layout="horizontal"
                actions={{ showFavorite: true, showCta: true }}
              />
            </li>
            {inlineAd && index === Math.min(4, institutions.length - 1) ? (
              <li className="ea-search-results__grid-item">{inlineAd}</li>
            ) : null}
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
