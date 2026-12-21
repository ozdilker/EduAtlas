import { NextResponse } from "next/server";
import { runSeoRefresh } from "@/server/seo/refresh-seo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily Search Console refresh (Vercel Schedules). Fails closed: without CRON_SECRET the route
 * refuses every request.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await runSeoRefresh();
  if (!result.ok) console.warn("[seo-refresh]", result.error);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
