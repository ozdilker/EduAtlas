import { createInstitutionId, ParentReviewStatus, parentReviewIdAsString } from "@eduatlas/domain";
import { OwnerReviewsPage } from "@eduatlas/ui";
import { redirect } from "next/navigation";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { requireOwnerContext } from "@/server/owner/require-owner-context";
import { formatReviewDate } from "@/server/parent-reviews/format-review-date";
import { replyParentReviewAction } from "@/server/parent-reviews/reply-parent-review-action";
import { getParentReviewRepository } from "@/server/parent-reviews/repository";

export const dynamic = "force-dynamic";

export default async function OwnerReviewsRoute({
  searchParams,
}: {
  searchParams?: Promise<{ notice?: string }>;
}) {
  const { institutionId } = await requireOwnerContext();
  const [institutions, reviewRepository, params] = await Promise.all([
    getInstitutionRepository(),
    getParentReviewRepository(),
    searchParams,
  ]);
  const [institution, reviews] = await Promise.all([
    institutions.getById(createInstitutionId(institutionId)),
    reviewRepository.listByInstitution({
      institutionId,
      status: ParentReviewStatus.Published,
      limit: 50,
    }),
  ]);
  if (!institution) {
    redirect("/owner/onboarding?reason=missing_institution");
  }

  return (
    <OwnerReviewsPage
      institutionName={institution.name}
      {...(institution.logoUrl ? { institutionLogoUrl: institution.logoUrl } : {})}
      reviews={reviews.map((review) => ({
        id: parentReviewIdAsString(review.id),
        rating: review.rating,
        reviewText: review.reviewText,
        authorInitials: review.authorInitials,
        createdAtLabel: formatReviewDate(review.createdAt),
        ...(review.replyText ? { replyText: review.replyText } : {}),
        ...(review.replyStatus ? { replyStatus: review.replyStatus } : {}),
      }))}
      replyAction={replyParentReviewAction}
      {...(params?.notice ? { statusMessage: params.notice.slice(0, 200) } : {})}
    />
  );
}
