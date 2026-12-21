import {
  institutionIdAsString,
  type ParentReview,
  ParentReviewStatus,
  parentReviewIdAsString,
} from "@eduatlas/domain";
import type { AdminParentReviewRow } from "@eduatlas/ui";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { getParentReviewRepository } from "@/server/parent-reviews/repository";

export async function getAdminParentReviews(limit = 50): Promise<{
  pending: readonly AdminParentReviewRow[];
  published: readonly AdminParentReviewRow[];
  replies: readonly AdminParentReviewRow[];
}> {
  const repo = await getParentReviewRepository();
  const [pending, published, replies, institutions] = await Promise.all([
    repo.listByStatus(ParentReviewStatus.Pending, limit),
    repo.listByStatus(ParentReviewStatus.Published, limit),
    repo.listByReplyStatus(ParentReviewStatus.Pending, limit),
    getInstitutionRepository(),
  ]);

  const toRow = async (review: ParentReview): Promise<AdminParentReviewRow> => {
    const institution = await institutions.getById(review.institutionId);
    const institutionId = institutionIdAsString(review.institutionId);
    return {
      id: parentReviewIdAsString(review.id),
      institutionId,
      institutionName: institution?.name ?? institutionId,
      authorInitials: review.authorInitials,
      rating: review.rating,
      reviewText: review.reviewText,
      status: review.status,
      createdAt: review.createdAt,
      ...(review.replyText ? { replyText: review.replyText } : {}),
      ...(review.moderatedAt ? { moderatedAt: review.moderatedAt } : {}),
    };
  };

  return {
    pending: await Promise.all(pending.map(toRow)),
    published: await Promise.all(published.map(toRow)),
    replies: await Promise.all(replies.map(toRow)),
  };
}
