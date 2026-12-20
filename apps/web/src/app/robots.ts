import { getServerEnv } from "@eduatlas/config";
import { isRobotsCrawlAllowed, resolveRobotsPolicy, toRobotsMetadataDocument } from "@eduatlas/seo";
import type { MetadataRoute } from "next";
import { getSeoSiteConfig } from "@/lib/seo-site";

export const revalidate = 3600;

/**
 * Crawlers that used up the Firestore read quota without sending visitors (2026-12-19/20).
 * vercel.json denies them as well; keep the two lists in step.
 */
const BLOCKED_CRAWLERS = [
  "GPTBot",
  "meta-webindexer",
  "meta-externalagent",
  "SERankingBacklinksBot",
];

/**
 * Thin adapter: env flag + site config → SEO robots policy → Next `/robots.txt`.
 */
export default function robots(): MetadataRoute.Robots {
  const site = getSeoSiteConfig();
  const allowRobots = isRobotsCrawlAllowed(getServerEnv().EDUATLAS_ALLOW_ROBOTS);
  const document = toRobotsMetadataDocument(resolveRobotsPolicy(allowRobots), {
    siteUrl: site.siteUrl,
  });

  const rules = [
    ...document.rules,
    ...BLOCKED_CRAWLERS.map((userAgent) => ({ userAgent, disallow: "/" })),
  ];

  return {
    rules,
    ...(document.sitemap ? { sitemap: document.sitemap } : {}),
  };
}
