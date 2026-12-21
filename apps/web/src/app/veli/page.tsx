import { parentReviewIdAsString } from "@eduatlas/domain";
import { ParentOwnReviews, ParentProfilePage } from "@eduatlas/ui";
import type { Metadata } from "next";
import { logoutAction } from "@/server/auth/auth-actions";
import { getCurrentUser } from "@/server/auth/current-session";
import { assertParentPortalAccess } from "@/server/auth/guards";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { deleteParentReviewAction } from "@/server/parent-reviews/delete-parent-review-action";
import { getParentReviewRepository } from "@/server/parent-reviews/repository";

export const metadata: Metadata = {
  title: "Veli profili",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Parent profile — favorites and compare (auth required).
 */
export default async function ParentProfileRoute() {
  await assertParentPortalAccess("/veli");
  const user = await getCurrentUser();

  if (!user) {
    return null;
  }

  const reviews = await loadOwnReviews(user.uid);

  return (
    <ParentProfilePage
      displayName={user.displayName}
      email={user.email}
      logoutAction={logoutAction}
    >
      <ParentOwnReviews reviews={reviews} deleteAction={deleteParentReviewAction} />
    </ParentProfilePage>
  );
}

const STATUS_LABELS = {
  pending: "Onay bekliyor",
  published: "Yayında",
  rejected: "Onaylanmadı",
} as const;

/** Fail-open: favorites must still load when reviews cannot be read. */
async function loadOwnReviews(parentUserId: string) {
  try {
    const [reviewRepository, institutions] = await Promise.all([
      getParentReviewRepository(),
      getInstitutionRepository(),
    ]);
    const reviews = await reviewRepository.listByParent(parentUserId, 20);
    return await Promise.all(
      reviews.map(async (review) => {
        const institution = await institutions.getById(review.institutionId);
        return {
          id: parentReviewIdAsString(review.id),
          institutionName: institution?.name ?? "Kurum",
          ...(institution ? { href: `/institutions/${institution.slug}` } : {}),
          rating: review.rating,
          reviewText: review.reviewText,
          statusLabel: STATUS_LABELS[review.status],
        };
      }),
    );
  } catch {
    return [];
  }
}
