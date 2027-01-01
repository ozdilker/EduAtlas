import { AdminOverviewPage } from "@eduatlas/ui";
import type { Metadata } from "next";
import { approveInstitutionClaimAction } from "@/server/admin/approve-institution-claim-action";
import { getAdminOverviewView } from "@/server/admin/get-admin-overview";
import {
  getAdminLeadSummary,
  getAdminOverviewClaims,
} from "@/server/admin/get-admin-overview-requests";
import { requireAdminSession } from "@/server/auth/current-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Genel bakış | EduAtlas Admin",
  robots: { index: false, follow: false },
};

/**
 * Admin landing — executive Overview dashboard.
 * Composes existing acquisition / review / AI workforce services.
 */
export default async function AdminHomePage() {
  // The layout redirects visitors without a session; this keeps their request from reading data.
  const session = await requireAdminSession().catch(() => null);
  if (!session) return null;
  const [data, claims, leadSummary] = await Promise.all([
    getAdminOverviewView(),
    getAdminOverviewClaims(),
    getAdminLeadSummary(),
  ]);
  return (
    <AdminOverviewPage
      data={data}
      claims={claims}
      leadSummary={leadSummary}
      approveClaimAction={approveInstitutionClaimAction}
    />
  );
}
