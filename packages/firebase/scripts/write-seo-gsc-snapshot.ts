/**
 * Controlled CLI: refresh the Search Console snapshot and the top institution list
 * (`seo_snapshots/latest`, `institutions_latest`, `refresh_status`) via Admin SDK.
 * Same use case as the admin panel button.
 *
 * Prerequisites (names only — never log values), in apps/web/.env.local:
 * - GSC_SERVICE_ACCOUNT_EMAIL, GSC_SERVICE_ACCOUNT_PRIVATE_KEY
 * - FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, FIREBASE_ADMIN_PRIVATE_KEY
 *
 * Usage (writes to Firestore):
 *   npx tsx --env-file=apps/web/.env.local packages/firebase/scripts/write-seo-gsc-snapshot.ts
 *
 * Dry-run (reads institutions, writes nothing):
 *   npx tsx --env-file=apps/web/.env.local packages/firebase/scripts/write-seo-gsc-snapshot.ts --dry-run
 */
import { refreshSeoSnapshot, type SeoRefreshStore } from "@eduatlas/application/seo";
import {
  createFirestoreSeoRefreshStore,
  createFirestoreSeoSnapshotRepository,
  createInMemorySeoSnapshotRepository,
  createServiceAccountSearchConsoleSource,
} from "../src/seo/index";
import { createFirestoreInstitutionRepository, getAdminFirestore } from "../src/server/index";

const SITE_URL = "sc-domain:eduatlas.com.tr";
const DRY_RUN = process.argv.includes("--dry-run");

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing env: ${name}`);
  return value;
}

async function main(): Promise<void> {
  requireEnv("FIREBASE_ADMIN_PROJECT_ID");
  requireEnv("FIREBASE_ADMIN_CLIENT_EMAIL");
  requireEnv("FIREBASE_ADMIN_PRIVATE_KEY");
  const email = requireEnv("GSC_SERVICE_ACCOUNT_EMAIL");
  const privateKey = requireEnv("GSC_SERVICE_ACCOUNT_PRIVATE_KEY");

  const db = getAdminFirestore();
  const noWrites: SeoRefreshStore = {
    getInstitutionList: async () => null,
    saveInstitutionList: async () => {},
    getStatus: async () => null,
    saveStatus: async () => {},
  };
  const result = await refreshSeoSnapshot({
    source: createServiceAccountSearchConsoleSource({ email, privateKey, siteUrl: SITE_URL }),
    snapshotRepository: DRY_RUN
      ? createInMemorySeoSnapshotRepository()
      : createFirestoreSeoSnapshotRepository(db),
    refreshStore: DRY_RUN ? noWrites : createFirestoreSeoRefreshStore(db),
    institutionRepository: createFirestoreInstitutionRepository(db),
  });

  console.log(JSON.stringify({ dryRun: DRY_RUN, ...result }));
  if (!result.ok) process.exit(1);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({ status: "error", message }));
  process.exit(1);
});
