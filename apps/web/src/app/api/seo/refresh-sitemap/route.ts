import { NextResponse } from "next/server";
import { isVercelBlobConfigured } from "@/server/media/vercel-blob-object-storage";
import { refreshSitemapRefs } from "@/server/seo/refresh-sitemap-refs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Daily (Vercel Cron): updates the stored sitemap file. `?full=1` reads the whole catalog.
 * Fails closed: without CRON_SECRET the route refuses every request.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!isVercelBlobConfigured()) {
    return NextResponse.json({ error: "blob store not connected" }, { status: 503 });
  }
  const result = await refreshSitemapRefs({
    forceFull: new URL(request.url).searchParams.get("full") === "1",
  });
  console.log(JSON.stringify({ event: "sitemap_refs_refreshed", ...result }));
  return NextResponse.json(result);
}
