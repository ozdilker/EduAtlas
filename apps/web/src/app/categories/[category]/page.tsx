import { MetadataEngine, toSchemaListItems } from "@eduatlas/seo";
import { CategoryLandingPage } from "@eduatlas/ui";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { getCategoryLandingView } from "@/server/categories/get-category-landing-view";

type CategoryLandingRouteProps = {
  params: Promise<{
    category: string;
  }>;
};

export async function generateMetadata({ params }: CategoryLandingRouteProps) {
  const { category } = await params;
  const landing = await getCategoryLandingView(category);
  return MetadataEngine.resolve("category", getSeoSiteConfig(), {
    categorySlug: landing?.slug ?? category,
    categoryName: landing?.name,
    description: landing?.description,
  }).metadata;
}

// No generateStaticParams: prerendering would query Firestore on every production build.
export const revalidate = 1800;

export default async function CategoryLandingRoute({ params }: CategoryLandingRouteProps) {
  const { category } = await params;
  const landing = await getCategoryLandingView(category);

  if (!landing) {
    notFound();
  }

  const pageSeo = MetadataEngine.resolve("category", getSeoSiteConfig(), {
    categorySlug: landing.slug,
    categoryName: landing.name,
    description: landing.description,
    items: toSchemaListItems(landing.featuredInstitutions),
  });

  return (
    <>
      <JsonLd data={pageSeo.jsonLd} />
      <CategoryLandingPage categorySlug={landing.slug} category={landing} />
    </>
  );
}
