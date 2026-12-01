import { foldTurkishText } from "@eduatlas/domain";
import { phonesMatch } from "../lib/phones-match";
import type { GooglePlaceDetails } from "./google-places-provider";

/** Minimum confidence required for automatic Google Place matching. */
export const GOOGLE_PLACE_MATCH_MIN_CONFIDENCE = 0.55;

/** Minimum score gap between best and second-best candidates. */
export const GOOGLE_PLACE_MATCH_MIN_MARGIN = 0.12;

/** Primary phone match boost — supportive only; cannot alone clear the confidence floor. */
export const GOOGLE_PLACE_PHONE_MATCH_BOOST = 0.08;

/** WhatsApp-only match boost (no primary phone on institution). */
export const GOOGLE_PLACE_WHATSAPP_MATCH_BOOST = 0.04;

/** Primary phone mismatch penalty — controlled, never a hard reject by itself. */
export const GOOGLE_PLACE_PHONE_MISMATCH_PENALTY = -0.08;

/**
 * Generic name tokens that dilute brand matching. Grade/level tokens are intentionally
 * excluded so anaokulu vs lise distinctions stay in the score.
 */
const GENERIC_NAME_TOKENS: ReadonlySet<string> = new Set([
  "ozel",
  "kurumu",
  "kurum",
  "egitim",
  "egitimi",
  "ogretim",
  "okul",
  "okulu",
  "okullari",
  "kolej",
  "koleji",
  "merkez",
  "merkezi",
  "ve",
  "the",
]);

const GRADE_BUCKETS: ReadonlyArray<Readonly<{ bucket: string; tokens: ReadonlySet<string> }>> = [
  {
    bucket: "preschool",
    tokens: new Set(["anaokulu", "anaokul", "anasinifi", "anasinif", "kres"]),
  },
  {
    bucket: "primary",
    tokens: new Set(["ilkokul", "ilkokulu"]),
  },
  {
    bucket: "middle",
    tokens: new Set(["ortaokul", "ortaokulu"]),
  },
  {
    bucket: "high",
    tokens: new Set(["lise", "lisesi"]),
  },
];

/** Folded Türkiye il adları — başka ilin açıkça geçmesi şehir çelişkisi sayılır. */
const TURKISH_CITY_NAMES_FOLDED: ReadonlySet<string> = new Set([
  "adana",
  "adiyaman",
  "afyonkarahisar",
  "agri",
  "aksaray",
  "amasya",
  "ankara",
  "antalya",
  "ardahan",
  "artvin",
  "aydin",
  "balikesir",
  "bartin",
  "batman",
  "bayburt",
  "bilecik",
  "bingol",
  "bitlis",
  "bolu",
  "burdur",
  "bursa",
  "canakkale",
  "cankiri",
  "corum",
  "denizli",
  "diyarbakir",
  "duzce",
  "edirne",
  "elazig",
  "erzincan",
  "erzurum",
  "eskisehir",
  "gaziantep",
  "giresun",
  "gumushane",
  "hakkari",
  "hatay",
  "igdir",
  "isparta",
  "istanbul",
  "izmir",
  "kahramanmaras",
  "karabuk",
  "karaman",
  "kars",
  "kastamonu",
  "kayseri",
  "kilis",
  "kirikkale",
  "kirklareli",
  "kirsehir",
  "kocaeli",
  "konya",
  "kutahya",
  "malatya",
  "manisa",
  "mardin",
  "mersin",
  "mugla",
  "mus",
  "nevsehir",
  "nigde",
  "ordu",
  "osmaniye",
  "rize",
  "sakarya",
  "samsun",
  "sanliurfa",
  "siirt",
  "sinop",
  "sirnak",
  "sivas",
  "tekirdag",
  "tokat",
  "trabzon",
  "tunceli",
  "usak",
  "van",
  "yalova",
  "yozgat",
  "zonguldak",
]);

const ADDRESS_NOISE_TOKENS: ReadonlySet<string> = new Set([
  "mah",
  "mahallesi",
  "cad",
  "caddesi",
  "sk",
  "sok",
  "sokak",
  "no",
  "bulvar",
  "bulv",
  "apt",
  "apartmani",
  "sitesi",
  "blok",
  "kat",
  "ic",
  "kapi",
]);

/**
 * EduAtlas institution band used only for Places type safety (no new domain enum).
 * Derived from Institution.primaryType and/or name grade tokens.
 */
export type GooglePlaceInstitutionBand =
  | "kindergarten"
  | "preschool"
  | "private_school"
  | "dershane"
  | "etut_merkezi"
  | "language_school"
  | "unknown";

export type ScoreGooglePlaceMatchInput = Readonly<{
  readonly institutionName: string;
  readonly institutionAddress: string;
  readonly candidate: GooglePlaceDetails;
  readonly cityName?: string;
  readonly districtName?: string;
  /** Institution primary contact phone. */
  readonly contactPhone?: string;
  /** Institution WhatsApp — secondary signal only. */
  readonly whatsappNumber?: string;
  /** Institution.primaryType string (e.g. kindergarten, private_school). */
  readonly institutionPrimaryType?: string;
  /** Precomputed band; when omitted, derived from primaryType + name. */
  readonly institutionBand?: GooglePlaceInstitutionBand | string;
}>;

export type PickGooglePlaceMatchOptions = Readonly<{
  readonly cityName?: string;
  readonly districtName?: string;
  readonly contactPhone?: string;
  readonly whatsappNumber?: string;
  readonly minConfidence?: number;
  readonly minMargin?: number;
  readonly institutionPrimaryType?: string;
  readonly institutionBand?: GooglePlaceInstitutionBand | string;
}>;

/**
 * Scores how well a Place candidate matches an institution (0–1).
 * Uses folded Turkish name comparison + optional address token overlap.
 * Never uses review text.
 */
export function scoreGooglePlaceMatch(input: ScoreGooglePlaceMatchInput): number {
  const name = foldTurkishText(input.institutionName);
  const placeName = foldTurkishText(input.candidate.placeName);
  if (!name || !placeName) {
    return 0;
  }

  const institutionBand =
    input.institutionBand ??
    resolveGooglePlaceInstitutionBand({
      primaryType: input.institutionPrimaryType,
      institutionName: input.institutionName,
    });
  if (hasClearPlaceTypeConflict(institutionBand, input.candidate)) {
    return 0;
  }

  if (
    hasClearUniversityPlaceNameConflict({
      institutionBand,
      institutionName: input.institutionName,
      placeName: input.candidate.placeName,
    })
  ) {
    return 0;
  }

  const nameTokens = tokenize(name);
  const placeTokens = tokenize(placeName);
  if (hasConflictingGrade(nameTokens, placeTokens)) {
    return 0;
  }

  if (
    hasClearGeoConflict({
      cityName: input.cityName,
      districtName: input.districtName,
      candidateAddress: input.candidate.formattedAddress,
    })
  ) {
    return 0;
  }

  let score = 0;
  if (placeName === name) {
    score += 0.7;
  } else if (placeName.includes(name) || name.includes(placeName)) {
    score += 0.55;
  } else {
    const coreName = joinTokens(stripGenericTokens(nameTokens));
    const corePlace = joinTokens(stripGenericTokens(placeTokens));
    if (coreName && corePlace && (corePlace.includes(coreName) || coreName.includes(corePlace))) {
      score += 0.55;
    } else {
      const distinctiveName = distinctiveTokens(nameTokens);
      const placeSet = new Set(placeTokens);
      const overlap = distinctiveName.filter((t) => placeSet.has(t)).length;
      if (distinctiveName.length > 0) {
        score += Math.min(0.5, (overlap / distinctiveName.length) * 0.5);
      }
    }
  }

  // Controlled brand-acronym signal (e.g. ALKEV ↔ long foundation name).
  // Never grants exact-name +0.7; never bypasses later address/phone caps.
  if (placeNameMatchesBrandAcronym(placeTokens, buildBrandAcronym(nameTokens))) {
    score = Math.max(score, 0.55);
  }

  const address = foldTurkishText(input.institutionAddress);
  const placeAddress = foldTurkishText(input.candidate.formattedAddress ?? "");
  const institutionAddrTokens = address
    ? tokenize(address).filter((t) => t.length > 2)
    : [];
  const hasInstitutionAddress = institutionAddrTokens.length > 0;
  const hasCandidateAddress = Boolean(placeAddress);

  if (hasInstitutionAddress && hasCandidateAddress) {
    const placeAddrTokens = new Set(tokenize(placeAddress));
    const addrOverlap = institutionAddrTokens.filter((t) => placeAddrTokens.has(t)).length;
    if (institutionAddrTokens.length > 0) {
      score += Math.min(0.3, (addrOverlap / institutionAddrTokens.length) * 0.3);
    }
    // Name similarity alone must not auto-match when both sides have addresses.
    if (addrOverlap === 0) {
      score = Math.min(score, GOOGLE_PLACE_MATCH_MIN_CONFIDENCE - 0.01);
    }
  }

  const scoreBeforePhone = score;
  score += resolvePhoneScoreDelta({
    contactPhone: input.contactPhone,
    whatsappNumber: input.whatsappNumber,
    candidate: input.candidate,
  });

  // Phone must not be the sole reason a weak name/address score clears the auto-match floor.
  if (scoreBeforePhone < GOOGLE_PLACE_MATCH_MIN_CONFIDENCE && score > scoreBeforePhone) {
    score = Math.min(score, GOOGLE_PLACE_MATCH_MIN_CONFIDENCE - 0.01);
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(3))));
}

/**
 * Picks the best safe candidate: min confidence, clear geo/grade, and margin vs #2.
 */
export function pickBestGooglePlaceMatch(
  institutionName: string,
  institutionAddress: string,
  candidates: readonly GooglePlaceDetails[],
  options?: PickGooglePlaceMatchOptions | number,
): Readonly<{ candidate: GooglePlaceDetails; confidenceScore: number }> | null {
  const resolved = resolvePickOptions(options);
  const scored = candidates
    .map((candidate) =>
      Object.freeze({
        candidate,
        confidenceScore: scoreGooglePlaceMatch({
          institutionName,
          institutionAddress,
          candidate,
          cityName: resolved.cityName,
          districtName: resolved.districtName,
          contactPhone: resolved.contactPhone,
          whatsappNumber: resolved.whatsappNumber,
          institutionPrimaryType: resolved.institutionPrimaryType,
          institutionBand: resolved.institutionBand,
        }),
      }),
    )
    .sort((a, b) => b.confidenceScore - a.confidenceScore);

  const best = scored[0];
  if (!best || best.confidenceScore < resolved.minConfidence) {
    return null;
  }

  const second = scored[1];
  if (
    second &&
    second.confidenceScore >= resolved.minConfidence &&
    best.confidenceScore - second.confidenceScore < resolved.minMargin
  ) {
    return null;
  }

  return best;
}

function resolvePickOptions(
  options: PickGooglePlaceMatchOptions | number | undefined,
): Readonly<{
  cityName?: string;
  districtName?: string;
  contactPhone?: string;
  whatsappNumber?: string;
  institutionPrimaryType?: string;
  institutionBand?: GooglePlaceInstitutionBand | string;
  minConfidence: number;
  minMargin: number;
}> {
  if (typeof options === "number") {
    return {
      minConfidence: options,
      minMargin: GOOGLE_PLACE_MATCH_MIN_MARGIN,
    };
  }
  return {
    cityName: options?.cityName,
    districtName: options?.districtName,
    contactPhone: options?.contactPhone,
    whatsappNumber: options?.whatsappNumber,
    institutionPrimaryType: options?.institutionPrimaryType,
    institutionBand: options?.institutionBand,
    minConfidence: options?.minConfidence ?? GOOGLE_PLACE_MATCH_MIN_CONFIDENCE,
    minMargin: options?.minMargin ?? GOOGLE_PLACE_MATCH_MIN_MARGIN,
  };
}

const NON_UNIVERSITY_PLACE_BANDS: ReadonlySet<string> = new Set([
  "kindergarten",
  "preschool",
  "private_school",
  "dershane",
  "etut_merkezi",
  "language_school",
]);

/**
 * Maps Institution.primaryType + name grade tokens to a Places safety band.
 * Does not introduce a new domain enum.
 */
export function resolveGooglePlaceInstitutionBand(input: Readonly<{
  readonly primaryType?: string;
  readonly institutionName?: string;
}>): GooglePlaceInstitutionBand {
  const primary = input.primaryType?.trim();
  if (primary && NON_UNIVERSITY_PLACE_BANDS.has(primary)) {
    return primary as GooglePlaceInstitutionBand;
  }

  const nameTokens = tokenize(foldTurkishText(input.institutionName ?? ""));
  const grade = gradeBucket(nameTokens);
  if (grade === "preschool") {
    return "kindergarten";
  }
  if (grade === "primary" || grade === "middle" || grade === "high") {
    return "private_school";
  }
  return "unknown";
}

/**
 * Hard conflict only when Places primaryType is explicitly "university"
 * and the EduAtlas institution is a non-university education band.
 *
 * Does NOT reject on: school, educational_institution, missing primaryType,
 * types[] containing university while primaryType is something else, or campus address.
 */
export function hasClearPlaceTypeConflict(
  institutionBand: GooglePlaceInstitutionBand | string | undefined,
  candidate: Readonly<{ readonly primaryType?: string; readonly types?: readonly string[] }>,
): boolean {
  const primaryType = candidate.primaryType?.trim().toLowerCase();
  if (primaryType !== "university") {
    return false;
  }
  const band = institutionBand?.trim();
  if (!band || band === "unknown") {
    return false;
  }
  return NON_UNIVERSITY_PLACE_BANDS.has(band);
}

/** Place-name tokens that show the POI is a school unit, not the university itself. */
const UNIVERSITY_POI_SCHOOL_MARKERS: ReadonlySet<string> = new Set([
  "anaokulu",
  "anaokul",
  "anasinifi",
  "anasinif",
  "kres",
  "ilkokul",
  "ilkokulu",
  "ortaokul",
  "ortaokulu",
  "lise",
  "lisesi",
  "okul",
  "okulu",
  "okullari",
  "kolej",
  "koleji",
]);

function institutionRequiresUniversityPoiGuard(
  institutionBand: GooglePlaceInstitutionBand | string | undefined,
  institutionName: string | undefined,
): boolean {
  const band = institutionBand?.trim();
  if (band === "kindergarten" || band === "preschool") {
    return true;
  }
  const tokens = tokenize(foldTurkishText(institutionName ?? ""));
  return gradeBucket(tokens) !== null;
}

/**
 * True when the Place display name is the university itself (e.g. "Atatürk Üniversitesi")
 * without school/grade unit markers (lise, anaokulu, okulları, …).
 */
export function isStandaloneUniversityPlaceName(placeName: string | undefined): boolean {
  const folded = foldTurkishText(placeName ?? "");
  if (!folded) {
    return false;
  }
  const tokens = tokenize(folded);
  const hasUniversityToken = tokens.some(
    (token) => token === "universite" || token === "universitesi",
  );
  if (!hasUniversityToken) {
    return false;
  }
  return !tokens.some((token) => UNIVERSITY_POI_SCHOOL_MARKERS.has(token));
}

/**
 * Narrow name-based guard: K12 / preschool institution must not auto-match a
 * standalone university POI when primaryType is missing or generic (school, etc.).
 *
 * Does NOT fire for university-branded school listings that include lise/okulları/….
 */
export function hasClearUniversityPlaceNameConflict(input: Readonly<{
  readonly institutionBand?: GooglePlaceInstitutionBand | string;
  readonly institutionName?: string;
  readonly placeName?: string;
}>): boolean {
  if (!institutionRequiresUniversityPoiGuard(input.institutionBand, input.institutionName)) {
    return false;
  }
  return isStandaloneUniversityPlaceName(input.placeName);
}

function hasComparablePhone(value: string | undefined): boolean {
  return Boolean(value && /\d/.test(value));
}

function candidatePhone(candidate: GooglePlaceDetails): string | undefined {
  const national = candidate.nationalPhoneNumber?.trim();
  if (hasComparablePhone(national)) {
    return national;
  }
  const international = candidate.internationalPhoneNumber?.trim();
  return hasComparablePhone(international) ? international : undefined;
}

/**
 * Soft phone signal. Missing either side → 0 (neutral). Never hard-rejects.
 */
export function resolvePhoneScoreDelta(input: Readonly<{
  readonly contactPhone?: string;
  readonly whatsappNumber?: string;
  readonly candidate: GooglePlaceDetails;
}>): number {
  const googlePhone = candidatePhone(input.candidate);
  if (!googlePhone) {
    return 0;
  }

  const primary = input.contactPhone?.trim();
  if (hasComparablePhone(primary)) {
    return phonesMatch(primary, googlePhone)
      ? GOOGLE_PLACE_PHONE_MATCH_BOOST
      : GOOGLE_PLACE_PHONE_MISMATCH_PENALTY;
  }

  const whatsapp = input.whatsappNumber?.trim();
  if (hasComparablePhone(whatsapp) && phonesMatch(whatsapp, googlePhone)) {
    return GOOGLE_PLACE_WHATSAPP_MATCH_BOOST;
  }

  // WhatsApp-only mismatch or no institution phone → neutral (no hard penalty).
  return 0;
}

/**
 * Geo-local fold: strip Unicode combining marks (e.g. Google "Ni̇lüfer" = i + U+0307)
 * then apply the shared Turkish fold. Does not change domain `foldTurkishText`.
 */
function foldGeoText(value: string): string {
  const stripped = value.normalize("NFKD").replaceAll(/\p{M}+/gu, "");
  return foldTurkishText(stripped);
}

/**
 * True when a district hint is only a broken/partial form of the expected district
 * (e.g. "lufer" from mangled "nilufer") — not a clear alternate district.
 */
function isBrokenExpectedDistrictHint(
  hintedDistrict: string,
  expectedDistrict: string,
): boolean {
  if (!hintedDistrict || !expectedDistrict) {
    return false;
  }
  if (hintedDistrict === expectedDistrict) {
    return true;
  }
  // Partial fragment of the expected label (Unicode-split tails, truncations).
  if (
    expectedDistrict.includes(hintedDistrict) ||
    hintedDistrict.includes(expectedDistrict)
  ) {
    return true;
  }
  // Very short leftovers are not reliable alternate-district evidence.
  if (hintedDistrict.length < 4) {
    return true;
  }
  return false;
}

/**
 * Clear city/district mismatch only.
 * Missing labels are never treated as conflict — only positively detected alternatives are.
 */
export function hasClearGeoConflict(input: Readonly<{
  readonly cityName?: string;
  readonly districtName?: string;
  readonly candidateAddress?: string;
}>): boolean {
  const address = input.candidateAddress?.trim();
  if (!address) {
    return false;
  }

  const foldedAddress = foldGeoText(address);
  if (!foldedAddress) {
    return false;
  }

  const city = input.cityName?.trim();
  const district = input.districtName?.trim();
  if (!city && !district) {
    return false;
  }

  const foldedCity = city ? foldGeoText(city) : "";
  const foldedDistrict = district ? foldGeoText(district) : "";
  const addressTokens = new Set(tokenize(foldedAddress));

  const cityHit = Boolean(foldedCity && foldedAddress.includes(foldedCity));
  const districtHit = Boolean(foldedDistrict && foldedAddress.includes(foldedDistrict));

  // Expected district present → no geo conflict from district side.
  if (districtHit) {
    // Still block if a different known city is also clearly present without expected city.
    if (foldedCity && !cityHit && findOtherKnownCityToken(addressTokens, foldedCity)) {
      return true;
    }
    return false;
  }

  // Clear city conflict: expected city absent, another known city present.
  if (foldedCity && !cityHit && findOtherKnownCityToken(addressTokens, foldedCity)) {
    return true;
  }

  // Clear district conflict: expected city present, a different district label sits
  // immediately before that city (e.g. "Beşiktaş/İstanbul") and is not the expected district.
  if (foldedCity && cityHit && foldedDistrict) {
    const hintedDistrict = districtHintBeforeCity(foldedAddress, foldedCity);
    if (
      hintedDistrict &&
      hintedDistrict !== foldedDistrict &&
      !isBrokenExpectedDistrictHint(hintedDistrict, foldedDistrict)
    ) {
      return true;
    }
  }

  // Missing city and/or district labels → not a conflict.
  return false;
}

function findOtherKnownCityToken(
  addressTokens: ReadonlySet<string>,
  expectedCityFolded: string,
): string | null {
  for (const token of addressTokens) {
    if (token === expectedCityFolded) {
      continue;
    }
    if (TURKISH_CITY_NAMES_FOLDED.has(token)) {
      return token;
    }
  }
  return null;
}

/**
 * Extracts the location token immediately before the city in folded addresses
 * such as "levent mah besiktas/istanbul".
 */
function districtHintBeforeCity(foldedAddress: string, foldedCity: string): string | null {
  const cityIndex = foldedAddress.lastIndexOf(foldedCity);
  if (cityIndex <= 0) {
    return null;
  }
  const before = foldedAddress.slice(0, cityIndex);
  const tokens = tokenize(before).filter(
    (token) =>
      token.length > 2 &&
      !ADDRESS_NOISE_TOKENS.has(token) &&
      !/^\d+$/.test(token) &&
      !TURKISH_CITY_NAMES_FOLDED.has(token),
  );
  if (tokens.length === 0) {
    return null;
  }
  return tokens[tokens.length - 1] ?? null;
}

function tokenize(folded: string): string[] {
  return folded
    .split(/[^a-z0-9]+/g)
    .map((t) => t.trim())
    .filter(Boolean);
}

function stripGenericTokens(tokens: readonly string[]): string[] {
  return tokens.filter((t) => !GENERIC_NAME_TOKENS.has(t));
}

/** Tokens never used as acronym letter sources. */
const ACRONYM_SKIP_TOKENS: ReadonlySet<string> = new Set([
  "ozel",
  "okul",
  "okulu",
  "okullari",
  "kolej",
  "koleji",
  "merkez",
  "merkezi",
  "kurum",
  "kurumu",
  "ogretim",
  "ve",
  "the",
]);

/**
 * Foundation words may contribute initials only after enough brand tokens exist
 * (so "egitim" / "vakfi" alone never become an alias).
 */
const ACRONYM_FOUNDATION_LETTER_TOKENS: ReadonlySet<string> = new Set([
  "egitim",
  "egitimi",
  "vakfi",
]);

/** Qualifiers that sit before grade labels (e.g. "Anadolu Lisesi") — not brand letters. */
const ACRONYM_SCHOOL_QUALIFIERS: ReadonlySet<string> = new Set([
  "anadolu",
  "fen",
  "sosyal",
  "mesleki",
  "imam",
  "hatip",
  "bilim",
  "bilimleri",
]);

const BRAND_ACRONYM_MIN_LENGTH = 4;

/**
 * Builds a conservative brand acronym from folded institution name tokens.
 * Returns undefined when tokens are insufficient or would be too short/generic.
 */
export function buildBrandAcronym(nameTokens: readonly string[]): string | undefined {
  const nameHasGrade = nameTokens.some((token) => gradeBucket([token]) !== null);
  const letterSources: string[] = [];
  let brandTokenCount = 0;

  for (const token of nameTokens) {
    if (gradeBucket([token])) {
      break;
    }
    if (ACRONYM_SKIP_TOKENS.has(token) || GENERIC_NAME_TOKENS.has(token)) {
      // Foundation tokens are also in GENERIC (egitim) — handle below.
      if (!ACRONYM_FOUNDATION_LETTER_TOKENS.has(token)) {
        continue;
      }
    }
    if (nameHasGrade && ACRONYM_SCHOOL_QUALIFIERS.has(token)) {
      continue;
    }
    if (token.length < 2 || /^\d+$/.test(token)) {
      continue;
    }
    if (TURKISH_CITY_NAMES_FOLDED.has(token)) {
      continue;
    }

    if (ACRONYM_FOUNDATION_LETTER_TOKENS.has(token)) {
      if (brandTokenCount < 2) {
        continue;
      }
      letterSources.push(token);
      continue;
    }

    // Skip generic-ish short stems that must not invent aliases (okul/kolej already skipped).
    if (token === "fen" || token === "bilim" || token === "bilimleri") {
      continue;
    }

    letterSources.push(token);
    brandTokenCount += 1;
    if (letterSources.length >= 6) {
      break;
    }
  }

  if (letterSources.length < 2) {
    return undefined;
  }

  const acronym = letterSources
    .map((token) => token[0] ?? "")
    .join("")
    .replaceAll(/[^a-z0-9]/g, "");

  if (acronym.length < BRAND_ACRONYM_MIN_LENGTH) {
    return undefined;
  }
  if (ACRONYM_SKIP_TOKENS.has(acronym) || GENERIC_NAME_TOKENS.has(acronym)) {
    return undefined;
  }
  if (acronym === "fen" || acronym === "bilim" || acronym === "okul" || acronym === "kolej") {
    return undefined;
  }
  return acronym;
}

/**
 * True when the place name contains the acronym as a full token (preferred)
 * or as a token-bounded whole-word match.
 */
export function placeNameMatchesBrandAcronym(
  placeTokens: readonly string[],
  acronym: string | undefined,
): boolean {
  if (!acronym || acronym.length < BRAND_ACRONYM_MIN_LENGTH) {
    return false;
  }
  if (
    ACRONYM_SKIP_TOKENS.has(acronym) ||
    GENERIC_NAME_TOKENS.has(acronym) ||
    acronym === "fen" ||
    acronym === "bilim" ||
    acronym === "okul" ||
    acronym === "kolej"
  ) {
    return false;
  }
  if (placeTokens.some((token) => token === acronym)) {
    return true;
  }
  // Token-bounded fallback: avoid matching inside unrelated longer tokens.
  const bounded = new RegExp(`(^|[^a-z0-9])${escapeRegExp(acronym)}([^a-z0-9]|$)`);
  return bounded.test(placeTokens.join(" "));
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function distinctiveTokens(tokens: readonly string[]): string[] {
  return stripGenericTokens(tokens);
}

function joinTokens(tokens: readonly string[]): string {
  return tokens.join(" ").trim();
}

function gradeBucket(tokens: readonly string[]): string | null {
  for (const { bucket, tokens: gradeTokens } of GRADE_BUCKETS) {
    if (tokens.some((t) => gradeTokens.has(t))) {
      return bucket;
    }
  }
  return null;
}

function hasConflictingGrade(
  institutionTokens: readonly string[],
  placeTokens: readonly string[],
): boolean {
  const left = gradeBucket(institutionTokens);
  const right = gradeBucket(placeTokens);
  return Boolean(left && right && left !== right);
}
