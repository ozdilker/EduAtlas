import {
  refreshSeoSnapshot,
  type SeoRefreshResult,
  type SeoRefreshStore,
} from "@eduatlas/application/seo";
import {
  createFirestoreSeoRefreshStore,
  createServiceAccountSearchConsoleSource,
} from "@eduatlas/firebase/seo";
import { getAdminFirestore } from "@eduatlas/firebase/server";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { getSeoSnapshotRepository } from "./seo-snapshot-repository";

export function getSeoRefreshStore(): SeoRefreshStore {
  return createFirestoreSeoRefreshStore(getAdminFirestore());
}

export async function runSeoRefresh(): Promise<SeoRefreshResult> {
  const email = process.env.GSC_SERVICE_ACCOUNT_EMAIL?.trim();
  const privateKey = process.env.GSC_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  if (!email || !privateKey) {
    return { ok: false, error: "Search Console servis hesabı tanımlı değil." };
  }
  return refreshSeoSnapshot({
    source: createServiceAccountSearchConsoleSource({
      email,
      privateKey,
      siteUrl: "sc-domain:eduatlas.com.tr",
    }),
    snapshotRepository: await getSeoSnapshotRepository(),
    refreshStore: getSeoRefreshStore(),
    institutionRepository: await getInstitutionRepository(),
  });
}
