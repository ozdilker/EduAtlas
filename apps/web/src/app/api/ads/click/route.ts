import { resolveAdClick } from "@eduatlas/application";
import { getAdRepository, getCachedCampaigns } from "@/server/advertising/repository";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const target = await resolveAdClick(url.searchParams.get("c") ?? "", {
    ads: getAdRepository(),
    campaigns: await getCachedCampaigns(),
    now: new Date(),
  }).catch(() => null);
  return Response.redirect(target ?? new URL("/", url), 302);
}
