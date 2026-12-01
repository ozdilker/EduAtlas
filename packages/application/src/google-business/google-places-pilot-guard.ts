/**
 * Faz 8B — Google Places pilot write-guard.
 *
 * Empty allowlist ⇒ no Places search, no match, no Firestore googleBusiness writes
 * for any institution (including admin rematch / lazy sync).
 */

export const GOOGLE_PLACES_PILOT_ALLOWLIST_ENV = "GOOGLE_PLACES_PILOT_ALLOWLIST";
export const GOOGLE_PLACES_PILOT_DRY_RUN_ENV = "GOOGLE_PLACES_PILOT_DRY_RUN";

export const GOOGLE_PLACES_PILOT_SKIP_REASONS = Object.freeze({
  NotAllowlisted: "pilot_not_allowlisted",
  DryRun: "pilot_dry_run",
} as const);

export type GooglePlacesPilotSkipReason =
  (typeof GOOGLE_PLACES_PILOT_SKIP_REASONS)[keyof typeof GOOGLE_PLACES_PILOT_SKIP_REASONS];

export type GooglePlacesPilotGuardConfig = Readonly<{
  readonly allowlist: ReadonlySet<string>;
  readonly dryRun: boolean;
}>;

/**
 * Parses a comma / whitespace / newline separated Institution ID list.
 * Empty / missing input ⇒ empty set (deny-all).
 */
export function parseGooglePlacesPilotAllowlist(
  raw: string | undefined | null,
): ReadonlySet<string> {
  if (raw == null) {
    return new Set();
  }
  const ids = raw
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return new Set(ids);
}

export function parseGooglePlacesPilotDryRun(
  raw: string | undefined | null,
): boolean {
  if (raw == null) return false;
  const value = raw.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

export function resolveGooglePlacesPilotGuardConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): GooglePlacesPilotGuardConfig {
  return Object.freeze({
    allowlist: parseGooglePlacesPilotAllowlist(env[GOOGLE_PLACES_PILOT_ALLOWLIST_ENV]),
    dryRun: parseGooglePlacesPilotDryRun(env[GOOGLE_PLACES_PILOT_DRY_RUN_ENV]),
  });
}

/** True only when the institution id is explicitly listed. Empty allowlist ⇒ false. */
export function isGooglePlacesPilotInstitutionAllowed(
  institutionId: string,
  allowlist: ReadonlySet<string>,
): boolean {
  const id = institutionId.trim();
  if (!id || allowlist.size === 0) {
    return false;
  }
  return allowlist.has(id);
}

/**
 * Pre-flight decision before Places API or Firestore googleBusiness writes.
 * Dry-run still requires allowlist membership (so non-listed ids never hit the API).
 */
export function decideGooglePlacesPilotAccess(
  institutionId: string,
  config: GooglePlacesPilotGuardConfig,
):
  | { readonly allowed: true; readonly dryRun: boolean }
  | { readonly allowed: false; readonly reason: GooglePlacesPilotSkipReason } {
  if (!isGooglePlacesPilotInstitutionAllowed(institutionId, config.allowlist)) {
    return Object.freeze({
      allowed: false,
      reason: GOOGLE_PLACES_PILOT_SKIP_REASONS.NotAllowlisted,
    });
  }
  return Object.freeze({ allowed: true, dryRun: config.dryRun });
}
