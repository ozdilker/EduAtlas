import { AdminSeoDashboard } from "@eduatlas/ui";
import { getAdminSeoDashboardView } from "@/server/admin/get-admin-seo-dashboard";
import { updateSeoActionTaskAction } from "@/server/admin/seo-action-task-action";
import { refreshSeoSnapshotAction } from "@/server/admin/seo-refresh-action";
import { requireAdminSession } from "@/server/auth/current-session";

export const dynamic = "force-dynamic";
// The refresh button reads up to 100 institutions from this route.
export const maxDuration = 60;

type Props = {
  searchParams?: Promise<{ notice?: string }>;
};

/**
 * SEO + kurum sahiplik özeti — GSC/GA4 snapshot okur. Google API yalnızca yenileme düğmesiyle çağrılır.
 */
export default async function AdminSeoPage({ searchParams }: Props) {
  const session = await requireAdminSession();
  const params = searchParams ? await searchParams : undefined;
  const data = await getAdminSeoDashboardView();

  return (
    <AdminSeoDashboard
      data={data}
      taskAction={updateSeoActionTaskAction}
      refreshAction={refreshSeoSnapshotAction}
      currentAdminUid={session.user.uid}
      {...(params?.notice?.trim() ? { statusMessage: params.notice.trim() } : {})}
    />
  );
}
