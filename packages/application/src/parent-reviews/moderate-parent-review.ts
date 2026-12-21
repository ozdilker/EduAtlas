import {
  createParentReview,
  createParentReviewId,
  institutionIdAsString,
  type ParentReview,
  ParentReviewStatus,
} from "@eduatlas/domain";
import { ParentReviewNotFoundError, ParentReviewValidationError } from "./errors";
import type { ParentReviewRepository } from "./parent-review-repository";
import { reviewToInput } from "./review-to-input";
import { refreshParentReviewSummary } from "./summary";

export type ModerateParentReviewAction = "publish" | "reject" | "unpublish";

export type ModerateParentReviewInput = Readonly<{
  readonly reviewId: string;
  readonly action: ModerateParentReviewAction;
  readonly moderatedBy: string;
  readonly now?: string;
}>;

export type ModerateParentReviewDependencies = Readonly<{
  readonly parentReviewRepository: ParentReviewRepository;
}>;

export type ModerateParentReviewResult = Readonly<{
  readonly review: ParentReview;
  /** True only when this call made the review public; drives the institution mail. */
  readonly newlyPublished: boolean;
}>;

export async function moderateParentReview(
  input: ModerateParentReviewInput,
  deps: ModerateParentReviewDependencies,
): Promise<ModerateParentReviewResult> {
  const moderatedBy = input.moderatedBy.trim();
  if (!moderatedBy) {
    throw new ParentReviewValidationError("Admin kimliği gerekli.");
  }
  if (!["publish", "reject", "unpublish"].includes(input.action)) {
    throw new ParentReviewValidationError("Geçersiz moderasyon işlemi.");
  }

  const existing = await deps.parentReviewRepository.getById(createParentReviewId(input.reviewId));
  if (!existing) {
    throw new ParentReviewNotFoundError();
  }

  const now = input.now ?? new Date().toISOString();
  const nextStatus =
    input.action === "publish" ? ParentReviewStatus.Published : ParentReviewStatus.Rejected;

  const updated = createParentReview({
    ...reviewToInput(existing),
    status: nextStatus,
    updatedAt: now,
    moderatedAt: now,
    moderatedBy,
  });

  const saved = await deps.parentReviewRepository.update(updated);
  await refreshParentReviewSummary(
    institutionIdAsString(saved.institutionId),
    deps.parentReviewRepository,
  );
  return {
    review: saved,
    newlyPublished:
      nextStatus === ParentReviewStatus.Published &&
      existing.status !== ParentReviewStatus.Published,
  };
}
