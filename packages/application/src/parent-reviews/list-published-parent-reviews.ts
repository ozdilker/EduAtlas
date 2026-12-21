import { type ParentReview, ParentReviewStatus } from "@eduatlas/domain";
import type { ParentReviewRepository } from "./parent-review-repository";

export const DEFAULT_PUBLISHED_PARENT_REVIEWS_LIMIT = 5;

export type ListPublishedParentReviewsInput = Readonly<{
  readonly institutionId: string;
  readonly limit?: number;
}>;

export type ListPublishedParentReviewsResult = Readonly<{
  readonly reviews: readonly ParentReview[];
  readonly publishedCount: number;
  readonly averageRating: number | null;
}>;

const EMPTY: ListPublishedParentReviewsResult = Object.freeze({
  reviews: Object.freeze([]),
  publishedCount: 0,
  averageRating: null,
});

/** Totals come from the summary; reviews are queried only when there are any. */
export async function listPublishedParentReviews(
  input: ListPublishedParentReviewsInput,
  deps: { readonly parentReviewRepository: ParentReviewRepository },
): Promise<ListPublishedParentReviewsResult> {
  const institutionId = input.institutionId.trim();
  const limit = input.limit ?? DEFAULT_PUBLISHED_PARENT_REVIEWS_LIMIT;
  if (!institutionId) return EMPTY;

  const summary = await deps.parentReviewRepository.getSummary(institutionId);
  if (!summary || summary.count === 0) return EMPTY;

  const reviews = await deps.parentReviewRepository.listByInstitution({
    institutionId,
    status: ParentReviewStatus.Published,
    limit: Math.max(1, Math.min(limit, 50)),
  });

  return {
    reviews,
    publishedCount: summary.count,
    averageRating: Math.round((summary.ratingSum / summary.count) * 10) / 10,
  };
}
