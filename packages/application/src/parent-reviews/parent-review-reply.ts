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

type Deps = { readonly parentReviewRepository: ParentReviewRepository };

/** `institutionId` must come from the owner's session, never from the form. */
export async function submitParentReviewReply(
  input: Readonly<{ reviewId: string; institutionId: string; replyText: string; now?: string }>,
  deps: Deps,
): Promise<ParentReview> {
  const existing = await deps.parentReviewRepository.getById(createParentReviewId(input.reviewId));
  if (
    !existing ||
    institutionIdAsString(existing.institutionId) !== input.institutionId ||
    existing.status !== ParentReviewStatus.Published
  ) {
    throw new ParentReviewNotFoundError();
  }
  if (existing.replyText && existing.replyStatus !== ParentReviewStatus.Rejected) {
    throw new ParentReviewValidationError("Bu yoruma zaten bir yanıt yazdınız.");
  }
  if (!input.replyText.trim()) {
    throw new ParentReviewValidationError("Yanıt boş olamaz.");
  }

  const now = input.now ?? new Date().toISOString();
  let updated: ParentReview;
  try {
    updated = createParentReview({
      ...reviewToInput(existing),
      replyText: input.replyText,
      replyStatus: ParentReviewStatus.Pending,
      replyAt: now,
      updatedAt: now,
    });
  } catch {
    throw new ParentReviewValidationError("Yanıt 10–1000 karakter olmalı.");
  }
  return deps.parentReviewRepository.update(updated);
}

export async function moderateParentReviewReply(
  input: Readonly<{ reviewId: string; action: "publish" | "reject"; now?: string }>,
  deps: Deps,
): Promise<ParentReview> {
  const existing = await deps.parentReviewRepository.getById(createParentReviewId(input.reviewId));
  if (!existing?.replyText) {
    throw new ParentReviewNotFoundError("Yanıt bulunamadı.");
  }
  if (input.action !== "publish" && input.action !== "reject") {
    throw new ParentReviewValidationError("Geçersiz moderasyon işlemi.");
  }
  return deps.parentReviewRepository.update(
    createParentReview({
      ...reviewToInput(existing),
      replyStatus:
        input.action === "publish" ? ParentReviewStatus.Published : ParentReviewStatus.Rejected,
      updatedAt: input.now ?? new Date().toISOString(),
    }),
  );
}
