import { listPublishedParentReviews } from "@eduatlas/application";
import {
  canAccessParentPortal,
  DEFAULT_ORGANIZATION_CONTACT_EMAIL,
  getInstitutionTypeSlug,
  InstitutionVerification,
  institutionIdAsString,
  parentReviewIdAsString,
} from "@eduatlas/domain";
import {
  assertFirestoreReadsBudget,
  runWithFirestoreCounters,
} from "@eduatlas/firebase/monitoring";
import { resolveGeoLabels } from "@eduatlas/firebase/server";
import { MetadataEngine, toInstitutionSchemaFields } from "@eduatlas/seo";
import type { InstitutionCardViewData, InstitutionProfileViewData } from "@eduatlas/ui";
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
  InstitutionJobPostings,
  InstitutionLocation,
  InstitutionParentReviews,
  InstitutionPrograms,
  InstitutionQuickInfo,
  InstitutionRelated,
  InstitutionTrustStrip,
  InstitutionWorkingHours,
  PublicNextSteps,
} from "@eduatlas/ui";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { InstitutionViewTracker } from "@/lib/analytics/institution-view-tracker";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getSlotAd } from "@/server/advertising/get-slot-ad";
import { getCurrentSession } from "@/server/auth/current-session";
import { submitInstitutionClaimAction } from "@/server/claims/submit-institution-claim-action";
import { getPublicInstitutionProfileAboveFoldBySlug } from "@/server/institutions/get-public-institution-profile";
import { listPublicJobPostings } from "@/server/jobs/access";
import { submitJobApplicationAction } from "@/server/jobs/apply-action";
import { loadCachedRelatedInstitutions } from "@/server/institutions/load-cached-related-institutions";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { getInstitutionTypeLabel } from "@/server/institutions/to-profile-view";
import { hasInstitutionContactUnlock } from "@/server/leads/contact-unlock-cookie";
import { submitInstitutionLeadAction } from "@/server/leads/submit-institution-lead-action";
import { formatReviewDate } from "@/server/parent-reviews/format-review-date";
import { getParentReviewRepository } from "@/server/parent-reviews/repository";
import { submitParentReviewAction } from "@/server/parent-reviews/submit-parent-review-action";
import { InstitutionProfileSidebarLeadDialog } from "./institution-profile-sidebar-lead-dialog";

type InstitutionProfileRouteProps = {
  params: Promise<{
    slug: string;
  }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: InstitutionProfileRouteProps) {
  const { slug } = await params;
  // Metadata/JSON-LD never include private contact — always load locked view.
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

export default async function InstitutionProfileRoute({ params }: InstitutionProfileRouteProps) {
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

              {/* Only claimed institutions can post, so other pages cost no extra read. */}
              {institution.verification === InstitutionVerification.Verified ? (
                <Suspense fallback={null}>
                  <InstitutionJobPostingsBlock
                    institutionId={institutionIdAsString(institution.id)}
                  />
                </Suspense>
              ) : null}

              <Suspense fallback={null}>
                <InstitutionParentReviewsBlock
                  institutionId={institutionIdAsString(institution.id)}
                  institutionSlug={institution.slug}
                />
              </Suspense>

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

async function InstitutionJobPostingsBlock({ institutionId }: { institutionId: string }) {
  // Fail-open: a quota error must not take the profile page down.
  const postings = await listPublicJobPostings(institutionId).catch(() => []);
  return (
    <InstitutionJobPostings
      institutionId={institutionId}
      postings={postings.map(({ id, title, description }) => ({ id, title, description }))}
      action={submitJobApplicationAction}
    />
  );
}

async function InstitutionParentReviewsBlock({
  institutionId,
  institutionSlug,
}: {
  institutionId: string;
  institutionSlug: string;
}) {
  const session = await getCurrentSession();
  // Fail-open: a quota error must not take the profile page down.
  const published = await getParentReviewRepository()
    .then((parentReviewRepository) =>
      listPublishedParentReviews({ institutionId, limit: 5 }, { parentReviewRepository }),
    )
    .catch(() => ({ reviews: [], publishedCount: 0, averageRating: null }));
  const isParentAuthenticated = Boolean(session && canAccessParentPortal(session.user.role));
  const profilePath = `/institutions/${institutionSlug}`;

  return (
    <InstitutionParentReviews
      institutionId={institutionId}
      averageRating={published.averageRating}
      publishedCount={published.publishedCount}
      reviews={published.reviews.map((review) => ({
        id: parentReviewIdAsString(review.id),
        rating: review.rating,
        reviewText: review.reviewText,
        createdAtLabel: formatReviewDate(review.createdAt),
        authorInitials: review.authorInitials,
        ...(review.replyText && review.replyStatus === "published"
          ? { replyText: review.replyText }
          : {}),
        reportHref: `mailto:${DEFAULT_ORGANIZATION_CONTACT_EMAIL}?subject=${encodeURIComponent(
          `Yorum bildirimi: ${parentReviewIdAsString(review.id)}`,
        )}`,
      }))}
      isParentAuthenticated={isParentAuthenticated}
      loginHref={`/veli/giris?next=${encodeURIComponent(profilePath)}`}
      submitAction={submitParentReviewAction}
    />
  );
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
