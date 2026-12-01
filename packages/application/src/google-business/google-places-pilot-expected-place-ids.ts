/**
 * Faz 8H — server-side expected Google Place IDs for the controlled pilot wave.
 *
 * Source: faz8f-place-id-discovery.json verified rows (never trust client-supplied IDs).
 * Comparison is exact string equality after normalizing a leading `places/` prefix.
 */

export const GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS = Object.freeze({
  ExpectedMissing: "pilot_expected_place_id_missing",
  Mismatch: "pilot_place_id_mismatch",
  FoundMissing: "pilot_found_place_id_missing",
} as const);

export type GooglePlacesPilotPlaceIdSkipReason =
  (typeof GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS)[keyof typeof GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS];

/**
 * Frozen Institution ID → Place ID map for the six Faz 8F-verified pilot institutions.
 */
export const GOOGLE_PLACES_PILOT_EXPECTED_PLACE_IDS: ReadonlyMap<string, string> = Object.freeze(
  new Map([
    ["inst_kalem_vakfi_ozel_camlica_anadolu_lisesi", "ChIJh4gW4E_IyhQRL9iqSM95kS0"],
    ["inst_elazig_ozel_doruk_anaokulu", "ChIJVdhYq4XqdkARfMlh5YNMTp8"],
    ["inst_ozel_3_mart_besevler_anaokulu", "ChIJ-TtWwZcWyhQRZJus7bMOnPQ"],
    ["inst_ozel_ada_deniz_anaokulu", "ChIJXWJKqmqXuRQRjJGXlGC-lys"],
    ["inst_ozel_aliaga_oyunhane_cocuk_etkinlik_ve_oyun_evi", "ChIJYS5VQ-4xuhQR7Ixuu0DjZus"],
    ["inst_agri_integral_ozel_ogretim_kursu", "ChIJ6zS9JtiDbEARp_XGaU_YPgo"],
  ]),
);

/** Normalize Places resource names (`places/ChIJ…` → `ChIJ…`) for exact comparison. */
export function normalizeGooglePlaceId(placeId: string | undefined | null): string {
  if (placeId == null) return "";
  const trimmed = placeId.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("places/") ? trimmed.slice("places/".length) : trimmed;
}

export function getExpectedPilotPlaceId(
  institutionId: string,
  expectedPlaceIds: ReadonlyMap<string, string> = GOOGLE_PLACES_PILOT_EXPECTED_PLACE_IDS,
): string | undefined {
  const id = institutionId.trim();
  if (!id) return undefined;
  const expected = expectedPlaceIds.get(id);
  if (expected == null) return undefined;
  const normalized = normalizeGooglePlaceId(expected);
  return normalized || undefined;
}

/**
 * Fail-closed Place ID gate for allowlisted pilot sync.
 *
 * - Missing expected mapping → block
 * - Missing/blank found placeId → block
 * - Found !== expected (exact, normalized) → block
 * - Match → allow
 *
 * Does not log Place IDs.
 */
export function decideGooglePlacesPilotPlaceIdGate(input: Readonly<{
  readonly institutionId: string;
  readonly foundPlaceId: string | undefined;
  readonly expectedPlaceIds?: ReadonlyMap<string, string>;
}>):
  | { readonly allowed: true; readonly expectedPlaceId: string }
  | { readonly allowed: false; readonly reason: GooglePlacesPilotPlaceIdSkipReason } {
  const expected = getExpectedPilotPlaceId(
    input.institutionId,
    input.expectedPlaceIds ?? GOOGLE_PLACES_PILOT_EXPECTED_PLACE_IDS,
  );
  if (!expected) {
    return Object.freeze({
      allowed: false,
      reason: GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.ExpectedMissing,
    });
  }

  const found = normalizeGooglePlaceId(input.foundPlaceId);
  if (!found) {
    return Object.freeze({
      allowed: false,
      reason: GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.FoundMissing,
    });
  }

  if (found !== expected) {
    return Object.freeze({
      allowed: false,
      reason: GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.Mismatch,
    });
  }

  return Object.freeze({ allowed: true, expectedPlaceId: expected });
}
