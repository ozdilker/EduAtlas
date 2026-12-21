"use server";

import {
  isParentReviewDuplicateError,
  isParentReviewValidationError,
  isUnauthorizedError,
  submitParentReview,
} from "@eduatlas/application";
import { createInstitutionId, parentReviewIdAsString } from "@eduatlas/domain";
import { requireParentSession } from "@/server/auth/current-session";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { notifyOperator } from "@/server/notifications/notify-operator";
import { getParentReviewRepository } from "./repository";

export type SubmitParentReviewActionState = {
  ok: boolean;
  message: string;
};

export async function submitParentReviewAction(
  _prev: SubmitParentReviewActionState,
  formData: FormData,
): Promise<SubmitParentReviewActionState> {
  try {
    const session = await requireParentSession();
    const institutionId = String(formData.get("institutionId") ?? "").trim();
    const rating = Number(formData.get("rating"));
    const reviewText = String(formData.get("reviewText") ?? "");

    const [parentReviewRepository, institutionRepository] = await Promise.all([
      getParentReviewRepository(),
      getInstitutionRepository(),
    ]);

    const { review } = await submitParentReview(
      {
        institutionId,
        parentUserId: session.user.uid,
        authorName: session.user.displayName,
        rating,
        reviewText,
      },
      { parentReviewRepository, institutionRepository },
    );

    const institution = await institutionRepository.getById(createInstitutionId(institutionId));
    if (institution) {
      await notifyOperator({
        kind: "parent_review",
        target: "review",
        reviewId: parentReviewIdAsString(review.id),
        institution,
        text: review.reviewText,
      });
    }

    return {
      ok: true,
      message: "Yorumunuz alındı. İnceleme sonrası yayınlanacaktır.",
    };
  } catch (error) {
    if (isUnauthorizedError(error)) {
      return { ok: false, message: "Yorum göndermek için veli olarak giriş yapmalısınız." };
    }
    if (isParentReviewDuplicateError(error)) {
      return { ok: false, message: error.message };
    }
    if (isParentReviewValidationError(error)) {
      return { ok: false, message: error.message };
    }
    return {
      ok: false,
      message: "Yorum kaydedilemedi. Lütfen daha sonra tekrar deneyin.",
    };
  }
}
