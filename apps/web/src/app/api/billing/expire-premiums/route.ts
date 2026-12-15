import { expireLapsedSubscriptions } from "@eduatlas/application";
import { NextResponse } from "next/server";
import { getSubscriptionExpiryRepository } from "@/server/billing/repository";

export const dynamic = "force-dynamic";

/**
 * Daily sweep (Vercel Cron): closes subscriptions whose paid period ended and clears the Premium
 * badge. Fails closed: without CRON_SECRET the route refuses every request.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const subscriptions = getSubscriptionExpiryRepository();
  if (!subscriptions) {
    return NextResponse.json({ error: "backend unavailable" }, { status: 503 });
  }
  const result = await expireLapsedSubscriptions({ subscriptions });
  return NextResponse.json({
    checked: result.checked,
    expired: result.expired.length,
    failed: result.failed,
  });
}
