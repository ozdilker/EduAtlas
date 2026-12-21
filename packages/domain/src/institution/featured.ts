/** What the featured box needs to know about a Premium institution. */
export type FeaturedCandidate = Readonly<{
  districtId: string;
  primaryType: string;
  verified: boolean;
}>;

export type FeaturedFilters = Readonly<{
  districtId?: string | undefined;
  primaryType?: string | undefined;
  verifiedOnly?: boolean | undefined;
}>;

export const FEATURED_LIMIT = 3;

/**
 * Picks the institutions shown as "Öne çıkan": those matching the filters, at most `limit`,
 * in random order so that every Premium institution gets a turn.
 */
export function pickFeatured<T extends FeaturedCandidate>(
  candidates: readonly T[],
  filters: FeaturedFilters,
  random: () => number = Math.random,
  limit: number = FEATURED_LIMIT,
): T[] {
  const pool = candidates.filter(
    (item) =>
      (!filters.districtId || item.districtId === filters.districtId) &&
      (!filters.primaryType || item.primaryType === filters.primaryType) &&
      (!filters.verifiedOnly || item.verified),
  );

  // Fisher-Yates on the filtered copy.
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [pool[index], pool[other]] = [pool[other] as T, pool[index] as T];
  }

  return pool.slice(0, limit);
}
