import { ParentReviewStatus } from "@eduatlas/domain";
import type { ParentReviewRepository, ParentReviewSummary } from "./parent-review-repository";

/** Upper bound of reviews read for one institution. */
export const PARENT_REVIEWS_PER_INSTITUTION_LIMIT = 500;

/** Rebuilds the published totals after any change; recomputing cannot drift like counters. */
export async function refreshParentReviewSummary(
  institutionId: string,
  repository: ParentReviewRepository,
): Promise<ParentReviewSummary> {
  const [published, previous] = await Promise.all([
    repository.listByInstitution({
      institutionId,
      status: ParentReviewStatus.Published,
      limit: PARENT_REVIEWS_PER_INSTITUTION_LIMIT,
    }),
    repository.getSummary(institutionId),
  ]);
  const summary: ParentReviewSummary = Object.freeze({
    institutionId,
    count: published.length,
    ratingSum: published.reduce((sum, review) => sum + review.rating, 0),
    ...(previous?.lastInviteAt ? { lastInviteAt: previous.lastInviteAt } : {}),
  });
  await repository.saveSummary(summary);
  return summary;
}
