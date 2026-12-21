import {
  buildAuthorInitials,
  createInstitutionId,
  createParentReview,
  createParentReviewId,
  type ParentReview,
  ParentReviewStatus,
} from "@eduatlas/domain";
import type { InstitutionRepository } from "../institutions/institution-repository";
import { ParentReviewDuplicateError, ParentReviewValidationError } from "./errors";
import type { ParentReviewRepository } from "./parent-review-repository";

export type SubmitParentReviewInput = Readonly<{
  readonly institutionId: string;
  readonly parentUserId: string;
  readonly rating: number;
  readonly reviewText: string;
  readonly authorName?: string;
  readonly now?: string;
}>;

export type SubmitParentReviewDependencies = Readonly<{
  readonly parentReviewRepository: ParentReviewRepository;
  readonly institutionRepository: InstitutionRepository;
}>;

export type SubmitParentReviewResult = Readonly<{
  readonly review: ParentReview;
}>;

export function parentReviewIdFor(institutionId: string, parentUserId: string): string {
  return `pr_${institutionId}_${parentUserId}`;
}

export async function submitParentReview(
  input: SubmitParentReviewInput,
  deps: SubmitParentReviewDependencies,
): Promise<SubmitParentReviewResult> {
  const institutionId = input.institutionId.trim();
  const parentUserId = input.parentUserId.trim();
  if (!institutionId) {
    throw new ParentReviewValidationError("Kurum kimliği gerekli.");
  }
  if (!parentUserId) {
    throw new ParentReviewValidationError("Veli oturumu gerekli.");
  }

  const institution = await deps.institutionRepository.getById(createInstitutionId(institutionId));
  if (!institution) {
    throw new ParentReviewValidationError("Kurum bulunamadı.");
  }

  // One review per parent and institution: the id itself is the uniqueness rule.
  const reviewId = parentReviewIdFor(institutionId, parentUserId);
  const existing = await deps.parentReviewRepository.getById(createParentReviewId(reviewId));
  if (existing) {
    throw new ParentReviewDuplicateError();
  }

  const now = input.now ?? new Date().toISOString();

  let review: ParentReview;
  try {
    review = createParentReview({
      id: reviewId,
      institutionId,
      parentUserId,
      authorInitials: buildAuthorInitials(input.authorName),
      rating: input.rating,
      reviewText: input.reviewText,
      status: ParentReviewStatus.Pending,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    throw new ParentReviewValidationError(
      error instanceof Error ? error.message : "Yorum geçersiz.",
    );
  }

  const saved = await deps.parentReviewRepository.save(review);
  return { review: saved };
}
