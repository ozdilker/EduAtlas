"use server";

import {
  isParentReviewNotFoundError,
  isParentReviewValidationError,
  submitParentReviewReply,
} from "@eduatlas/application";
import { createInstitutionId, parentReviewIdAsString } from "@eduatlas/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { notifyOperator } from "@/server/notifications/notify-operator";
import { requireOwnerContext } from "@/server/owner/require-owner-context";
import { getParentReviewRepository } from "./repository";

export async function replyParentReviewAction(formData: FormData): Promise<void> {
  const { institutionId } = await requireOwnerContext();
  // `redirect` throws, so it stays outside the try block.
  let notice: string;
  try {
    const review = await submitParentReviewReply(
      {
        reviewId: String(formData.get("reviewId") ?? ""),
        institutionId,
        replyText: String(formData.get("replyText") ?? ""),
      },
      { parentReviewRepository: await getParentReviewRepository() },
    );
    const institutions = await getInstitutionRepository();
    const institution = await institutions.getById(createInstitutionId(institutionId));
    if (institution && review.replyText) {
      await notifyOperator({
        kind: "parent_review",
        target: "reply",
        reviewId: parentReviewIdAsString(review.id),
        institution,
        text: review.replyText,
      });
    }
    notice = "Yanıtınız alındı. Onaydan sonra yayınlanacak.";
  } catch (error) {
    notice =
      isParentReviewNotFoundError(error) || isParentReviewValidationError(error)
        ? error.message
        : "Yanıt kaydedilemedi. Lütfen tekrar deneyin.";
  }
  revalidatePath("/owner/reviews");
  redirect(`/owner/reviews?${new URLSearchParams({ notice })}`);
}
