import { buildSeoInstitutionCsv } from "@eduatlas/application/seo";
import { NextResponse } from "next/server";
import { describeSeoListRow } from "@/server/admin/get-admin-seo-dashboard";
import { requireAdminSession } from "@/server/auth/current-session";
import { getSeoRefreshStore } from "@/server/seo/refresh-seo";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdminSession();
  } catch {
    return new NextResponse(null, { status: 401 });
  }
  const list = await getSeoRefreshStore().getInstitutionList();
  if (!list) return new NextResponse(null, { status: 404 });
  return new NextResponse(buildSeoInstitutionCsv(list, describeSeoListRow), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="eduatlas-kurumlar-${list.dateRange.endDate}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
