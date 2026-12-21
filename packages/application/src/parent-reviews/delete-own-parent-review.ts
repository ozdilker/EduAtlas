import { createParentReviewId, institutionIdAsString } from "@eduatlas/domain";
import { ParentReviewNotFoundError } from "./errors";
import type { ParentReviewRepository } from "./parent-review-repository";
import { refreshParentReviewSummary } from "./summary";

export async function deleteOwnParentReview(
  input: Readonly<{ reviewId: string; parentUserId: string }>,
  deps: { readonly parentReviewRepository: ParentReviewRepository },
): Promise<void> {
  const id = createParentReviewId(input.reviewId);
  const existing = await deps.parentReviewRepository.getById(id);
  // Another parent's review reads as missing, so ids cannot be probed.
  if (!existing || existing.parentUserId !== input.parentUserId) {
    throw new ParentReviewNotFoundError();
  }
  await deps.parentReviewRepository.delete(id);
  await refreshParentReviewSummary(
    institutionIdAsString(existing.institutionId),
    deps.parentReviewRepository,
  );
}
