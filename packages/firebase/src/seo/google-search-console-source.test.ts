import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createServiceAccountSearchConsoleSource } from "./google-search-console-source";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

describe("service account Search Console source", () => {
  it("signs a read-only JWT, filters institution pages and maps rows", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return url.includes("oauth2")
        ? Response.json({ access_token: "token-1" })
        : Response.json({
            rows: [
              {
                keys: ["https://x/institutions/a"],
                clicks: 2,
                impressions: 10,
                ctr: 0.2,
                position: 3,
              },
            ],
          });
    }) as typeof fetch;
    const source = createServiceAccountSearchConsoleSource({
      email: "bot@p.iam.gserviceaccount.com",
      // Env values often carry literal "\n" sequences.
      privateKey: privateKey.replaceAll("\n", "\\n"),
      siteUrl: "sc-domain:eduatlas.com.tr",
      fetchImpl,
    });
    const query = {
      dimension: "page" as const,
      startDate: "2026-11-01",
      endDate: "2026-11-29",
      rowLimit: 250,
      pageContains: "/institutions/",
    };
    const rows = await source.query(query);
    await source.query(query);

    expect(rows).toEqual([
      { key: "https://x/institutions/a", clicks: 2, impressions: 10, ctr: 0.2, position: 3 },
    ]);
    expect(calls.filter((c) => c.url.includes("oauth2"))).toHaveLength(1);
    const [header, claim, signature] = new URLSearchParams(String(calls[0]?.init.body))
      .get("assertion")!
      .split(".");
    expect(JSON.parse(Buffer.from(claim!, "base64url").toString()).scope).toBe(
      "https://www.googleapis.com/auth/webmasters.readonly",
    );
    expect(
      createVerify("RSA-SHA256")
        .update(`${header}.${claim}`)
        .verify(publicKey, signature!, "base64url"),
    ).toBe(true);
    expect(calls[1]?.url).toContain("sc-domain%3Aeduatlas.com.tr");
    expect(
      JSON.parse(String(calls[1]?.init.body)).dimensionFilterGroups[0].filters[0].expression,
    ).toBe("/institutions/");
  });

  it("reports the status without echoing credentials", async () => {
    const source = createServiceAccountSearchConsoleSource({
      email: "bot@p",
      privateKey,
      siteUrl: "sc-domain:x",
      fetchImpl: (async () => new Response("nope", { status: 403 })) as typeof fetch,
    });
    await expect(
      source.query({ dimension: "query", startDate: "a", endDate: "b", rowLimit: 1 }),
    ).rejects.toThrow("Google token request failed (403).");
  });
});
