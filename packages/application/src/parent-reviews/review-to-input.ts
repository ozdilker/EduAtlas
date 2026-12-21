import {
  type CreateParentReviewInput,
  institutionIdAsString,
  type ParentReview,
  parentReviewIdAsString,
} from "@eduatlas/domain";

/** Every stored field, so an edit can never silently drop one. */
export function reviewToInput(review: ParentReview): CreateParentReviewInput {
  return {
    ...review,
    id: parentReviewIdAsString(review.id),
    institutionId: institutionIdAsString(review.institutionId),
  };
}
