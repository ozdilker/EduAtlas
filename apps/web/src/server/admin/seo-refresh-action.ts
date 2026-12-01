"use server";

import { isSeoRefreshCoolingDown } from "@eduatlas/application/seo";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminSession } from "@/server/auth/current-session";
import { getSeoRefreshStore, runSeoRefresh } from "../seo/refresh-seo";

export async function refreshSeoSnapshotAction(): Promise<void> {
  await requireAdminSession();
  const status = await getSeoRefreshStore().getStatus();
  let notice: string;
  if (isSeoRefreshCoolingDown(status, new Date())) {
    notice = "Son denemeden bu yana 5 dakika geçmedi. Biraz sonra tekrar deneyin.";
  } else {
    const result = await runSeoRefresh();
    notice = result.ok
      ? `Search Console verisi yenilendi (${result.institutions} kurum).`
      : `Yenileme başarısız: ${result.error}`;
    revalidatePath("/admin/seo");
  }
  redirect(`/admin/seo?${new URLSearchParams({ notice })}`);
}
