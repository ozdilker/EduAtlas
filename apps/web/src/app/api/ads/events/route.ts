import { createHash } from "node:crypto";
import { recordAdEvents } from "@eduatlas/application";
import { getAdRepository, getCachedCampaigns } from "@/server/advertising/repository";

const BOT = /bot|crawl|spider|slurp|preview|lighthouse|headless/i;
/** Per-instance limit; good enough to stop a single client from inflating counts. */
const hits = new Map<string, { minute: number; count: number }>();

function allowed(request: Request): boolean {
  if (BOT.test(request.headers.get("user-agent") ?? "")) return false;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const key = createHash("sha256").update(ip).digest("hex");
  const minute = Math.floor(Date.now() / 60_000);
  const entry = hits.get(key);
  if (!entry || entry.minute !== minute) {
    if (hits.size > 5000) hits.clear();
    hits.set(key, { minute, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= 30;
}

export async function POST(request: Request) {
  try {
    if (allowed(request)) {
      const knownIds = new Set((await getCachedCampaigns()).map((c) => c.id));
      await recordAdEvents(await request.json(), {
        ads: getAdRepository(),
        knownIds,
        now: new Date(),
      });
    }
  } catch {
    // Counting must never surface an error to the visitor.
  }
  return new Response(null, { status: 204 });
}
