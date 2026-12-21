"use server";

import { deleteOwnParentReview } from "@eduatlas/application";
import { revalidatePath } from "next/cache";
import { requireParentSession } from "@/server/auth/current-session";
import { getParentReviewRepository } from "./repository";

export async function deleteParentReviewAction(formData: FormData): Promise<void> {
  const session = await requireParentSession();
  try {
    await deleteOwnParentReview(
      { reviewId: String(formData.get("reviewId") ?? ""), parentUserId: session.user.uid },
      { parentReviewRepository: await getParentReviewRepository() },
    );
  } catch (error) {
    console.warn("[parent-review] delete failed", error instanceof Error ? error.name : "");
  }
  revalidatePath("/veli");
}
