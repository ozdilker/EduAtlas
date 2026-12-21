import { AdminParentReviewsPage } from "@eduatlas/ui";
import { getAdminParentReviews } from "@/server/admin/get-admin-parent-reviews";
import {
  moderateParentReviewAction,
  moderateParentReviewReplyAction,
} from "@/server/admin/parent-review-moderation-action";

export const dynamic = "force-dynamic";

type Props = {
  searchParams?: Promise<{ notice?: string }>;
};

export default async function AdminParentReviewsRoute({ searchParams }: Props) {
  const params = searchParams ? await searchParams : undefined;
  const data = await getAdminParentReviews();

  return (
    <AdminParentReviewsPage
      pending={data.pending}
      published={data.published}
      replies={data.replies}
      moderateAction={moderateParentReviewAction}
      moderateReplyAction={moderateParentReviewReplyAction}
      {...(params?.notice?.trim() ? { statusMessage: params.notice.trim() } : {})}
    />
  );
}
