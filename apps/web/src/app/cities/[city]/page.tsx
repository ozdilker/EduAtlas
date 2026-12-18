import {
  assertFirestoreReadsBudget,
  runWithFirestoreCounters,
} from "@eduatlas/firebase/monitoring";
import { MetadataEngine, toSchemaListItems } from "@eduatlas/seo";
import { AdSlot, CityLandingPage } from "@eduatlas/ui";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getSlotAd } from "@/server/advertising/get-slot-ad";
import { getCityLandingView } from "@/server/cities/get-city-landing-view";

type CityLandingRouteProps = {
  params: Promise<{
    city: string;
  }>;
};

export async function generateMetadata({ params }: CityLandingRouteProps) {
  const { city } = await params;
  const landing = await getCityLandingView(city);
  return MetadataEngine.resolve("city", getSeoSiteConfig(), {
    citySlug: landing?.slug ?? city,
    cityName: landing?.name,
    description: landing?.description,
  }).metadata;
}

// No generateStaticParams: the pages render per request anyway, and prerendering them
// made every production build query Firestore for all 81 cities.
export const revalidate = 1800;

export default async function CityLandingRoute({ params }: CityLandingRouteProps) {
  return runWithFirestoreCounters(async () => {
    const { city } = await params;
    const landing = await getCityLandingView(city);

    if (!landing) {
      notFound();
    }

    assertFirestoreReadsBudget("city");

    const topAd = await getSlotAd("search_top", { cityId: landing.slug });

    const pageSeo = MetadataEngine.resolve("city", getSeoSiteConfig(), {
      citySlug: landing.slug,
      cityName: landing.name,
      description: landing.description,
      items: toSchemaListItems(landing.featuredInstitutions),
    });

    return (
      <>
        <JsonLd data={pageSeo.jsonLd} />
        <AdSlot slot="search_top" ad={topAd} />
        <CityLandingPage citySlug={landing.slug} city={landing} />
      </>
    );
  });
}
