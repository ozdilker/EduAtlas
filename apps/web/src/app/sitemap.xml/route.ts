import { serializeSitemapIndex } from "@eduatlas/seo";
import { connection } from "next/server";
import {
  loadSitemapDocuments,
  SITEMAP_HTTP_CACHE_CONTROL,
} from "@/server/seo/load-sitemap-snapshot";

export const revalidate = 3600;
/** Cold snapshot rebuild pages ~37k published docs — allow enough time on Pro. */
export const maxDuration = 60;

/**
 * Public sitemap index — Search Console entry point.
 */
export async function GET(): Promise<Response> {
  // Never prerender: a build must not scan the catalog. (`force-dynamic` would also
  // switch off unstable_cache, so every request would rescan.)
  await connection();
  const { snapshot, built } = await loadSitemapDocuments();
  const xml = serializeSitemapIndex(snapshot.siteUrl, built.children);

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": SITEMAP_HTTP_CACHE_CONTROL,
    },
  });
}
