import {
  type AdRepository,
  type AdSalesRepository,
  createInMemoryAdRepository,
  createInMemoryAdSalesRepository,
} from "@eduatlas/application";
import {
  getFirebaseServerEnv,
  isFirebaseAdminCertConfigured,
  shouldUseFirebaseEmulators,
} from "@eduatlas/config";
import type { AdCampaign } from "@eduatlas/domain";
import {
  createFirestoreAdRepository,
  createFirestoreAdSalesRepository,
  getAdminFirestore,
} from "@eduatlas/firebase/server";

let repository: AdRepository | undefined;
let cache: { at: number; value: readonly AdCampaign[] } | undefined;
const TTL_MS = 5 * 60_000;
/** An ad must never hold a page back while Firestore is slow or unreachable. */
const LOAD_TIMEOUT_MS = 1500;

function canUseFirebase(): boolean {
  const env = getFirebaseServerEnv();
  if (!(env.FIREBASE_ADMIN_PROJECT_ID ?? env.NEXT_PUBLIC_FIREBASE_PROJECT_ID)) return false;
  if (shouldUseFirebaseEmulators(env)) return true;
  return isFirebaseAdminCertConfigured(env) || Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
}

export function getAdRepository(): AdRepository {
  repository ??= canUseFirebase()
    ? createFirestoreAdRepository(getAdminFirestore())
    : createInMemoryAdRepository();
  return repository;
}

let salesRepository: AdSalesRepository | undefined;

export function getAdSalesRepository(): AdSalesRepository {
  salesRepository ??= canUseFirebase()
    ? createFirestoreAdSalesRepository(getAdminFirestore())
    : createInMemoryAdSalesRepository(getAdRepository());
  return salesRepository;
}

/** Errors are cached as "no ads" so a quota outage does not add a read to every page view. */
export async function getCachedCampaigns(): Promise<readonly AdCampaign[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const value = await Promise.race([
    getAdRepository()
      .listAll()
      .catch(() => []),
    new Promise<readonly AdCampaign[]>((resolve) => {
      timer = setTimeout(() => resolve([]), LOAD_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
  cache = { at: Date.now(), value };
  return value;
}

export function clearCampaignCache(): void {
  cache = undefined;
}
