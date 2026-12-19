import { InstitutionStatus, institutionIdAsString } from "@eduatlas/domain";
import type { InstitutionRepository } from "../institutions/institution-repository";
import { matchGscInstitutionUrl } from "./match-gsc-institution-url";
import type { SearchConsoleRow, SearchConsoleSource } from "./search-console-source";
import type {
  SeoInstitutionListRow,
  SeoRefreshStatus,
  SeoRefreshStore,
} from "./seo-institution-list";
import { createSeoSnapshot } from "./seo-snapshot";
import type { SeoSnapshotRepository } from "./seo-snapshot-repository";

export const SEO_INSTITUTION_LIST_LIMIT = 100;
const INSTITUTION_ROW_LIMIT = 250;
const COOLDOWN_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type SeoRefreshResult =
  | Readonly<{ ok: true; institutions: number }>
  | Readonly<{ ok: false; error: string }>;

export type RefreshSeoSnapshotDependencies = Readonly<{
  source: SearchConsoleSource;
  snapshotRepository: SeoSnapshotRepository;
  refreshStore: SeoRefreshStore;
  institutionRepository: Pick<InstitutionRepository, "getBySlug">;
  now?: Date;
}>;

export function isSeoRefreshCoolingDown(status: SeoRefreshStatus | null, now: Date): boolean {
  if (!status) return false;
  return now.getTime() - Date.parse(status.lastAttemptAt) < COOLDOWN_MS;
}

type Candidate = { slug: string; clicks: number; impressions: number; position: number };

function rankCandidates(rows: readonly SearchConsoleRow[]): Candidate[] {
  const bySlug = new Map<string, Candidate>();
  for (const row of rows) {
    const match = matchGscInstitutionUrl(row.key);
    if (match.status !== "matched") continue;
    const current = bySlug.get(match.slug) ?? {
      slug: match.slug,
      clicks: 0,
      impressions: 0,
      position: 0,
    };
    const impressions = current.impressions + row.impressions;
    bySlug.set(match.slug, {
      slug: match.slug,
      clicks: current.clicks + row.clicks,
      impressions,
      // Impression-weighted average position.
      position:
        impressions > 0
          ? (current.position * current.impressions + row.position * row.impressions) / impressions
          : row.position,
    });
  }
  return [...bySlug.values()].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
}

export async function refreshSeoSnapshot(
  deps: RefreshSeoSnapshotDependencies,
): Promise<SeoRefreshResult> {
  const now = deps.now ?? new Date();
  const nowIso = now.toISOString();
  const previous = await deps.refreshStore.getStatus();
  const dateRange = {
    startDate: new Date(now.getTime() - 28 * DAY_MS).toISOString().slice(0, 10),
    endDate: nowIso.slice(0, 10),
  };

  try {
    const [pages, queries, institutionPages, [total]] = await Promise.all([
      deps.source.query({ ...dateRange, dimension: "page", rowLimit: 100 }),
      deps.source.query({ ...dateRange, dimension: "query", rowLimit: 100 }),
      deps.source.query({
        ...dateRange,
        dimension: "page",
        rowLimit: INSTITUTION_ROW_LIMIT,
        pageContains: "/institutions/",
      }),
      deps.source.query({ ...dateRange, dimension: "total", rowLimit: 1 }),
    ]);
    if (pages.length === 0 || institutionPages.length === 0) {
      throw new Error("Search Console returned no page data.");
    }

    const rows: SeoInstitutionListRow[] = [];
    for (const candidate of rankCandidates(institutionPages)) {
      if (rows.length >= SEO_INSTITUTION_LIST_LIMIT) break;
      const institution = await deps.institutionRepository.getBySlug(candidate.slug);
      if (!institution || institution.status !== InstitutionStatus.Published) continue;
      rows.push({
        institutionId: institutionIdAsString(institution.id),
        name: institution.name,
        email: institution.contact.email ?? null,
        cityId: institution.location.cityId,
        districtId: institution.location.districtId,
        profilePath: `/institutions/${institution.slug}`,
        verification: institution.verification,
        clicks: candidate.clicks,
        impressions: candidate.impressions,
        position: candidate.position,
      });
    }
    // An empty result usually means the catalogue was unreadable (quota fallback).
    if (rows.length === 0) throw new Error("No institution could be resolved.");

    const snapshot = createSeoSnapshot({
      updatedAt: nowIso,
      dateRange,
      pages: pages.map(({ key, ...metrics }) => ({ url: key, ...metrics })),
      queries: queries.map(({ key, ...metrics }) => ({ query: key, ...metrics })),
      ...(total
        ? {
            totals: {
              clicks: total.clicks,
              impressions: total.impressions,
              ctr: total.ctr,
              position: total.position,
            },
          }
        : {}),
    });
    await deps.refreshStore.saveInstitutionList({ updatedAt: nowIso, dateRange, rows });
    await deps.snapshotRepository.saveLatest(snapshot);
    await deps.refreshStore.saveStatus({
      lastAttemptAt: nowIso,
      lastSuccessAt: nowIso,
      lastError: null,
    });
    return { ok: true, institutions: rows.length };
  } catch (error) {
    const message = (error instanceof Error ? error.message : "Refresh failed.").slice(0, 300);
    await deps.refreshStore.saveStatus({
      lastAttemptAt: nowIso,
      lastSuccessAt: previous?.lastSuccessAt ?? null,
      lastError: message,
    });
    return { ok: false, error: message };
  }
}
