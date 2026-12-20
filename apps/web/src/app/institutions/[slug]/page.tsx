import { MetadataEngine, toInstitutionSchemaFields } from "@eduatlas/seo";
import { getInstitutionTypeSlug, InstitutionVerification, institutionIdAsString } from "@eduatlas/domain";
import { resolveGeoLabels } from "@eduatlas/firebase/server";
import {
  AdSlot,
  Container,
  InstitutionAbout,
  InstitutionAmenities,
  InstitutionBreadcrumb,
  InstitutionFaqs,
  InstitutionGallery,
  InstitutionHero,
  InstitutionHighlights,
  InstitutionLocation,
  InstitutionPrograms,
  InstitutionQuickInfo,
  InstitutionRelated,
  InstitutionTrustStrip,
  InstitutionWorkingHours,
  PublicNextSteps,
} from "@eduatlas/ui";
import type { InstitutionCardViewData, InstitutionProfileViewData } from "@eduatlas/ui";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { InstitutionViewTracker } from "@/lib/analytics/institution-view-tracker";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getSlotAd } from "@/server/advertising/get-slot-ad";
import {
  getPublicInstitutionProfileAboveFoldBySlug,
} from "@/server/institutions/get-public-institution-profile";
import { loadCachedRelatedInstitutions } from "@/server/institutions/load-cached-related-institutions";
import { getInstitutionTypeLabel } from "@/server/institutions/to-profile-view";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { submitInstitutionClaimAction } from "@/server/claims/submit-institution-claim-action";
import { hasInstitutionContactUnlock } from "@/server/leads/contact-unlock-cookie";
import { submitInstitutionLeadAction } from "@/server/leads/submit-institution-lead-action";
import { InstitutionProfileSidebarLeadDialog } from "./institution-profile-sidebar-lead-dialog";
import { Suspense } from "react";
import { assertFirestoreReadsBudget, runWithFirestoreCounters } from "@eduatlas/firebase/monitoring";

type InstitutionProfileRouteProps = {
  params: Promise<{
    slug: string;
  }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: InstitutionProfileRouteProps) {
  const { slug } = await params;
  // Metadata and JSON-LD stay locked. The preview fixture route is not involved.
  const result = await getPublicInstitutionProfileAboveFoldBySlug(slug, {
    includePrivateContact: false,
  });

  if (!result) {
    return {
      title: "Kurum bulunamadı",
      robots: { index: false, follow: false },
    };
  }

  const { institution, profile } = result;
  const geo = resolveGeoLabels(institution.location.cityId, institution.location.districtId);

  return MetadataEngine.resolve("institution", getSeoSiteConfig(), {
    slug: institution.slug,
    name: institution.name,
    typeLabel: getInstitutionTypeLabel(institution.primaryType),
    typeSlug: getInstitutionTypeSlug(institution.primaryType),
    city: geo.cityName,
    citySlug: geo.citySlug,
    district: geo.districtName,
    districtSlug: geo.districtSlug,
    description: profile.summary,
    ...toInstitutionSchemaFields(profile),
  }).metadata;
}

// Temporary (2026-12-20): find which crawler is using up the Firestore read quota.
// Remove once identified. No IP address or visitor data is logged.
async function logCrawlerIdentity() {
  const requestHeaders = await headers();
  console.log(
    JSON.stringify({
      event: "institution_request",
      ua: requestHeaders.get("user-agent")?.slice(0, 160),
      asn: requestHeaders.get("x-vercel-ip-as-number"),
      country: requestHeaders.get("x-vercel-ip-country"),
    }),
  );
}

export default async function InstitutionProfileRoute({ params }: InstitutionProfileRouteProps) {
  await logCrawlerIdentity();
  return runWithFirestoreCounters(async () => {
    const { slug } = await params;
    const repo = await getInstitutionRepository();
    const preview = await getPublicInstitutionProfileAboveFoldBySlug(slug, {
      repository: repo,
      includePrivateContact: false,
    });

    if (!preview) {
      notFound();
    }

    const includePrivateContact = await hasInstitutionContactUnlock(
      institutionIdAsString(preview.institution.id),
    );
    const result = includePrivateContact
      ? await getPublicInstitutionProfileAboveFoldBySlug(slug, {
          repository: repo,
          includePrivateContact: true,
        })
      : preview;

    if (!result) {
      notFound();
    }

    const { institution, profile } = result;
    const geo = resolveGeoLabels(institution.location.cityId, institution.location.districtId);
    const pageSeo = MetadataEngine.resolve("institution", getSeoSiteConfig(), {
      slug: institution.slug,
      name: institution.name,
      typeLabel: profile.typeLabel,
      typeSlug: getInstitutionTypeSlug(institution.primaryType),
      city: geo.cityName,
      citySlug: geo.citySlug,
      district: geo.districtName,
      districtSlug: geo.districtSlug,
      description: profile.summary,
      ...toInstitutionSchemaFields(profile),
    });

    const relatedPromise = loadCachedRelatedInstitutions(institution);

    // Verified and premium institutions never show another institution's ad on their page.
    const showAd =
      institution.verification !== InstitutionVerification.Verified && !institution.isPremium;
    const sideAd = showAd
      ? await getSlotAd("institution_side", {
          cityId: institution.location.cityId,
          category: getInstitutionTypeSlug(institution.primaryType),
        })
      : null;

    return (
      <>
        <JsonLd data={pageSeo.jsonLd} />
        <InstitutionViewTracker
          institutionId={institutionIdAsString(institution.id)}
          cityId={institution.location.cityId}
          districtId={institution.location.districtId}
          institutionType={getInstitutionTypeSlug(institution.primaryType)}
        />

        <div className="ea-profile-page">
          <Container size="xl" className="ea-profile-page__top">
            <InstitutionBreadcrumb items={profile.breadcrumbs} />
          </Container>

          <Container size="xl" className="ea-profile-page__layout">
            <InstitutionHero profile={profile} />

            <InstitutionProfileSidebarLeadDialog
              profile={profile}
              institutionId={institutionIdAsString(institution.id)}
              leadAction={submitInstitutionLeadAction}
              claimAction={
                institution.verification === InstitutionVerification.Verified ||
                institution.verification === InstitutionVerification.Pending
                  ? undefined
                  : submitInstitutionClaimAction
              }
            />

            <div className="ea-profile-page__main">
              <InstitutionTrustStrip profile={profile} />
              <InstitutionQuickInfo facts={profile.quickFacts} />
              {showAd ? <AdSlot slot="institution_side" ad={sideAd} /> : null}
              <InstitutionAbout description={profile.longDescription} />
              <InstitutionHighlights highlights={profile.highlights} />
              <InstitutionPrograms programs={profile.programs} />
              <InstitutionAmenities items={profile.amenities} />
              <InstitutionWorkingHours days={profile.workingHours} />
              <InstitutionFaqs faqs={profile.faqs} />

              <Suspense fallback={null}>
                <InstitutionBelowFold profile={profile} relatedPromise={relatedPromise} />
              </Suspense>
            </div>
          </Container>
        </div>
      </>
    );
  });
}

async function InstitutionBelowFold({
  profile,
  relatedPromise,
}: {
  profile: InstitutionProfileViewData;
  relatedPromise: Promise<readonly InstitutionCardViewData[]>;
}) {
  const related = await relatedPromise;
  assertFirestoreReadsBudget("detail");

  return (
    <>
      <InstitutionGallery items={profile.gallery} />
      <InstitutionLocation
        address={profile.address}
        city={profile.city}
        district={profile.district}
        googleMapsUrl={profile.googleMapsUrl}
        googleBusinessMapsUrl={profile.googleBusinessMapsUrl}
        latitude={profile.latitude}
        longitude={profile.longitude}
      />
      <InstitutionRelated institutions={[...related]} />
      <PublicNextSteps
        title="Keşfe devam"
        links={[
          { id: "city", label: `${profile.city} hub`, href: profile.cityHref },
          { id: "type", label: profile.typeLabel, href: profile.typeHref },
          { id: "search", label: "Arama", href: "/search" },
          { id: "cities", label: "Tüm şehirler", href: "/cities" },
        ]}
      />
    </>
  );
}
