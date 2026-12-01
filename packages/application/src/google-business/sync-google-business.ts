import {
  createGoogleBusinessSnapshot,
  createInstitution,
  createInstitutionId,
  decideGoogleBusinessSync,
  GoogleBusinessMatchMethod,
  GoogleBusinessSyncStatus,
  type Institution,
  institutionIdAsString,
  planGoogleBusinessRetry,
} from "@eduatlas/domain";
import { InstitutionNotFoundError } from "../institutions/errors";
import type { InstitutionRepository } from "../institutions/institution-repository";
import { toCreateInstitutionInput } from "../institution-quality/with-recalculated-institution-quality";
import {
  decideGooglePlacesPilotAccess,
  GOOGLE_PLACES_PILOT_SKIP_REASONS,
  resolveGooglePlacesPilotGuardConfig,
  type GooglePlacesPilotGuardConfig,
} from "./google-places-pilot-guard";
import {
  decideGooglePlacesPilotPlaceIdGate,
  GOOGLE_PLACES_PILOT_EXPECTED_PLACE_IDS,
} from "./google-places-pilot-expected-place-ids";
import {
  buildGooglePlaceSearchQuery,
  type GooglePlacesProvider,
} from "./google-places-provider";
import { pickBestGooglePlaceMatch } from "./match-google-place";

export type SyncGoogleBusinessInput = Readonly<{
  readonly institutionId: string;
  /** Force Places Details refresh (keep placeId when present). */
  readonly force?: boolean;
  /** Clear placeId and re-run Text Search match. */
  readonly rematch?: boolean;
  readonly cityName?: string;
  readonly districtName?: string;
  readonly now?: Date;
}>;

export type SyncGoogleBusinessResult = Readonly<{
  readonly institution: Institution;
  readonly skipped: boolean;
  readonly reason: string;
}>;

export type SyncGoogleBusinessDependencies = Readonly<{
  readonly institutionRepository: InstitutionRepository;
  readonly placesProvider: GooglePlacesProvider;
  /**
   * Optional pilot guard override (tests / explicit callers).
   * When omitted, reads `GOOGLE_PLACES_PILOT_ALLOWLIST` + `GOOGLE_PLACES_PILOT_DRY_RUN`.
   */
  readonly pilotGuard?: GooglePlacesPilotGuardConfig;
  /**
   * Optional expected Place ID map override (tests only).
   * Production uses the frozen Faz 8F server-side registry.
   * Never accept client-supplied Place IDs here.
   */
  readonly expectedPlaceIds?: ReadonlyMap<string, string>;
}>;

/**
 * Lazy / admin Google Business sync. Never stores review bodies or reviewer PII.
 *
 * Pilot write-guard: empty allowlist or non-listed institution ⇒ skip (no Places API, no write).
 * Dry-run allowlisted sync may call Places but never persists googleBusiness.
 * Faz 8H: allowlisted sync must resolve a Place ID that exactly matches the server-side
 * expected registry before Place Details or Firestore writes.
 */
export async function syncGoogleBusiness(
  input: SyncGoogleBusinessInput,
  deps: SyncGoogleBusinessDependencies,
): Promise<SyncGoogleBusinessResult> {
  const now = input.now ?? new Date();
  const institutionId = createInstitutionId(input.institutionId);
  const loaded = await deps.institutionRepository.getById(institutionId);

  if (!loaded) {
    throw new InstitutionNotFoundError({ id: institutionId });
  }

  const institutionIdString = institutionIdAsString(loaded.id);
  const pilotGuard = deps.pilotGuard ?? resolveGooglePlacesPilotGuardConfig();
  const pilotAccess = decideGooglePlacesPilotAccess(institutionIdString, pilotGuard);
  if (!pilotAccess.allowed) {
    return Object.freeze({
      institution: loaded,
      skipped: true,
      reason: pilotAccess.reason,
    });
  }
  const dryRun = pilotAccess.dryRun;
  const expectedPlaceIds = deps.expectedPlaceIds ?? GOOGLE_PLACES_PILOT_EXPECTED_PLACE_IDS;

  const decision = decideGoogleBusinessSync(loaded, {
    now,
    force: input.force,
    rematch: input.rematch,
  });

  if (decision.action === "skip") {
    return Object.freeze({
      institution: loaded,
      skipped: true,
      reason: decision.reason,
    });
  }

  const rematch = decision.rematch || Boolean(input.rematch);
  const previous =
    !rematch && loaded.googleBusiness?.placeId ? loaded.googleBusiness : undefined;

  try {
    let placeId = previous?.placeId;
    let matchMethod = previous?.matchMethod ?? GoogleBusinessMatchMethod.Unmatched;
    let confidenceScore = previous?.confidenceScore;

    if (!placeId || rematch) {
      const textQuery = buildGooglePlaceSearchQuery(loaded, {
        cityName: input.cityName,
        districtName: input.districtName,
      });
      const candidates = await deps.placesProvider.searchText({
        textQuery,
        languageCode: "tr",
        regionCode: "TR",
        maxResultCount: 5,
      });

      const picked = pickBestGooglePlaceMatch(
        loaded.name,
        loaded.location.address,
        candidates,
        {
          cityName: input.cityName,
          districtName: input.districtName,
          contactPhone: loaded.contact.phone,
          whatsappNumber: loaded.contact.whatsappNumber,
          institutionPrimaryType: loaded.primaryType,
        },
      );

      if (!picked) {
        const retry = planGoogleBusinessRetry(loaded.googleBusiness, now);
        const notFound = createGoogleBusinessSnapshot({
          matchMethod: rematch
            ? GoogleBusinessMatchMethod.Rematch
            : GoogleBusinessMatchMethod.TextSearch,
          syncStatus:
            retry.syncStatus === GoogleBusinessSyncStatus.ManualRequired
              ? GoogleBusinessSyncStatus.ManualRequired
              : GoogleBusinessSyncStatus.NotFound,
          lastError: "No confident Google Place match.",
          retryCount: retry.retryCount,
          nextRetryAt: retry.nextRetryAt,
        });
        if (dryRun) {
          return Object.freeze({
            institution: loaded,
            skipped: true,
            reason: GOOGLE_PLACES_PILOT_SKIP_REASONS.DryRun,
          });
        }
        const saved = await persistSnapshot(deps, loaded, notFound, now);
        return Object.freeze({
          institution: saved,
          skipped: false,
          reason: "not_found",
        });
      }

      placeId = picked.candidate.placeId;
      confidenceScore = picked.confidenceScore;
      matchMethod = rematch
        ? GoogleBusinessMatchMethod.Rematch
        : GoogleBusinessMatchMethod.TextSearch;
    }

    const placeIdGate = decideGooglePlacesPilotPlaceIdGate({
      institutionId: institutionIdString,
      foundPlaceId: placeId,
      expectedPlaceIds,
    });
    if (!placeIdGate.allowed) {
      return Object.freeze({
        institution: loaded,
        skipped: true,
        reason: placeIdGate.reason,
      });
    }

    const details = await deps.placesProvider.getPlaceDetails(placeId);
    if (!details) {
      throw new Error("Place details unavailable.");
    }

    // Re-check Details payload placeId (still never trust client; fail-closed on drift).
    const detailsPlaceIdGate = decideGooglePlacesPilotPlaceIdGate({
      institutionId: institutionIdString,
      foundPlaceId: details.placeId,
      expectedPlaceIds,
    });
    if (!detailsPlaceIdGate.allowed) {
      return Object.freeze({
        institution: loaded,
        skipped: true,
        reason: detailsPlaceIdGate.reason,
      });
    }

    const synced = createGoogleBusinessSnapshot({
      placeId: details.placeId,
      placeName: details.placeName,
      formattedAddress: details.formattedAddress,
      rating: details.rating,
      reviewCount: details.reviewCount,
      mapsUrl: details.mapsUrl,
      businessUrl: details.businessUrl,
      photoReferences: details.photoReferences,
      confidenceScore,
      matchMethod,
      syncStatus: GoogleBusinessSyncStatus.Synced,
      lastSyncedAt: now.toISOString(),
      retryCount: 0,
    });

    if (dryRun) {
      return Object.freeze({
        institution: loaded,
        skipped: true,
        reason: GOOGLE_PLACES_PILOT_SKIP_REASONS.DryRun,
      });
    }

    const saved = await persistSnapshot(deps, loaded, synced, now);
    return Object.freeze({
      institution: saved,
      skipped: false,
      reason: rematch ? "rematched" : "synced",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google sync failed.";
    if (dryRun) {
      return Object.freeze({
        institution: loaded,
        skipped: true,
        reason: GOOGLE_PLACES_PILOT_SKIP_REASONS.DryRun,
      });
    }
    const retry = planGoogleBusinessRetry(loaded.googleBusiness, now);
    const failed = createGoogleBusinessSnapshot({
      ...(loaded.googleBusiness && !rematch
        ? {
            placeId: loaded.googleBusiness.placeId,
            placeName: loaded.googleBusiness.placeName,
            formattedAddress: loaded.googleBusiness.formattedAddress,
            rating: loaded.googleBusiness.rating,
            reviewCount: loaded.googleBusiness.reviewCount,
            mapsUrl: loaded.googleBusiness.mapsUrl,
            businessUrl: loaded.googleBusiness.businessUrl,
            photoReferences: loaded.googleBusiness.photoReferences,
            confidenceScore: loaded.googleBusiness.confidenceScore,
            matchMethod: loaded.googleBusiness.matchMethod,
          }
        : {
            matchMethod: rematch
              ? GoogleBusinessMatchMethod.Rematch
              : GoogleBusinessMatchMethod.TextSearch,
          }),
      syncStatus: retry.syncStatus,
      lastError: message.slice(0, 500),
      retryCount: retry.retryCount,
      nextRetryAt: retry.nextRetryAt,
      lastSyncedAt: loaded.googleBusiness?.lastSyncedAt,
    });
    const saved = await persistSnapshot(deps, loaded, failed, now);
    return Object.freeze({
      institution: saved,
      skipped: false,
      reason: "failed",
    });
  }
}

async function persistSnapshot(
  deps: SyncGoogleBusinessDependencies,
  institution: Institution,
  googleBusiness: ReturnType<typeof createGoogleBusinessSnapshot>,
  now: Date,
): Promise<Institution> {
  const updated = createInstitution({
    ...toCreateInstitutionInput(institution),
    googleBusiness,
    updatedAt: now.toISOString(),
  });
  return deps.institutionRepository.update(updated);
}

/**
 * Convenience: sync by institution entity already loaded.
 */
export async function syncGoogleBusinessForInstitution(
  institution: Institution,
  options: Omit<SyncGoogleBusinessInput, "institutionId">,
  deps: SyncGoogleBusinessDependencies,
): Promise<SyncGoogleBusinessResult> {
  return syncGoogleBusiness(
    {
      institutionId: institutionIdAsString(institution.id),
      ...options,
    },
    deps,
  );
}
