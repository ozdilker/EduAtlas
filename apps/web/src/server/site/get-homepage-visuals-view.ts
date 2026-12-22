import { getHomepageVisuals } from "@eduatlas/application";
import {
  cityIdAsString,
  HOMEPAGE_POPULAR_CITY_IDS,
  resolveHomepageCityImageUrl,
  resolveHomepageHeroImageUrl,
} from "@eduatlas/domain";
import { buildTurkeyGeographySeedCatalog } from "@eduatlas/firebase/server";
import {
  discoverLocalHomepageVisualUrls,
  getHomepageVisualsRepository,
} from "./homepage-visuals-repository";

export type HomepageCityOptionView = Readonly<{
  /** Search filter id (e.g. istanbul) — submitted as `city` query param. */
  readonly id: string;
  /** Public slug / hero visual key (e.g. istanbul). */
  readonly slug: string;
  readonly label: string;
}>;

export type HomepageVisualsView = Readonly<{
  readonly heroImageUrl: string;
  readonly cityImageUrls: Readonly<Partial<Record<string, string>>>;
  readonly cities: readonly HomepageCityOptionView[];
}>;

/**
 * City photos shipped with the site. They show even when the stored settings cannot be
 * read (quota exhaustion); an image saved in the admin panel overrides them.
 */
const BUNDLED_CITY_IMAGE_SLUGS = [
  "adana",
  "adiyaman",
  "afyonkarahisar",
  "agri",
  "ankara",
  "antalya",
  "bursa",
  "gaziantep",
  "istanbul",
  "izmir",
  "trabzon",
] as const;

function bundledCityImageUrls(): Partial<Record<string, string>> {
  return Object.fromEntries(
    BUNDLED_CITY_IMAGE_SLUGS.map((slug) => [slug, `/images/home/${slug}.webp`]),
  );
}

/**
 * Full Türkiye city list from the local geography seed. Reading it from Firestore cost
 * 81 reads on every home page view.
 */
function citiesFromTurkeyGeography(): HomepageCityOptionView[] {
  return buildTurkeyGeographySeedCatalog()
    .cities.map((city) => ({
      id: cityIdAsString(city.id),
      slug: city.slug,
      label: city.nameTr,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "tr"));
}

/**
 * Loads homepage marketing visuals + alphabetical city options for the public home page.
 */
export async function getHomepageVisualsView(): Promise<HomepageVisualsView> {
  let heroImageUrl = resolveHomepageHeroImageUrl(undefined);
  const cityImageUrls = bundledCityImageUrls();

  try {
    const homepageVisualsRepository = await getHomepageVisualsRepository();
    const visuals = await getHomepageVisuals({ homepageVisualsRepository });
    heroImageUrl = resolveHomepageHeroImageUrl(visuals);

    for (const [slug, visual] of Object.entries(visuals.cityImages)) {
      const url = visual?.imageUrl?.trim();
      if (slug && url) {
        cityImageUrls[slug] = url;
      }
    }
    for (const cityId of HOMEPAGE_POPULAR_CITY_IDS) {
      const url = resolveHomepageCityImageUrl(visuals, cityId);
      if (url) {
        cityImageUrls[cityId] = url;
      }
    }
  } catch (error) {
    console.warn(
      "[eduatlas] Homepage visuals fell back to defaults:",
      error instanceof Error ? error.message : error,
    );
  }

  // Fill gaps from files already on disk under public/media (local Storage fallback).
  try {
    const discovered = await discoverLocalHomepageVisualUrls();
    if (!heroImageUrl || heroImageUrl === resolveHomepageHeroImageUrl(undefined)) {
      if (discovered.heroImageUrl) {
        heroImageUrl = discovered.heroImageUrl;
      }
    }
    for (const [slug, url] of Object.entries(discovered.cityImageUrls)) {
      if (slug && url && !cityImageUrls[slug]) {
        cityImageUrls[slug] = url;
      }
    }
  } catch (error) {
    console.warn(
      "[eduatlas] Local homepage visual discovery skipped:",
      error instanceof Error ? error.message : error,
    );
  }

  const cities = citiesFromTurkeyGeography();

  return {
    heroImageUrl,
    cityImageUrls,
    cities,
  };
}
