import { assertOperationAllowed, isBillingProtectionError } from "@eduatlas/application";
import { getInstitutionTypeSlug, type Institution, InstitutionStatus } from "@eduatlas/domain";
import { resolveGeoLabels } from "@eduatlas/firebase/server";
import {
  buildSitemapDocuments,
  createSitemapSnapshot,
  type SitemapBuildResult,
  type SitemapInstitutionRef,
  type SitemapSnapshot,
} from "@eduatlas/seo";
import { unstable_cache } from "next/cache";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getBillingProtectionDeps } from "@/server/billing-protection/repository";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { readSitemapRefFileCached } from "./sitemap-ref-store";

/**
 * Page size for sitemap Firestore iteration (documentId cursor).
 * Avoids repository.list → listAll of the full catalog on the request path.
 */
const SITEMAP_PAGE_SIZE = 1000;

/**
 * Keep each child urlset comfortably under typical serverless response body limits
 * (~4.5MB). ~37k institutions at ~225B/URL ≈ 8.4MB in one file — chunk earlier.
 * Google soft limit remains 50k (SITEMAP_MAX_URLS_PER_FILE); this is a deployment safety cap.
 */
const SITEMAP_URLS_PER_FILE = 20_000;

const SITEMAP_REVALIDATE_SECONDS = 3600;

/**
 * A full scan is ~37k reads, most of the free daily quota. Refs change slowly, so
 * they are rescanned weekly; new institutions can take that long to appear.
 */
const SITEMAP_DATA_REVALIDATE_SECONDS = 7 * 86_400;

type SitemapRefPage = Readonly<{
  readonly refs: readonly SitemapInstitutionRef[];
  readonly nextCursorId: string | null;
}>;

/** Thrown inside the cached loader so that an empty read is never stored. */
class EmptySitemapPageError extends Error {}

export function toSitemapRef(institution: Institution): SitemapInstitutionRef {
  const geo = resolveGeoLabels(institution.location.cityId, institution.location.districtId);
  return Object.freeze({
    slug: institution.slug,
    updatedAt: institution.updatedAt,
    ...(institution.publishedAt ? { publishedAt: institution.publishedAt } : {}),
    createdAt: institution.createdAt,
    citySlug: geo.citySlug,
    districtSlug: geo.districtSlug,
    typeSlug: getInstitutionTypeSlug(institution.primaryType),
  });
}

async function readSitemapRefPage(cursorId: string | null): Promise<SitemapRefPage> {
  const repository = await getInstitutionRepository();
  let institutions: readonly Institution[];
  let nextCursorId: string | null = null;

  if (typeof repository.listPublishedSitemapPage === "function") {
    const page = await repository.listPublishedSitemapPage({
      pageSize: SITEMAP_PAGE_SIZE,
      cursorId,
    });
    institutions = page.items;
    nextCursorId = page.nextCursorId;
  } else {
    // Legacy adapters without sitemap paging — bounded list page (still prefer not listAll).
    const page = await repository.list({
      filters: { status: InstitutionStatus.Published },
      page: 1,
      pageSize: SITEMAP_PAGE_SIZE,
    });
    institutions = page.items;
  }

  // The repository answers with an empty store on quota errors, so never cache "nothing".
  if (institutions.length === 0) {
    throw new EmptySitemapPageError();
  }

  return { refs: institutions.map(toSitemapRef), nextCursorId };
}

/**
 * Only small, plain JSON can go through unstable_cache: the result is serialised
 * (a Map comes back as `{}`) and entries over 2MB are not stored. So refs are
 * cached one page at a time and the snapshot, with its Maps, is derived outside.
 */
const loadSitemapRefPage = unstable_cache(readSitemapRefPage, ["eduatlas-sitemap-ref-page-v1"], {
  revalidate: SITEMAP_DATA_REVALIDATE_SECONDS,
  tags: ["sitemap"],
});

async function collectPublishedSitemapRefs(): Promise<SitemapInstitutionRef[]> {
  const refs: SitemapInstitutionRef[] = [];
  let cursorId: string | null = null;

  do {
    let page: SitemapRefPage;
    try {
      page = await loadSitemapRefPage(cursorId);
    } catch (error) {
      if (error instanceof EmptySitemapPageError) {
        break;
      }
      throw error;
    }
    refs.push(...page.refs);
    cursorId = page.nextCursorId;
  } while (cursorId);

  return refs;
}

/**
 * Sitemap snapshot shared by the index and all child sitemap routes.
 * Reads the stored ref file; the Firestore scan below only runs while no file exists.
 */
export async function loadSitemapSnapshot(): Promise<SitemapSnapshot> {
  const site = getSeoSiteConfig();

  // The stored file costs no Firestore reads, so it is served whatever the billing state.
  const stored = await readSitemapRefFileCached();
  if (stored) {
    return createSitemapSnapshot({
      siteUrl: site.siteUrl,
      generatedAt: new Date().toISOString(),
      institutions: Object.values(stored.refs),
    });
  }

  try {
    await assertOperationAllowed("SITEMAP_SCAN", await getBillingProtectionDeps());
  } catch (error) {
    if (isBillingProtectionError(error)) {
      return createSitemapSnapshot({
        siteUrl: site.siteUrl,
        generatedAt: new Date().toISOString(),
        institutions: [],
      });
    }
    throw error;
  }

  try {
    const institutions = await collectPublishedSitemapRefs();

    return createSitemapSnapshot({
      siteUrl: site.siteUrl,
      generatedAt: new Date().toISOString(),
      institutions,
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "sitemap_snapshot_build_failed",
        message: error instanceof Error ? error.message : String(error),
        timestamp: new Date().toISOString(),
      }),
    );
    // Fail soft: valid empty snapshot keeps /sitemap.xml from 500'ing crawlers.
    return createSitemapSnapshot({
      siteUrl: site.siteUrl,
      generatedAt: new Date().toISOString(),
      institutions: [],
    });
  }
}

export type LoadedSitemapDocuments = Readonly<{
  readonly snapshot: SitemapSnapshot;
  readonly built: SitemapBuildResult;
}>;

/**
 * Builds index children + urlsets; Firestore is only read for uncached ref pages.
 */
export async function loadSitemapDocuments(): Promise<LoadedSitemapDocuments> {
  const snapshot = await loadSitemapSnapshot();
  return Object.freeze({
    snapshot,
    built: buildSitemapDocuments(snapshot, { maxUrlsPerFile: SITEMAP_URLS_PER_FILE }),
  });
}

/** Shorter SWR than before — avoid serving a stale incomplete index for a full day. */
export const SITEMAP_HTTP_CACHE_CONTROL = `public, s-maxage=${SITEMAP_REVALIDATE_SECONDS}, stale-while-revalidate=600`;
