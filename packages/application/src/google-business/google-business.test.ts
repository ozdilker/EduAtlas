import { describe, expect, it } from "vitest";
import {
  createGoogleBusinessSnapshot,
  createInstitution,
  decideGoogleBusinessSync,
  foldTurkishText,
  GOOGLE_BUSINESS_CACHE_DAYS,
  GoogleBusinessMatchMethod,
  GoogleBusinessSyncStatus,
  InstitutionStatus,
  InstitutionType,
  InstitutionVerification,
  planGoogleBusinessRetry,
} from "@eduatlas/domain";
import {
  buildGooglePlaceSearchQuery,
  decideGooglePlacesPilotAccess,
  decideGooglePlacesPilotPlaceIdGate,
  GOOGLE_PLACE_MATCH_MIN_CONFIDENCE,
  GOOGLE_PLACE_MATCH_MIN_MARGIN,
  GOOGLE_PLACE_PHONE_MATCH_BOOST,
  GOOGLE_PLACE_PHONE_MISMATCH_PENALTY,
  GOOGLE_PLACES_PILOT_EXPECTED_PLACE_IDS,
  GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS,
  GOOGLE_PLACES_PILOT_SKIP_REASONS,
  buildBrandAcronym,
  getExpectedPilotPlaceId,
  hasClearGeoConflict,
  hasClearPlaceTypeConflict,
  hasClearUniversityPlaceNameConflict,
  isGooglePlacesPilotInstitutionAllowed,
  isGoogleSyncEligibleRequest,
  isStandaloneUniversityPlaceName,
  normalizeGooglePlaceId,
  parseGooglePlacesPilotAllowlist,
  parseGooglePlacesPilotDryRun,
  pickBestGooglePlaceMatch,
  placeNameMatchesBrandAcronym,
  resolveGooglePlaceInstitutionBand,
  resolveGooglePlacesPilotGuardConfig,
  resolvePhoneScoreDelta,
  scoreGooglePlaceMatch,
  syncGoogleBusiness,
} from "./index";
import type { InstitutionRepository } from "../institutions/institution-repository";
import type { GooglePlacesProvider } from "./google-places-provider";

function baseInstitution(
  googleBusiness?: ReturnType<typeof createGoogleBusinessSnapshot>,
) {
  return createInstitution({
    id: "inst-1",
    name: "Örnek Anaokulu",
    slug: "ornek-anaokulu",
    primaryType: InstitutionType.Kindergarten,
    status: InstitutionStatus.Published,
    verification: InstitutionVerification.Unclaimed,
    location: {
      cityId: "tr-34",
      districtId: "tr-34-kadikoy",
      address: "Caferağa Mah. Örnek Sok. No:1",
    },
    shortDescription: "Test kurum",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    publishedAt: "2026-01-01T00:00:00.000Z",
    ...(googleBusiness ? { googleBusiness } : {}),
  });
}

describe("decideGoogleBusinessSync", () => {
  it("syncs when never synced", () => {
    const decision = decideGoogleBusinessSync(baseInstitution());
    expect(decision).toEqual({
      action: "sync",
      reason: "never_synced",
      rematch: false,
    });
  });

  it("skips when cache is fresh", () => {
    const now = new Date("2026-08-01T00:00:00.000Z");
    const lastSyncedAt = new Date(
      now.getTime() - (GOOGLE_BUSINESS_CACHE_DAYS - 1) * 24 * 60 * 60 * 1000,
    ).toISOString();
    const decision = decideGoogleBusinessSync(
      baseInstitution(
        createGoogleBusinessSnapshot({
          placeId: "ChIJabc",
          placeName: "Örnek Anaokulu",
          matchMethod: GoogleBusinessMatchMethod.TextSearch,
          syncStatus: GoogleBusinessSyncStatus.Synced,
          lastSyncedAt,
          retryCount: 0,
          confidenceScore: 0.8,
        }),
      ),
      { now },
    );
    expect(decision.action).toBe("skip");
    if (decision.action === "skip") {
      expect(decision.reason).toBe("cache_fresh");
    }
  });

  it("forces rematch for admin", () => {
    const decision = decideGoogleBusinessSync(
      baseInstitution(
        createGoogleBusinessSnapshot({
          placeId: "ChIJabc",
          matchMethod: GoogleBusinessMatchMethod.TextSearch,
          syncStatus: GoogleBusinessSyncStatus.Synced,
          lastSyncedAt: new Date().toISOString(),
          retryCount: 0,
        }),
      ),
      { rematch: true },
    );
    expect(decision).toEqual({
      action: "sync",
      reason: "admin_rematch",
      rematch: true,
    });
  });
});

describe("planGoogleBusinessRetry", () => {
  it("schedules +7d then +30d then manual", () => {
    const now = new Date("2026-08-01T00:00:00.000Z");
    const first = planGoogleBusinessRetry(undefined, now);
    expect(first.retryCount).toBe(1);
    expect(first.syncStatus).toBe(GoogleBusinessSyncStatus.Failed);
    expect(first.nextRetryAt).toBe("2026-08-08T00:00:00.000Z");

    const second = planGoogleBusinessRetry(
      createGoogleBusinessSnapshot({ retryCount: 1, syncStatus: GoogleBusinessSyncStatus.Failed }),
      now,
    );
    expect(second.retryCount).toBe(2);
    expect(second.nextRetryAt).toBe("2026-08-31T00:00:00.000Z");

    const third = planGoogleBusinessRetry(
      createGoogleBusinessSnapshot({ retryCount: 2, syncStatus: GoogleBusinessSyncStatus.Failed }),
      now,
    );
    expect(third.retryCount).toBe(3);
    expect(third.syncStatus).toBe(GoogleBusinessSyncStatus.ManualRequired);
    expect(third.nextRetryAt).toBeUndefined();
  });
});

describe("buildGooglePlaceSearchQuery", () => {
  it("builds ENKA query from name + district + city without full street address", () => {
    const institution = createInstitution({
      id: "inst_ozel_enka_anadolu_lisesi",
      name: "ÖZEL ENKA ANADOLU LİSESİ",
      slug: "ozel-enka-anadolu-lisesi",
      primaryType: InstitutionType.PrivateSchool,
      status: InstitutionStatus.Published,
      verification: InstitutionVerification.Unclaimed,
      location: {
        cityId: "istanbul",
        districtId: "istanbul-sariyer",
        address: "POLİGON MAH. SARIYER CAD. NO: 121 İÇ KAPI NO: 3 SARIYER / İSTANBUL",
      },
      shortDescription: "Test",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      publishedAt: "2026-01-01T00:00:00.000Z",
    });

    const query = buildGooglePlaceSearchQuery(institution, {
      cityName: "İstanbul",
      districtName: "Sarıyer",
    });

    expect(query).toBe("ÖZEL ENKA ANADOLU LİSESİ Sarıyer İstanbul");
    expect(query).not.toContain("POLİGON");
    expect(query).not.toContain("İÇ KAPI");
    expect(query).not.toContain("NO:");
  });
});

describe("scoreGooglePlaceMatch", () => {
  it("scores exact name highly with Turkish folding", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Örnek Sok. No:1",
      candidate: {
        placeId: "1",
        placeName: "Ornek Anaokulu",
        formattedAddress: "Caferaga Mah. Ornek Sok. No:1, Kadikoy",
      },
    });
    expect(score).toBeGreaterThanOrEqual(0.7);
  });

  it("matches ENKA brand name variants when district address agrees", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "ÖZEL ENKA ANADOLU LİSESİ",
      institutionAddress: "POLİGON MAH. SARIYER CAD. NO: 121 SARIYER / İSTANBUL",
      cityName: "İstanbul",
      districtName: "Sarıyer",
      candidate: {
        placeId: "enka-sariyer",
        placeName: "ENKA Okulları",
        formattedAddress: "Poligon Mah. Sarıyer Cad. No:121, Sarıyer/İstanbul",
      },
    });
    expect(score).toBeGreaterThanOrEqual(GOOGLE_PLACE_MATCH_MIN_CONFIDENCE);
  });

  it("does not confuse preschool and high-school grades for the same brand", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "ÖZEL ENKA ANADOLU LİSESİ",
      institutionAddress: "POLİGON MAH. SARIYER CAD. NO: 121 SARIYER / İSTANBUL",
      cityName: "İstanbul",
      districtName: "Sarıyer",
      candidate: {
        placeId: "enka-anaokulu",
        placeName: "Özel ENKA Anaokulu",
        formattedAddress: "Poligon Mah. Sarıyer Cad. No:121, Sarıyer/İstanbul",
      },
    });
    expect(score).toBe(0);
  });

  it("does not confuse primary and middle school grades", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "Örnek İlkokulu",
      institutionAddress: "Caferağa Mah. Kadıköy / İstanbul",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      candidate: {
        placeId: "ortaokul",
        placeName: "Örnek Ortaokulu",
        formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
      },
    });
    expect(score).toBe(0);
  });
});

describe("hasClearGeoConflict", () => {
  const istanbulSariyer = {
    cityName: "İstanbul",
    districtName: "Sarıyer",
  } as const;

  it("rejects same city with a clearly different district", () => {
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: "Levent Mah. Beşiktaş/İstanbul",
      }),
    ).toBe(true);
  });

  it("does not reject when only the city is present", () => {
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: "İstanbul",
      }),
    ).toBe(false);
  });

  it("does not reject when only the district is present", () => {
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: "Sarıyer",
      }),
    ).toBe(false);
  });

  it("does not reject a street-only address that lacks city and district", () => {
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: "Poligon Mah. No: 121",
      }),
    ).toBe(false);
  });

  it("rejects a clearly different city", () => {
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: "Çankaya/Ankara",
      }),
    ).toBe(true);
  });

  it("accepts matching city and district including ASCII folding variants", () => {
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: "Poligon Mah. Sariyer/Istanbul",
      }),
    ).toBe(false);
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: "Sarıyer / İstanbul",
      }),
    ).toBe(false);
  });

  it("does not reject a completely empty candidate address", () => {
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: "",
      }),
    ).toBe(false);
    expect(
      hasClearGeoConflict({
        ...istanbulSariyer,
        candidateAddress: undefined,
      }),
    ).toBe(false);
  });

  const bursaNilufer = {
    cityName: "Bursa",
    districtName: "Nilüfer",
  } as const;

  it("accepts Nilüfer/Bursa with Google combining-dot spelling (Ni̇lüfer)", () => {
    // U+0307 after i — common Places mangling of Turkish İ.
    const combiningDotNilufer = `Anaduyu, Beşevler, Büyük Sk. No:14, 16110 Ni\u0307lüfer/Bursa`;
    expect(
      hasClearGeoConflict({
        ...bursaNilufer,
        candidateAddress: combiningDotNilufer,
      }),
    ).toBe(false);
  });

  it("accepts normal Nilüfer/Bursa spelling", () => {
    expect(
      hasClearGeoConflict({
        ...bursaNilufer,
        candidateAddress: "Beşevler, Büyük Sk. No:14, Nilüfer/Bursa",
      }),
    ).toBe(false);
  });

  it("accepts ASCII Nilufer/Bursa spelling", () => {
    expect(
      hasClearGeoConflict({
        ...bursaNilufer,
        candidateAddress: "Besevler, Buyuk Sk. No:14, Nilufer/Bursa",
      }),
    ).toBe(false);
  });

  it("does not zero Anaduyu-like name match on combining-dot Nilüfer address", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "ÖZEL ANADUYU DİL KONUŞMA VE ERGOTERAPİ MERKEZİ",
      institutionAddress: "BEŞEVLER MAH. BÜYÜK SK. A BLOK NO: 14AC NİLÜFER / BURSA",
      cityName: "Bursa",
      districtName: "Nilüfer",
      institutionPrimaryType: InstitutionType.LanguageSchool,
      candidate: {
        placeId: "anaduyu",
        placeName: "Bursa Nilüfer Anaduyu Ergoterapi ve Dil Konuşma Merkezi",
        formattedAddress: `Anaduyu, Beşevler, Büyük Sk. No:14, 16110 Ni\u0307lüfer/Bursa`,
      },
    });
    expect(score).toBeGreaterThan(0);
  });

  it("still rejects Bergama/İzmir for a Manisa/Soma institution (ALFA case)", () => {
    expect(
      hasClearGeoConflict({
        cityName: "Manisa",
        districtName: "Soma",
        candidateAddress: "Fatih, 342 sokak a blok no:7/2b, 35700 Bergama/İzmir",
      }),
    ).toBe(true);
  });
});

describe("pickBestGooglePlaceMatch", () => {
  it("accepts a single strong candidate", () => {
    const picked = pickBestGooglePlaceMatch(
      "Örnek Anaokulu",
      "Caferağa Mah. Kadıköy",
      [
        {
          placeId: "good",
          placeName: "Örnek Anaokulu",
          formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
        },
      ],
      { cityName: "İstanbul", districtName: "Kadıköy" },
    );
    expect(picked?.candidate.placeId).toBe("good");
    expect(picked?.confidenceScore).toBeGreaterThanOrEqual(GOOGLE_PLACE_MATCH_MIN_CONFIDENCE);
  });

  it("rejects when two strong candidates are within the margin", () => {
    const picked = pickBestGooglePlaceMatch(
      "Örnek Anaokulu",
      "Caferağa Mah. Kadıköy",
      [
        {
          placeId: "a",
          placeName: "Örnek Anaokulu",
          formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
        },
        {
          placeId: "b",
          placeName: "Ornek Anaokulu",
          formattedAddress: "Caferaga Mah. Kadikoy/Istanbul",
        },
      ],
      { cityName: "İstanbul", districtName: "Kadıköy" },
    );
    expect(picked).toBeNull();
    expect(GOOGLE_PLACE_MATCH_MIN_MARGIN).toBe(0.12);
  });

  it("accepts when best candidate beats the second by enough margin", () => {
    const picked = pickBestGooglePlaceMatch(
      "Örnek Anaokulu",
      "Caferağa Mah. Kadıköy",
      [
        {
          placeId: "good",
          placeName: "Örnek Anaokulu",
          formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
        },
        {
          placeId: "weak",
          placeName: "Başka Kurs",
          formattedAddress: "Moda Cad. Kadıköy/İstanbul",
        },
      ],
      { cityName: "İstanbul", districtName: "Kadıköy" },
    );
    expect(picked?.candidate.placeId).toBe("good");
  });

  it("rejects the same-named institution in a different district", () => {
    const picked = pickBestGooglePlaceMatch(
      "Örnek Anaokulu",
      "Caferağa Mah. Kadıköy / İstanbul",
      [
        {
          placeId: "besiktas",
          placeName: "Örnek Anaokulu",
          formattedAddress: "Levent Mah. Beşiktaş/İstanbul",
        },
      ],
      { cityName: "İstanbul", districtName: "Kadıköy" },
    );
    expect(picked).toBeNull();
  });

  it("rejects the same brand in a different city", () => {
    const picked = pickBestGooglePlaceMatch(
      "ÖZEL ENKA ANADOLU LİSESİ",
      "POLİGON MAH. SARIYER CAD. NO: 121 SARIYER / İSTANBUL",
      [
        {
          placeId: "enka-adapazari",
          placeName: "ENKA Okulları Adapazarı",
          formattedAddress: "Dağdibi Mah. Enka Yolu Cad. No:66, Adapazarı/Sakarya",
        },
      ],
      { cityName: "İstanbul", districtName: "Sarıyer" },
    );
    expect(picked).toBeNull();
  });

  it("does not reject solely because candidate address is missing", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      candidate: {
        placeId: "no-address",
        placeName: "Örnek Anaokulu",
      },
    });
    expect(score).toBeGreaterThanOrEqual(GOOGLE_PLACE_MATCH_MIN_CONFIDENCE);

    const picked = pickBestGooglePlaceMatch(
      "Örnek Anaokulu",
      "Caferağa Mah. Kadıköy",
      [{ placeId: "no-address", placeName: "Örnek Anaokulu" }],
      { cityName: "İstanbul", districtName: "Kadıköy" },
    );
    expect(picked?.candidate.placeId).toBe("no-address");
  });
});

describe("phone match signal", () => {
  const baseCandidate = {
    placeId: "phone-1",
    placeName: "Örnek Anaokulu",
    formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
    nationalPhoneNumber: "0212 705 65 00",
  } as const;

  it("keeps score unchanged when institution has no phone", () => {
    const withoutPhone = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      candidate: baseCandidate,
    });
    const withEmptyPhone = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      contactPhone: "   ",
      candidate: baseCandidate,
    });
    expect(withEmptyPhone).toBe(withoutPhone);
    expect(resolvePhoneScoreDelta({ candidate: baseCandidate })).toBe(0);
  });

  it("matches +90, leading-0, and parenthesized TR phone formats", () => {
    expect(
      resolvePhoneScoreDelta({
        contactPhone: "+90 212 705 65 00",
        candidate: baseCandidate,
      }),
    ).toBe(GOOGLE_PLACE_PHONE_MATCH_BOOST);
    expect(
      resolvePhoneScoreDelta({
        contactPhone: "0212 705 65 00",
        candidate: { ...baseCandidate, nationalPhoneNumber: "(212) 705 65 00" },
      }),
    ).toBe(GOOGLE_PLACE_PHONE_MATCH_BOOST);
  });

  it("applies a small positive boost when primary phones match", () => {
    expect(
      resolvePhoneScoreDelta({
        contactPhone: "+90 212 705 65 00",
        candidate: baseCandidate,
      }),
    ).toBe(GOOGLE_PLACE_PHONE_MATCH_BOOST);

    // Mid-strength name so the score is not already capped at 1.0.
    const withoutPhone = scoreGooglePlaceMatch({
      institutionName: "ENKA Anadolu",
      institutionAddress: "Poligon Mah. Sarıyer",
      cityName: "İstanbul",
      districtName: "Sarıyer",
      candidate: {
        placeId: "enka",
        placeName: "ENKA Okulları",
        formattedAddress: "Poligon Mah. Sarıyer/İstanbul",
      },
    });
    const withPhone = scoreGooglePlaceMatch({
      institutionName: "ENKA Anadolu",
      institutionAddress: "Poligon Mah. Sarıyer",
      cityName: "İstanbul",
      districtName: "Sarıyer",
      contactPhone: "+90 212 705 65 00",
      candidate: {
        placeId: "enka",
        placeName: "ENKA Okulları",
        formattedAddress: "Poligon Mah. Sarıyer/İstanbul",
        nationalPhoneNumber: "0212 705 65 00",
      },
    });
    expect(withoutPhone).toBeLessThan(1);
    expect(withPhone).toBeGreaterThan(withoutPhone);
    expect(withPhone - withoutPhone).toBeCloseTo(GOOGLE_PLACE_PHONE_MATCH_BOOST, 3);
  });

  it("applies a controlled negative penalty on phone mismatch without hard-reject alone", () => {
    const delta = resolvePhoneScoreDelta({
      contactPhone: "0216 111 22 33",
      candidate: baseCandidate,
    });
    expect(delta).toBe(GOOGLE_PLACE_PHONE_MISMATCH_PENALTY);

    const picked = pickBestGooglePlaceMatch(
      "Örnek Anaokulu",
      "Caferağa Mah. Kadıköy",
      [baseCandidate],
      {
        cityName: "İstanbul",
        districtName: "Kadıköy",
        contactPhone: "0216 111 22 33",
      },
    );
    // Strong name+address still clears the floor despite mismatch penalty.
    expect(picked?.candidate.placeId).toBe("phone-1");
  });

  it("does not let phone match alone push a weak name over the confidence floor", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "Tamamen Farklı Kurum Adı XYZ",
      institutionAddress: "Caferağa Mah. Kadıköy",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      contactPhone: "+90 212 705 65 00",
      candidate: {
        placeId: "weak",
        placeName: "Başka Bir Yer",
        formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
        nationalPhoneNumber: "0212 705 65 00",
      },
    });
    expect(score).toBeLessThan(GOOGLE_PLACE_MATCH_MIN_CONFIDENCE);
  });

  it("keeps margin rejection when two candidates share the same switchboard phone", () => {
    const sharedPhone = "0212 705 65 00";
    const picked = pickBestGooglePlaceMatch(
      "Örnek Anaokulu",
      "Caferağa Mah. Kadıköy",
      [
        {
          placeId: "a",
          placeName: "Örnek Anaokulu",
          formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
          nationalPhoneNumber: sharedPhone,
        },
        {
          placeId: "b",
          placeName: "Ornek Anaokulu",
          formattedAddress: "Caferaga Mah. Kadikoy/Istanbul",
          nationalPhoneNumber: sharedPhone,
        },
      ],
      {
        cityName: "İstanbul",
        districtName: "Kadıköy",
        contactPhone: sharedPhone,
      },
    );
    expect(picked).toBeNull();
  });

  it("does not let phone match override preschool vs high-school grade conflict", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "ÖZEL ENKA ANADOLU LİSESİ",
      institutionAddress: "POLİGON MAH. SARIYER CAD. NO: 121 SARIYER / İSTANBUL",
      cityName: "İstanbul",
      districtName: "Sarıyer",
      contactPhone: "+90 212 705 65 00",
      candidate: {
        placeId: "enka-anaokulu",
        placeName: "Özel ENKA Anaokulu",
        formattedAddress: "Poligon Mah. Sarıyer Cad. No:121, Sarıyer/İstanbul",
        nationalPhoneNumber: "0212 705 65 00",
      },
    });
    expect(score).toBe(0);
  });

  it("does not penalize when the Google candidate has no phone", () => {
    expect(
      resolvePhoneScoreDelta({
        contactPhone: "0212 705 65 00",
        candidate: {
          placeId: "no-phone",
          placeName: "Örnek Anaokulu",
          formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
        },
      }),
    ).toBe(0);
  });
});

describe("brand acronym matching (Faz 5B)", () => {
  const alkevOfficial =
    "ALMAN LİSELİLER KÜLTÜR EĞİTİM VAKFI ÖZEL ANADOLU LİSESİ";

  it("raises name score for ALKEV long official name ↔ ALKEV Özel Okulları", () => {
    const withoutBrandPlace = scoreGooglePlaceMatch({
      institutionName: alkevOfficial,
      institutionAddress: "Alkent 2000 Mah. Büyükçekmece / İstanbul",
      cityName: "İstanbul",
      districtName: "Büyükçekmece",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      candidate: {
        placeId: "unrelated",
        placeName: "Başka Bir Okul",
        formattedAddress: "Alkent 2000 Mah. Büyükçekmece/İstanbul",
      },
    });

    const withAlkev = scoreGooglePlaceMatch({
      institutionName: alkevOfficial,
      institutionAddress: "Alkent 2000 Mah. Mehmet Yeşilgül Cad. Büyükçekmece / İstanbul",
      cityName: "İstanbul",
      districtName: "Büyükçekmece",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      candidate: {
        placeId: "alkev",
        placeName: "ALKEV Özel Okulları",
        formattedAddress: "Alkent 2000 Mah., Mehmet Yeşilgül Cd. No: 7, Büyükçekmece/İstanbul",
      },
    });

    const foldedTokens = foldTurkishText(alkevOfficial)
      .split(/[^a-z0-9]+/g)
      .filter(Boolean);
    expect(buildBrandAcronym(foldedTokens)).toBe("alkev");
    expect(placeNameMatchesBrandAcronym(["alkev", "ozel", "okullari"], "alkev")).toBe(true);
    expect(withAlkev).toBeGreaterThan(withoutBrandPlace);
    expect(withAlkev).toBeGreaterThanOrEqual(0.55);
  });

  it("keeps address-overlap-zero ceiling at 0.54 even with acronym match", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: alkevOfficial,
      institutionAddress: "Xxxxyyyzzz Qqqqwww Sokak No:17",
      cityName: "İstanbul",
      districtName: "Büyükçekmece",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      candidate: {
        placeId: "alkev",
        placeName: "ALKEV Özel Okulları",
        formattedAddress: "Alkent 2000 Mah. Büyükçekmece/İstanbul",
      },
    });
    // District label present on candidate → no geo hard-zero; street tokens disjoint → cap 0.54.
    expect(score).toBeLessThanOrEqual(GOOGLE_PLACE_MATCH_MIN_CONFIDENCE - 0.01);
  });

  it("does not let acronym bypass preschool vs high-school grade conflict", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "ALMAN LİSELİLER KÜLTÜR EĞİTİM VAKFI ÖZEL ANADOLU LİSESİ",
      institutionAddress: "Alkent 2000 Mah. Büyükçekmece / İstanbul",
      cityName: "İstanbul",
      districtName: "Büyükçekmece",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      candidate: {
        placeId: "alkev-ana",
        placeName: "ALKEV Özel Anaokulu",
        formattedAddress: "Alkent 2000 Mah. Büyükçekmece/İstanbul",
      },
    });
    expect(score).toBe(0);
  });

  it("does not let acronym bypass university primaryType conflict", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: alkevOfficial,
      institutionAddress: "Alkent 2000 Mah. Büyükçekmece / İstanbul",
      cityName: "İstanbul",
      districtName: "Büyükçekmece",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      candidate: {
        placeId: "uni",
        placeName: "ALKEV Üniversitesi",
        formattedAddress: "Alkent 2000 Mah. Büyükçekmece/İstanbul",
        primaryType: "university",
      },
    });
    expect(score).toBe(0);
  });

  it("does not change scores when no acronym can be derived", () => {
    const input = {
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy / İstanbul",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      institutionPrimaryType: InstitutionType.Kindergarten,
      candidate: {
        placeId: "1",
        placeName: "Örnek Anaokulu",
        formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
      },
    } as const;
    const score = scoreGooglePlaceMatch(input);
    expect(score).toBeGreaterThanOrEqual(GOOGLE_PLACE_MATCH_MIN_CONFIDENCE);
    expect(buildBrandAcronym(["ornek", "anaokulu"])).toBeUndefined();
  });

  it("rejects generic words as acronym signals", () => {
    expect(buildBrandAcronym(["ozel", "okul"])).toBeUndefined();
    expect(buildBrandAcronym(["ozel", "kolej"])).toBeUndefined();
    expect(buildBrandAcronym(["fen", "bilimleri", "lisesi"])).toBeUndefined();
    expect(placeNameMatchesBrandAcronym(["okul"], "okul")).toBe(false);
    expect(placeNameMatchesBrandAcronym(["fen"], "fen")).toBe(false);
  });

  it("rejects acronyms shorter than 4 characters", () => {
    expect(buildBrandAcronym(["ada", "bora", "lisesi"])).toBeUndefined(); // ab = 2
    expect(placeNameMatchesBrandAcronym(["abc"], "abc")).toBe(false);
  });

  it("keeps phone mismatch penalty after acronym boost", () => {
    const matchedPhone = scoreGooglePlaceMatch({
      institutionName: alkevOfficial,
      institutionAddress: "Alkent 2000 Mah. Mehmet Yeşilgül Cad. Büyükçekmece / İstanbul",
      cityName: "İstanbul",
      districtName: "Büyükçekmece",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      contactPhone: "0212 000 00 00",
      candidate: {
        placeId: "alkev",
        placeName: "ALKEV Özel Okulları",
        formattedAddress: "Alkent 2000 Mah., Mehmet Yeşilgül Cd. No: 7, Büyükçekmece/İstanbul",
        nationalPhoneNumber: "0212 000 00 00",
      },
    });
    const mismatchedPhone = scoreGooglePlaceMatch({
      institutionName: alkevOfficial,
      institutionAddress: "Alkent 2000 Mah. Mehmet Yeşilgül Cad. Büyükçekmece / İstanbul",
      cityName: "İstanbul",
      districtName: "Büyükçekmece",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      contactPhone: "0212 000 00 00",
      candidate: {
        placeId: "alkev",
        placeName: "ALKEV Özel Okulları",
        formattedAddress: "Alkent 2000 Mah., Mehmet Yeşilgül Cd. No: 7, Büyükçekmece/İstanbul",
        nationalPhoneNumber: "0212 111 11 11",
      },
    });
    expect(mismatchedPhone).toBeLessThan(matchedPhone);
    expect(matchedPhone - mismatchedPhone).toBeCloseTo(
      GOOGLE_PLACE_PHONE_MATCH_BOOST - GOOGLE_PLACE_PHONE_MISMATCH_PENALTY,
      2,
    );
  });

  it("does not let shared acronym alone bypass candidate margin", () => {
    const picked = pickBestGooglePlaceMatch(
      alkevOfficial,
      "Alkent 2000 Mah. Büyükçekmece / İstanbul",
      [
        {
          placeId: "a",
          placeName: "ALKEV Özel Okulları",
          formattedAddress: "Alkent 2000 Mah. Büyükçekmece/İstanbul",
        },
        {
          placeId: "b",
          placeName: "ALKEV Kampüs",
          formattedAddress: "Alkent 2000 Mah. Büyükçekmece/İstanbul",
        },
      ],
      {
        cityName: "İstanbul",
        districtName: "Büyükçekmece",
        institutionPrimaryType: InstitutionType.PrivateSchool,
      },
    );
    expect(picked).toBeNull();
  });
});

describe("hasClearPlaceTypeConflict / university safety", () => {
  const erzurumCampus = {
    cityName: "Erzurum",
    districtName: "Yakutiye",
  } as const;

  it("rejects kindergarten auto-match when Places primaryType is university (Atamanalp case)", () => {
    const university = {
      placeId: "ataturk-uni",
      placeName: "Atatürk Üniversitesi",
      formattedAddress: "Üniversite, Atatürk Üniversitesi Kampüsü, 25030 Yakutiye/Erzurum",
      primaryType: "university",
      types: ["university", "school", "point_of_interest"],
    } as const;

    expect(
      hasClearPlaceTypeConflict(
        resolveGooglePlaceInstitutionBand({
          primaryType: InstitutionType.Kindergarten,
          institutionName:
            "ATATÜRK ÜNİVERSİTESİ ÖZEL PROF. DR. CELALETTİN ATAMANALP ANAOKULU",
        }),
        university,
      ),
    ).toBe(true);

    const score = scoreGooglePlaceMatch({
      institutionName:
        "ATATÜRK ÜNİVERSİTESİ ÖZEL PROF. DR. CELALETTİN ATAMANALP ANAOKULU",
      institutionAddress: "Üniversite Mah. Yakutiye / Erzurum",
      ...erzurumCampus,
      institutionPrimaryType: InstitutionType.Kindergarten,
      candidate: university,
    });
    expect(score).toBe(0);

    const picked = pickBestGooglePlaceMatch(
      "ATATÜRK ÜNİVERSİTESİ ÖZEL PROF. DR. CELALETTİN ATAMANALP ANAOKULU",
      "Üniversite Mah. Yakutiye / Erzurum",
      [university],
      {
        ...erzurumCampus,
        institutionPrimaryType: InstitutionType.Kindergarten,
      },
    );
    expect(picked).toBeNull();
  });

  it("rejects private_school lise auto-match when Places primaryType is university", () => {
    const score = scoreGooglePlaceMatch({
      institutionName: "ANKARA ÖZEL TEVFİK FİKRET ANADOLU LİSESİ",
      institutionAddress: "Mustafa Kemal Mah. Çankaya / Ankara",
      cityName: "Ankara",
      districtName: "Çankaya",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      candidate: {
        placeId: "uni",
        placeName: "Ankara Üniversitesi",
        formattedAddress: "Tandoğan, Ankara",
        primaryType: "university",
      },
    });
    expect(score).toBe(0);

    const picked = pickBestGooglePlaceMatch(
      "ANKARA ÖZEL TEVFİK FİKRET ANADOLU LİSESİ",
      "Mustafa Kemal Mah. Çankaya / Ankara",
      [
        {
          placeId: "uni",
          placeName: "Ankara Üniversitesi",
          formattedAddress: "Tandoğan, Ankara",
          primaryType: "university",
        },
      ],
      {
        cityName: "Ankara",
        districtName: "Çankaya",
        institutionPrimaryType: InstitutionType.PrivateSchool,
      },
    );
    expect(picked).toBeNull();
  });

  it("does not reject kindergarten solely because primaryType is school", () => {
    const candidate = {
      placeId: "school-campus",
      placeName: "BJK – Kabataş Vakfı Okulları",
      formattedAddress: "Küçük Çamlıca, Üsküdar/İstanbul",
      primaryType: "school",
      types: ["school", "point_of_interest"],
    } as const;

    expect(
      hasClearPlaceTypeConflict("kindergarten", candidate),
    ).toBe(false);

    const score = scoreGooglePlaceMatch({
      institutionName: "BJK KABATAŞ VAKFI ÖZEL ANAOKULU",
      institutionAddress: "Küçük Çamlıca Mah. Üsküdar / İstanbul",
      cityName: "İstanbul",
      districtName: "Üsküdar",
      institutionPrimaryType: InstitutionType.Kindergarten,
      candidate,
    });
    expect(score).toBeGreaterThan(0);
  });

  it("does not reject kindergarten solely because primaryType is educational_institution", () => {
    expect(
      hasClearPlaceTypeConflict("kindergarten", {
        primaryType: "educational_institution",
        types: ["educational_institution"],
      }),
    ).toBe(false);
  });

  it("keeps existing matching behavior when Place type fields are absent", () => {
    const scoreWithoutType = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy / İstanbul",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      institutionPrimaryType: InstitutionType.Kindergarten,
      candidate: {
        placeId: "1",
        placeName: "Örnek Anaokulu",
        formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
      },
    });
    expect(scoreWithoutType).toBeGreaterThanOrEqual(GOOGLE_PLACE_MATCH_MIN_CONFIDENCE);

    const picked = pickBestGooglePlaceMatch(
      "Örnek Anaokulu",
      "Caferağa Mah. Kadıköy / İstanbul",
      [
        {
          placeId: "1",
          placeName: "Örnek Anaokulu",
          formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
        },
      ],
      {
        cityName: "İstanbul",
        districtName: "Kadıköy",
        institutionPrimaryType: InstitutionType.Kindergarten,
      },
    );
    expect(picked?.candidate.placeId).toBe("1");
  });

  it("does not reject when types includes university but primaryType is school", () => {
    const candidate = {
      placeId: "campus-school",
      placeName: "Örnek Anaokulu",
      formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
      primaryType: "school",
      types: ["school", "university", "point_of_interest"],
    } as const;

    expect(hasClearPlaceTypeConflict("kindergarten", candidate)).toBe(false);

    const score = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy / İstanbul",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      institutionPrimaryType: InstitutionType.Kindergarten,
      candidate,
    });
    expect(score).toBeGreaterThan(0);
  });

  it("preserves scoring for non-university institution and non-university place type", () => {
    const withPreschool = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy / İstanbul",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      institutionPrimaryType: InstitutionType.Kindergarten,
      candidate: {
        placeId: "preschool",
        placeName: "Örnek Anaokulu",
        formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
        primaryType: "preschool",
      },
    });
    const baseline = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy / İstanbul",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      institutionPrimaryType: InstitutionType.Kindergarten,
      candidate: {
        placeId: "preschool",
        placeName: "Örnek Anaokulu",
        formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
      },
    });
    expect(withPreschool).toBe(baseline);
    expect(withPreschool).toBeGreaterThanOrEqual(GOOGLE_PLACE_MATCH_MIN_CONFIDENCE);
  });
});

describe("standalone university POI name guard (Faz 7A)", () => {
  const atamanalp = {
    institutionName:
      "ATATÜRK ÜNİVERSİTESİ ÖZEL PROF. DR. CELALETTİN ATAMANALP ANAOKULU",
    institutionAddress: "Üniversite Mah. Yakutiye / Erzurum",
    cityName: "Erzurum",
    districtName: "Yakutiye",
    institutionPrimaryType: InstitutionType.Kindergarten,
  } as const;

  it("zeros kindergarten match to Atatürk Üniversitesi when primaryType is missing", () => {
    expect(isStandaloneUniversityPlaceName("Atatürk Üniversitesi")).toBe(true);
    expect(
      hasClearUniversityPlaceNameConflict({
        institutionBand: "kindergarten",
        institutionName: atamanalp.institutionName,
        placeName: "Atatürk Üniversitesi",
      }),
    ).toBe(true);

    const score = scoreGooglePlaceMatch({
      ...atamanalp,
      candidate: {
        placeId: "uni",
        placeName: "Atatürk Üniversitesi",
        formattedAddress: "Üniversite, Atatürk Üniversitesi Kampüsü, Yakutiye/Erzurum",
      },
    });
    expect(score).toBe(0);
    expect(
      pickBestGooglePlaceMatch(atamanalp.institutionName, atamanalp.institutionAddress, [
        {
          placeId: "uni",
          placeName: "Atatürk Üniversitesi",
          formattedAddress: "Üniversite, Atatürk Üniversitesi Kampüsü, Yakutiye/Erzurum",
        },
      ], {
        cityName: atamanalp.cityName,
        districtName: atamanalp.districtName,
        institutionPrimaryType: atamanalp.institutionPrimaryType,
      }),
    ).toBeNull();
  });

  it("zeros kindergarten match to Atatürk Üniversitesi when primaryType is school", () => {
    const score = scoreGooglePlaceMatch({
      ...atamanalp,
      candidate: {
        placeId: "uni-school",
        placeName: "Atatürk Üniversitesi",
        formattedAddress: "Üniversite, Atatürk Üniversitesi Kampüsü, Yakutiye/Erzurum",
        primaryType: "school",
      },
    });
    expect(score).toBe(0);
  });

  it("still zeros via 5A when primaryType is university", () => {
    expect(
      hasClearPlaceTypeConflict("kindergarten", { primaryType: "university" }),
    ).toBe(true);
    const score = scoreGooglePlaceMatch({
      ...atamanalp,
      candidate: {
        placeId: "uni-type",
        placeName: "Atatürk Üniversitesi",
        formattedAddress: "Üniversite, Atatürk Üniversitesi Kampüsü, Yakutiye/Erzurum",
        primaryType: "university",
      },
    });
    expect(score).toBe(0);
  });

  it("does not reject university-branded high school listing (Süheyla)", () => {
    expect(
      isStandaloneUniversityPlaceName(
        "Atatürk üniversitesi Süheyla - Sıtkı Alp Özel Fen Ve Anadolu Lisesi",
      ),
    ).toBe(false);

    const score = scoreGooglePlaceMatch({
      institutionName: "ATATÜRK ÜNİVERSİTESİ SÜHEYLA SITKI ALP ÖZEL ANADOLU LİSESİ",
      institutionAddress: "Üniversite, Prof. Dr. İhsan Doğramacı Blv., Yakutiye / Erzurum",
      cityName: "Erzurum",
      districtName: "Yakutiye",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      candidate: {
        placeId: "suheyla",
        placeName: "Atatürk üniversitesi Süheyla - Sıtkı Alp Özel Fen Ve Anadolu Lisesi",
        formattedAddress: "Üniversite, Prof. Dr. İhsan Doğramacı Blv., 25700 Yakutiye/Erzurum",
        primaryType: "school",
      },
    });
    expect(score).toBeGreaterThan(0);
  });

  it("does not reject Başkent Üniversitesi Özel Ayşeabla Okulları", () => {
    expect(
      isStandaloneUniversityPlaceName("Başkent Üniversitesi Özel Ayşeabla Okulları"),
    ).toBe(false);

    const score = scoreGooglePlaceMatch({
      institutionName: "BAŞKENT ÜNİVERSİTESİ ÖZEL AYŞEABLA ANADOLU LİSESİ",
      institutionAddress: "Çiğdem Mah. 1550. Cad. Çankaya / Ankara",
      cityName: "Ankara",
      districtName: "Çankaya",
      institutionPrimaryType: InstitutionType.PrivateSchool,
      candidate: {
        placeId: "ayseabla",
        placeName: "Başkent Üniversitesi Özel Ayşeabla Okulları",
        formattedAddress: "Çiğdem, 1550. Cd. No:5, 06520 Çankaya/Ankara",
        primaryType: "point_of_interest",
      },
    });
    expect(score).toBeGreaterThan(0);
  });

  it("does not reject solely because types includes university while primaryType is school", () => {
    expect(
      hasClearPlaceTypeConflict("kindergarten", {
        primaryType: "school",
        types: ["school", "university"],
      }),
    ).toBe(false);

    const score = scoreGooglePlaceMatch({
      institutionName: "Örnek Anaokulu",
      institutionAddress: "Caferağa Mah. Kadıköy / İstanbul",
      cityName: "İstanbul",
      districtName: "Kadıköy",
      institutionPrimaryType: InstitutionType.Kindergarten,
      candidate: {
        placeId: "ana",
        placeName: "Örnek Anaokulu",
        formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
        primaryType: "school",
        types: ["school", "university"],
      },
    });
    expect(score).toBeGreaterThan(0);
  });

  it("does not invent a university-name reject when place is not a standalone university", () => {
    expect(isStandaloneUniversityPlaceName("Enka Okulları")).toBe(false);
    expect(
      hasClearUniversityPlaceNameConflict({
        institutionBand: "kindergarten",
        institutionName: "Örnek Anaokulu",
        placeName: "Enka Okulları",
      }),
    ).toBe(false);
  });
});

describe("isGoogleSyncEligibleRequest", () => {
  it("rejects bots and prefetch", () => {
    expect(
      isGoogleSyncEligibleRequest({
        "user-agent": "Googlebot/2.1",
      }),
    ).toBe(false);

    expect(
      isGoogleSyncEligibleRequest({
        "user-agent": "Mozilla/5.0",
        purpose: "prefetch",
      }),
    ).toBe(false);

    expect(
      isGoogleSyncEligibleRequest({
        "user-agent": "Mozilla/5.0",
        "next-router-prefetch": "1",
      }),
    ).toBe(false);
  });

  it("allows real browsers", () => {
    expect(
      isGoogleSyncEligibleRequest({
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0",
      }),
    ).toBe(true);
  });
});

describe("Google Places pilot allowlist guard (Faz 8B)", () => {
  it("parses empty allowlist as deny-all", () => {
    expect(parseGooglePlacesPilotAllowlist(undefined).size).toBe(0);
    expect(parseGooglePlacesPilotAllowlist("").size).toBe(0);
    expect(parseGooglePlacesPilotAllowlist("  , ; \n").size).toBe(0);
    expect(isGooglePlacesPilotInstitutionAllowed("inst-1", new Set())).toBe(false);
  });

  it("parses comma/whitespace separated ids", () => {
    const set = parseGooglePlacesPilotAllowlist("inst-a, inst-b\ninst-c;inst-a");
    expect([...set].sort()).toEqual(["inst-a", "inst-b", "inst-c"]);
    expect(isGooglePlacesPilotInstitutionAllowed("inst-b", set)).toBe(true);
    expect(isGooglePlacesPilotInstitutionAllowed("inst-z", set)).toBe(false);
  });

  it("parses dry-run flag", () => {
    expect(parseGooglePlacesPilotDryRun(undefined)).toBe(false);
    expect(parseGooglePlacesPilotDryRun("true")).toBe(true);
    expect(parseGooglePlacesPilotDryRun("1")).toBe(true);
    expect(parseGooglePlacesPilotDryRun("no")).toBe(false);
  });

  it("resolves deny-all from empty env", () => {
    const config = resolveGooglePlacesPilotGuardConfig({});
    expect(config.allowlist.size).toBe(0);
    expect(config.dryRun).toBe(false);
    expect(decideGooglePlacesPilotAccess("inst-1", config)).toEqual({
      allowed: false,
      reason: GOOGLE_PLACES_PILOT_SKIP_REASONS.NotAllowlisted,
    });
  });

  it("allows listed ids and surfaces dry-run", () => {
    const config = resolveGooglePlacesPilotGuardConfig({
      GOOGLE_PLACES_PILOT_ALLOWLIST: "inst-1",
      GOOGLE_PLACES_PILOT_DRY_RUN: "true",
    });
    expect(decideGooglePlacesPilotAccess("inst-1", config)).toEqual({
      allowed: true,
      dryRun: true,
    });
    expect(decideGooglePlacesPilotAccess("inst-2", config).allowed).toBe(false);
  });
});

describe("syncGoogleBusiness pilot write-guard", () => {
  function createRepo(institution: ReturnType<typeof baseInstitution>) {
    let stored = institution;
    let updateCount = 0;
    const repository = {
      async getById() {
        return stored;
      },
      async update(next: typeof institution) {
        updateCount += 1;
        stored = next;
        return next;
      },
    } as unknown as InstitutionRepository;
    return {
      repository,
      getUpdateCount: () => updateCount,
      getStored: () => stored,
    };
  }

  function createPlacesProvider(calls: { search: number; details: number }) {
    return {
      async searchText() {
        calls.search += 1;
        return Object.freeze([
          {
            placeId: "ChIJ-test",
            placeName: "Örnek Anaokulu",
            formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
            primaryType: "preschool",
          },
        ]);
      },
      async getPlaceDetails() {
        calls.details += 1;
        return Object.freeze({
          placeId: "ChIJ-test",
          placeName: "Örnek Anaokulu",
          formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
          rating: 4.5,
          reviewCount: 10,
        });
      },
    } as unknown as GooglePlacesProvider;
  }

  it("skips Places API and Firestore write when allowlist is empty", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createPlacesProvider(calls),
        pilotGuard: { allowlist: new Set(), dryRun: false },
      },
    );
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_SKIP_REASONS.NotAllowlisted);
    expect(calls.search).toBe(0);
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(0);
  });

  it("skips non-allowlisted institution even for admin rematch", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createPlacesProvider(calls),
        pilotGuard: { allowlist: new Set(["inst-other"]), dryRun: false },
      },
    );
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_SKIP_REASONS.NotAllowlisted);
    expect(calls.search).toBe(0);
    expect(repo.getUpdateCount()).toBe(0);
  });

  it("persists when allowlisted and dry-run is off", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createPlacesProvider(calls),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-test"]]),
      },
    );
    expect(result.skipped).toBe(false);
    expect(result.reason).toBe("rematched");
    expect(calls.search).toBe(1);
    expect(calls.details).toBe(1);
    expect(repo.getUpdateCount()).toBe(1);
    expect(repo.getStored().googleBusiness?.placeId).toBe("ChIJ-test");
  });

  it("calls Places but does not write when allowlisted dry-run is on", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createPlacesProvider(calls),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: true },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-test"]]),
      },
    );
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_SKIP_REASONS.DryRun);
    expect(calls.search).toBe(1);
    expect(calls.details).toBe(1);
    expect(repo.getUpdateCount()).toBe(0);
    expect(repo.getStored().googleBusiness).toBeUndefined();
  });
});

describe("Google Places pilot expected Place ID gate (Faz 8H)", () => {
  it("normalizes places/ prefix and resolves registry entries", () => {
    expect(normalizeGooglePlaceId("places/ChIJabc")).toBe("ChIJabc");
    expect(
      getExpectedPilotPlaceId("inst_kalem_vakfi_ozel_camlica_anadolu_lisesi"),
    ).toBe("ChIJh4gW4E_IyhQRL9iqSM95kS0");
    expect(GOOGLE_PLACES_PILOT_EXPECTED_PLACE_IDS.size).toBe(6);
  });

  it("allows exact match and rejects mismatch/missing", () => {
    const id = "inst_elazig_ozel_doruk_anaokulu";
    const expected = getExpectedPilotPlaceId(id)!;
    expect(
      decideGooglePlacesPilotPlaceIdGate({ institutionId: id, foundPlaceId: expected }),
    ).toEqual({ allowed: true, expectedPlaceId: expected });
    expect(
      decideGooglePlacesPilotPlaceIdGate({
        institutionId: id,
        foundPlaceId: `places/${expected}`,
      }).allowed,
    ).toBe(true);
    expect(
      decideGooglePlacesPilotPlaceIdGate({
        institutionId: id,
        foundPlaceId: "ChIJ-other",
      }),
    ).toEqual({
      allowed: false,
      reason: GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.Mismatch,
    });
    expect(
      decideGooglePlacesPilotPlaceIdGate({ institutionId: id, foundPlaceId: "" }),
    ).toEqual({
      allowed: false,
      reason: GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.FoundMissing,
    });
    expect(
      decideGooglePlacesPilotPlaceIdGate({
        institutionId: "inst-unknown-pilot",
        foundPlaceId: expected,
      }),
    ).toEqual({
      allowed: false,
      reason: GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.ExpectedMissing,
    });
  });
});

describe("syncGoogleBusiness Place ID pin guard (Faz 8H)", () => {
  function createRepo(institution: ReturnType<typeof baseInstitution>) {
    let stored = institution;
    let updateCount = 0;
    const repository = {
      async getById() {
        return stored;
      },
      async update(next: typeof institution) {
        updateCount += 1;
        stored = next;
        return next;
      },
    } as unknown as InstitutionRepository;
    return {
      repository,
      getUpdateCount: () => updateCount,
      getStored: () => stored,
    };
  }

  function createProvider(
    calls: { search: number; details: number },
    options?: { searchPlaceId?: string; detailsPlaceId?: string; emptySearch?: boolean },
  ) {
    const searchPlaceId = options?.searchPlaceId ?? "ChIJ-test";
    const detailsPlaceId = options?.detailsPlaceId ?? searchPlaceId;
    return {
      async searchText() {
        calls.search += 1;
        if (options?.emptySearch) return Object.freeze([]);
        return Object.freeze([
          {
            placeId: searchPlaceId,
            placeName: "Örnek Anaokulu",
            formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
            primaryType: "preschool",
          },
        ]);
      },
      async getPlaceDetails() {
        calls.details += 1;
        return Object.freeze({
          placeId: detailsPlaceId,
          placeName: "Örnek Anaokulu",
          formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
          rating: 4.5,
          reviewCount: 10,
        });
      },
    } as unknown as GooglePlacesProvider;
  }

  it("continues when found Place ID matches expected", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createProvider(calls, { searchPlaceId: "ChIJ-match" }),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-match"]]),
      },
    );
    expect(result.skipped).toBe(false);
    expect(result.reason).toBe("rematched");
    expect(calls.search).toBe(1);
    expect(calls.details).toBe(1);
    expect(repo.getUpdateCount()).toBe(1);
  });

  it("stops on Place ID mismatch without Details or write", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createProvider(calls, { searchPlaceId: "ChIJ-found" }),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-expected"]]),
      },
    );
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.Mismatch);
    expect(calls.search).toBe(1);
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(0);
  });

  it("stops when found Place ID is missing", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createProvider(calls, { searchPlaceId: "   " }),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-expected"]]),
      },
    );
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.FoundMissing);
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(0);
  });

  it("stops when expected Place ID mapping is missing for allowlisted institution", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createProvider(calls),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map(),
      },
    );
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.ExpectedMissing);
    expect(calls.search).toBe(1);
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(0);
  });

  it("preserves not_found write behavior when matcher finds no confident candidate", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createProvider(calls, { emptySearch: true }),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-expected"]]),
      },
    );
    expect(result.skipped).toBe(false);
    expect(result.reason).toBe("not_found");
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(1);
    expect(repo.getStored().googleBusiness?.syncStatus).toBe(GoogleBusinessSyncStatus.NotFound);
  });

  it("preserves matcher margin rejection (manual_review) without Details or Place ID gate write", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const provider = {
      async searchText() {
        calls.search += 1;
        return Object.freeze([
          {
            placeId: "ChIJ-a",
            placeName: "Örnek Anaokulu A",
            formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
            primaryType: "preschool",
          },
          {
            placeId: "ChIJ-b",
            placeName: "Örnek Anaokulu B",
            formattedAddress: "Caferağa Mah. Kadıköy/İstanbul",
            primaryType: "preschool",
          },
        ]);
      },
      async getPlaceDetails() {
        calls.details += 1;
        return Object.freeze({ placeId: "ChIJ-a", placeName: "Örnek Anaokulu A" });
      },
    } as unknown as GooglePlacesProvider;

    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: provider,
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-a"]]),
      },
    );
    expect(result.reason).toBe("not_found");
    expect(calls.search).toBe(1);
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(1);
    expect(repo.getStored().googleBusiness?.syncStatus).toBe(GoogleBusinessSyncStatus.NotFound);
  });

  it("stops when Details placeId drifts from expected after search match", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createProvider(calls, {
          searchPlaceId: "ChIJ-match",
          detailsPlaceId: "ChIJ-drifted",
        }),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-match"]]),
      },
    );
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.Mismatch);
    expect(calls.search).toBe(1);
    expect(calls.details).toBe(1);
    expect(repo.getUpdateCount()).toBe(0);
  });

  it("ignores client-supplied fake placeId input fields by not reading them", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      {
        institutionId: "inst-1",
        rematch: true,
        // @ts-expect-error intentional fake client field must not be honored
        placeId: "ChIJ-client-forged",
      },
      {
        institutionRepository: repo.repository,
        placesProvider: createProvider(calls, { searchPlaceId: "ChIJ-found" }),
        pilotGuard: { allowlist: new Set(["inst-1"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-expected"]]),
      },
    );
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.Mismatch);
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(0);
  });

  it("keeps allowlist denial before search (admin rematch cannot bypass)", async () => {
    const institution = baseInstitution();
    const repo = createRepo(institution);
    const calls = { search: 0, details: 0 };
    const result = await syncGoogleBusiness(
      { institutionId: "inst-1", rematch: true, force: true },
      {
        institutionRepository: repo.repository,
        placesProvider: createProvider(calls),
        pilotGuard: { allowlist: new Set(["inst-other"]), dryRun: false },
        expectedPlaceIds: new Map([["inst-1", "ChIJ-test"]]),
      },
    );
    expect(result.reason).toBe(GOOGLE_PLACES_PILOT_SKIP_REASONS.NotAllowlisted);
    expect(calls.search).toBe(0);
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(0);
  });

  it("uses default Faz 8F registry for a real pilot institution id", async () => {
    const pilotId = "inst_kalem_vakfi_ozel_camlica_anadolu_lisesi";
    const expected = getExpectedPilotPlaceId(pilotId)!;
    const placeName = "Kalem Vakfı Özel Çamlıca Anadolu Lisesi";
    const formattedAddress = "Kısıklı, Demet Sk. No:9, 34692 Üsküdar/İstanbul";
    const institution = createInstitution({
      id: pilotId,
      name: "KALEM VAKFI ÖZEL ÇAMLICA ANADOLU LİSESİ",
      slug: "kalem-camlica",
      primaryType: InstitutionType.PrivateSchool,
      status: InstitutionStatus.Published,
      verification: InstitutionVerification.Unclaimed,
      location: {
        cityId: "istanbul",
        districtId: "istanbul-uskudar",
        address: "Kısıklı Mah. Demet Sk. No:9 Üsküdar İstanbul",
      },
      shortDescription: "Test",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      publishedAt: "2026-01-01T00:00:00.000Z",
    });
    const repo = createRepo(institution);

    function createPilotProvider(
      calls: { search: number; details: number },
      placeId: string,
    ) {
      return {
        async searchText() {
          calls.search += 1;
          return Object.freeze([
            {
              placeId,
              placeName,
              formattedAddress,
              primaryType: "school",
            },
          ]);
        },
        async getPlaceDetails() {
          calls.details += 1;
          return Object.freeze({
            placeId,
            placeName,
            formattedAddress,
            rating: 4.5,
            reviewCount: 10,
          });
        },
      } as unknown as GooglePlacesProvider;
    }

    const calls = { search: 0, details: 0 };
    const mismatch = await syncGoogleBusiness(
      {
        institutionId: pilotId,
        rematch: true,
        cityName: "İstanbul",
        districtName: "Üsküdar",
      },
      {
        institutionRepository: repo.repository,
        placesProvider: createPilotProvider(calls, "ChIJ-wrong"),
        pilotGuard: { allowlist: new Set([pilotId]), dryRun: false },
      },
    );
    expect(mismatch.reason).toBe(GOOGLE_PLACES_PILOT_PLACE_ID_SKIP_REASONS.Mismatch);
    expect(calls.details).toBe(0);
    expect(repo.getUpdateCount()).toBe(0);

    const okCalls = { search: 0, details: 0 };
    const ok = await syncGoogleBusiness(
      {
        institutionId: pilotId,
        rematch: true,
        cityName: "İstanbul",
        districtName: "Üsküdar",
      },
      {
        institutionRepository: repo.repository,
        placesProvider: createPilotProvider(okCalls, expected),
        pilotGuard: { allowlist: new Set([pilotId]), dryRun: false },
      },
    );
    expect(ok.skipped).toBe(false);
    expect(ok.reason).toBe("rematched");
    expect(okCalls.details).toBe(1);
    expect(repo.getUpdateCount()).toBe(1);
  });
});
