import { createSign } from "node:crypto";
import type { SearchConsoleSource } from "@eduatlas/application/seo";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function createServiceAccountSearchConsoleSource(options: {
  email: string;
  privateKey: string;
  siteUrl: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): SearchConsoleSource {
  const fetchImpl = options.fetchImpl ?? fetch;
  const privateKey = options.privateKey.replace(/\\n/g, "\n");
  let tokenPromise: Promise<string> | undefined;

  async function requestToken(): Promise<string> {
    const iat = Math.floor((options.now?.() ?? Date.now()) / 1000);
    const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
      iss: options.email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat,
      exp: iat + 3600,
    })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(privateKey, "base64url");
    const response = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${unsigned}.${signature}`,
      }).toString(),
    });
    if (!response.ok) throw new Error(`Google token request failed (${response.status}).`);
    const body = (await response.json()) as { access_token?: string };
    if (!body.access_token) throw new Error("Google token response had no access token.");
    return body.access_token;
  }

  return {
    async query(input) {
      tokenPromise ??= requestToken();
      const token = await tokenPromise;
      const response = await fetchImpl(
        `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(options.siteUrl)}/searchAnalytics/query`,
        {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({
            startDate: input.startDate,
            endDate: input.endDate,
            dimensions: input.dimension === "total" ? [] : [input.dimension],
            rowLimit: input.rowLimit,
            dataState: "final",
            ...(input.pageContains
              ? {
                  dimensionFilterGroups: [
                    {
                      filters: [
                        { dimension: "page", operator: "contains", expression: input.pageContains },
                      ],
                    },
                  ],
                }
              : {}),
          }),
        },
      );
      if (!response.ok) throw new Error(`Search Console query failed (${response.status}).`);
      const body = (await response.json()) as {
        rows?: {
          keys?: string[];
          clicks?: number;
          impressions?: number;
          ctr?: number;
          position?: number;
        }[];
      };
      return (body.rows ?? [])
        .map((row) => ({
          key: row.keys?.[0] ?? (input.dimension === "total" ? "total" : ""),
          clicks: row.clicks ?? 0,
          impressions: row.impressions ?? 0,
          ctr: row.ctr ?? 0,
          position: row.position ?? 0,
        }))
        .filter((row) => row.key);
    },
  };
}
