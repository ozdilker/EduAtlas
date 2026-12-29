import {
  assertFirestoreReadsBudget,
  runWithFirestoreCounters,
} from "@eduatlas/firebase/monitoring";
import { MetadataEngine } from "@eduatlas/seo";
import { AdSlot, HomePageView } from "@eduatlas/ui";
import { GoogleAd } from "@/components/google-ad";
import { HomeSideAd } from "@/components/home-side-ad";
import { JsonLd } from "@/components/json-ld";
import { buildSeoSiteConfigFromContact, getSeoSiteConfig } from "@/lib/seo-site";
import { getSlotAd } from "@/server/advertising/get-slot-ad";
import { getHomeFeaturedInstitutionsView } from "@/server/institutions/get-home-featured-institutions";
import { getHomepageVisualsView } from "@/server/site/get-homepage-visuals-view";
import { getPublicOrganizationContact } from "@/server/site/get-public-organization-contact";

const fallbackSite = getSeoSiteConfig();
const fallbackHomeSeo = MetadataEngine.resolve("home", fallbackSite);

export const revalidate = 3600;

export const metadata = fallbackHomeSeo.metadata;

export default async function HomePage() {
  return runWithFirestoreCounters(async () => {
    const [visuals, featured, contact, ad] = await Promise.all([
      getHomepageVisualsView(),
      getHomeFeaturedInstitutionsView({ cityId: null }),
      getPublicOrganizationContact().catch(() => null),
      getSlotAd("home"),
    ]);

    assertFirestoreReadsBudget("home");

    const site = contact ? buildSeoSiteConfigFromContact(contact) : fallbackSite;
    const homeSeo = MetadataEngine.resolve("home", site);

    return (
      <>
        <JsonLd data={homeSeo.jsonLd} />
        <HomePageView
          appName={site.siteName}
          heroImageUrl={visuals.heroImageUrl}
          cityImageUrls={visuals.cityImageUrls}
          cities={visuals.cities}
          featuredInstitutions={featured.institutions}
          heroLeftAd={<HomeSideAd />}
          heroRightAd={<HomeSideAd />}
          beforeFeatured={
            <>
              {/* Institution ad space: a sold campaign, else the offer to buy it. */}
              <AdSlot slot="home" ad={ad} />
              {ad ? null : (
                <a className="ea-home-promo" href="/reklam">
                  <span className="ea-home-promo__copy">
                    <span className="ea-home-promo__kicker">Reklam alanı</span>
                    <span className="ea-home-promo__title">Kurumunuz burada görünsün</span>
                    <span className="ea-home-promo__text">
                      Veliler okul ararken kurumunuzu ana sayfada görsün.
                    </span>
                  </span>
                  <span className="ea-home-promo__button">Reklam verin</span>
                </a>
              )}
            </>
          }
          ad={<GoogleAd slot={process.env.NEXT_PUBLIC_ADSENSE_HOME_SLOT} />}
        />
      </>
    );
  });
}
