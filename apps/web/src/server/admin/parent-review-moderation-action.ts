"use server";

import {
  isParentReviewNotFoundError,
  isParentReviewValidationError,
  isUnauthorizedError,
  type ModerateParentReviewAction,
  moderateParentReview,
  moderateParentReviewReply,
} from "@eduatlas/application";
import { institutionIdAsString } from "@eduatlas/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminSession } from "@/server/auth/current-session";
import { notifyInstitutionAboutReview } from "@/server/parent-reviews/notify-institution";
import { getParentReviewRepository } from "@/server/parent-reviews/repository";

function withNotice(message: string): never {
  revalidatePath("/admin/parent-reviews");
  redirect(`/admin/parent-reviews?${new URLSearchParams({ notice: message })}`);
}

function errorMessage(error: unknown): string {
  if (isUnauthorizedError(error)) return "Yönetim paneli için yetkiniz yok.";
  if (isParentReviewNotFoundError(error) || isParentReviewValidationError(error)) {
    return error.message;
  }
  return "Moderasyon başarısız.";
}

/** Admin: publish / reject / unpublish a parent review. */
export async function moderateParentReviewAction(formData: FormData): Promise<void> {
  const action = String(formData.get("action") ?? "").trim() as ModerateParentReviewAction;
  // `redirect` throws, so it stays outside the try block.
  let notice: string;
  try {
    const session = await requireAdminSession();
    const { review, newlyPublished } = await moderateParentReview(
      {
        reviewId: String(formData.get("reviewId") ?? "").trim(),
        action,
        moderatedBy: session.user.uid,
      },
      { parentReviewRepository: await getParentReviewRepository() },
    );
    if (newlyPublished) {
      await notifyInstitutionAboutReview(institutionIdAsString(review.institutionId));
    }
    const label =
      action === "publish"
        ? "onaylandı"
        : action === "unpublish"
          ? "yayından kaldırıldı"
          : "reddedildi";
    notice = `Yorum ${label}.`;
  } catch (error) {
    notice = errorMessage(error);
  }
  withNotice(notice);
}

/** Admin: publish / reject an institution's reply. */
export async function moderateParentReviewReplyAction(formData: FormData): Promise<void> {
  const action = String(formData.get("action") ?? "") === "publish" ? "publish" : "reject";
  let notice: string;
  try {
    await requireAdminSession();
    await moderateParentReviewReply(
      { reviewId: String(formData.get("reviewId") ?? "").trim(), action },
      { parentReviewRepository: await getParentReviewRepository() },
    );
    notice = action === "publish" ? "Yanıt onaylandı." : "Yanıt reddedildi.";
  } catch (error) {
    notice = errorMessage(error);
  }
  withNotice(notice);
}
