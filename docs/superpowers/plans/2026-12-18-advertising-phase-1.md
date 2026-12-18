# Advertising Phase 1 (Measure and Show) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show admin-managed banners in three slots and count slot views, ad impressions and clicks.

**Architecture:** An `advertising` slice through `domain`, `application`, `firebase` and `apps/web`. Active campaigns are cached in memory for 5 minutes. The browser reports what was seen in one request; clicks go through a redirect route. No cookies.

**Tech Stack:** Next.js 16, TypeScript strict, Firestore Admin SDK, Vitest, Biome.

Spec: `docs/superpowers/specs/2026-12-17-advertising-design.md`.

## Global Constraints

- Every ad shows the visible label `Reklam`; the slot reserves its height; an empty slot renders nothing visible.
- A verified or premium institution's own profile shows no ad.
- Ads fail closed and silent: errors never break a page.
- A page view adds no per-campaign Firestore read (5-minute cache).
- The click target comes from the stored campaign, never from the query string.
- Banner images are files under `apps/web/public/ads/` (storage returns 403).
- Monthly impression capacity: `40_000`.
- UI copy is Turkish; code and comments are English. `packages/ui` imports no `application` or `firebase`.
- The working tree holds unrelated uncommitted work: stage only your own hunks.
- Production Firestore backs local dev: run tests with in-memory repositories only.
- Tests run with `npx vitest run --pool=threads --maxWorkers=1 --no-isolate <path>`.

**Page-view measurement decision:** the slot beacon counts one "slot view" per slot per page view, even when the slot is empty. This measures sellable inventory without Google Analytics or a consent banner.

---

### Task 1: Domain — campaign and selection

**Files:**
- Create: `packages/domain/src/advertising/ad-campaign.ts`, `packages/domain/src/advertising/ad-campaign.test.ts`, `packages/domain/src/advertising/index.ts`
- Modify: `packages/domain/src/index.ts` (add `export * from "./advertising";`)

**Interfaces — Produces:** `AdSlot`, `AD_SLOTS`, `isAdSlot(value)`, `AD_MONTHLY_CAPACITY`, `AdCampaign`, `createAdCampaign(input)`, `isCampaignServable(c, now)`, `selectCampaign(list, {slot, cityId?, category?, now}, random?)`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { createAdCampaign, isCampaignServable, selectCampaign } from "./ad-campaign";

const now = new Date("2026-12-20T00:00:00.000Z");
const base = {
  id: "ad_1",
  name: "Test",
  slots: ["search_top"] as const,
  imageDesktop: "/ads/a.png",
  alt: "Test reklamı",
  targetUrl: "https://example.com",
  quota: 1000,
  startsAt: "2026-12-01T00:00:00.000Z",
  endsAt: "2026-12-31T00:00:00.000Z",
};

describe("createAdCampaign", () => {
  it("rejects non-https targets and images outside /ads/", () => {
    expect(() => createAdCampaign({ ...base, targetUrl: "javascript:alert(1)" })).toThrow(/https/);
    expect(() => createAdCampaign({ ...base, imageDesktop: "https://x.com/a.png" })).toThrow(/ads/);
    expect(() => createAdCampaign({ ...base, slots: [] })).toThrow(/slot/);
    expect(() => createAdCampaign({ ...base, quota: 0 })).toThrow(/quota/);
  });
});

describe("serving", () => {
  it("stops when paused, expired or out of quota", () => {
    const ok = createAdCampaign(base);
    expect(isCampaignServable(ok, now)).toBe(true);
    expect(isCampaignServable(createAdCampaign({ ...base, active: false }), now)).toBe(false);
    expect(isCampaignServable(createAdCampaign({ ...base, delivered: 1000 }), now)).toBe(false);
    expect(isCampaignServable(ok, new Date("2027-01-02T00:00:00.000Z"))).toBe(false);
  });

  it("applies slot, city and category targeting", () => {
    const c = createAdCampaign({ ...base, cityId: "ankara", category: "dershane" });
    const match = { slot: "search_top", cityId: "ankara", category: "dershane", now } as const;
    expect(selectCampaign([c], match)?.id).toBe("ad_1");
    expect(selectCampaign([c], { ...match, cityId: "izmir" })).toBeNull();
    expect(selectCampaign([c], { ...match, cityId: undefined })).toBeNull();
    expect(selectCampaign([c], { ...match, slot: "list_inline" })).toBeNull();
  });

  it("weights by remaining quota per remaining day", () => {
    const small = createAdCampaign({ ...base, id: "small", quota: 100 });
    const big = createAdCampaign({ ...base, id: "big", quota: 900 });
    const req = { slot: "search_top", now } as const;
    expect(selectCampaign([small, big], req, () => 0.05)?.id).toBe("small");
    expect(selectCampaign([small, big], req, () => 0.5)?.id).toBe("big");
  });
});
```

- [ ] **Step 2: Run** `npx vitest run --pool=threads --maxWorkers=1 --no-isolate packages/domain/src/advertising` — expected FAIL (module not found).

- [ ] **Step 3: Implement** `ad-campaign.ts`

```ts
export const AD_SLOTS = ["search_top", "list_inline", "institution_side"] as const;
export type AdSlot = (typeof AD_SLOTS)[number];
export const AD_MONTHLY_CAPACITY = 40_000;

export function isAdSlot(value: unknown): value is AdSlot {
  return typeof value === "string" && (AD_SLOTS as readonly string[]).includes(value);
}

export type AdCampaign = Readonly<{
  id: string;
  name: string;
  slots: readonly AdSlot[];
  imageDesktop: string;
  imageMobile?: string;
  alt: string;
  targetUrl: string;
  cityId?: string;
  category?: string;
  quota: number;
  delivered: number;
  clicks: number;
  startsAt: string;
  endsAt: string;
  active: boolean;
}>;

export type CreateAdCampaignInput = Omit<AdCampaign, "delivered" | "clicks" | "active"> & {
  delivered?: number;
  clicks?: number;
  active?: boolean;
};

const IMAGE_PATH = /^\/ads\/[a-z0-9._-]+\.(png|jpe?g|webp)$/i;

export function createAdCampaign(input: CreateAdCampaignInput): AdCampaign {
  if (!input.id.trim() || !input.name.trim()) throw new Error("AdCampaign id and name are required.");
  if (input.slots.length === 0 || !input.slots.every(isAdSlot)) {
    throw new Error("AdCampaign needs at least one valid slot.");
  }
  for (const path of [input.imageDesktop, input.imageMobile]) {
    if (path !== undefined && !IMAGE_PATH.test(path)) {
      throw new Error("AdCampaign images must be files under /ads/.");
    }
  }
  if (!input.alt.trim()) throw new Error("AdCampaign alt text is required.");
  if (!/^https:\/\/[^\s]+$/i.test(input.targetUrl)) {
    throw new Error("AdCampaign target must be an https URL.");
  }
  if (!Number.isInteger(input.quota) || input.quota <= 0) {
    throw new Error("AdCampaign quota must be a positive integer.");
  }
  if (!(Date.parse(input.startsAt) < Date.parse(input.endsAt))) {
    throw new Error("AdCampaign end must be after start.");
  }
  return Object.freeze({
    ...input,
    slots: Object.freeze([...input.slots]),
    delivered: input.delivered ?? 0,
    clicks: input.clicks ?? 0,
    active: input.active ?? true,
  });
}

export function isCampaignServable(campaign: AdCampaign, now: Date): boolean {
  const time = now.getTime();
  return (
    campaign.active &&
    campaign.delivered < campaign.quota &&
    time >= Date.parse(campaign.startsAt) &&
    time < Date.parse(campaign.endsAt)
  );
}

export type AdRequest = Readonly<{
  slot: AdSlot;
  cityId?: string | undefined;
  category?: string | undefined;
  now: Date;
}>;

const DAY_MS = 86_400_000;

export function selectCampaign(
  campaigns: readonly AdCampaign[],
  request: AdRequest,
  random: () => number = Math.random,
): AdCampaign | null {
  const eligible = campaigns.filter(
    (c) =>
      isCampaignServable(c, request.now) &&
      c.slots.includes(request.slot) &&
      (!c.cityId || c.cityId === request.cityId) &&
      (!c.category || c.category === request.category),
  );
  const weights = eligible.map((c) => {
    const days = Math.max(1, (Date.parse(c.endsAt) - request.now.getTime()) / DAY_MS);
    return (c.quota - c.delivered) / days;
  });
  let point = random() * weights.reduce((sum, w) => sum + w, 0);
  for (const [index, campaign] of eligible.entries()) {
    point -= weights[index] ?? 0;
    if (point < 0) return campaign;
  }
  return eligible.at(-1) ?? null;
}
```

`index.ts`: `export * from "./ad-campaign";`

- [ ] **Step 4: Run the test** — expected PASS. Then `npm run typecheck -w @eduatlas/domain`.
- [ ] **Step 5: Commit** `feat: ad campaign domain and selection`

---

### Task 2: Application — port and use cases

**Files:**
- Create: `packages/application/src/advertising/{ad-repository.ts,in-memory-ad-repository.ts,advertising.ts,advertising.test.ts,index.ts}`
- Modify: `packages/application/src/index.ts` (add `export * from "./advertising";`), `packages/application/package.json` (`"./advertising": "./src/advertising/index.ts"`)

**Interfaces — Consumes:** Task 1. **Produces:**

```ts
export type AdEvents = Readonly<{
  day: string;                       // yyyy-mm-dd, Europe/Istanbul
  slotViews: readonly AdSlot[];
  impressions: readonly string[];    // campaign ids
}>;
export interface AdRepository {
  listAll(): Promise<readonly AdCampaign[]>;
  save(campaign: AdCampaign): Promise<void>;
  setActive(id: string, active: boolean): Promise<void>;
  recordEvents(events: AdEvents): Promise<void>;
  recordClick(id: string, day: string): Promise<void>;
  slotViews(sinceDay: string): Promise<Readonly<Record<AdSlot, number>>>;
}
createInMemoryAdRepository(seed?: readonly AdCampaign[]): AdRepository
createCampaignWithCapacity(input: CreateAdCampaignInput, deps: { ads: AdRepository; now: Date }): Promise<AdCampaign>
recordAdEvents(raw: unknown, deps: { ads: AdRepository; knownIds: ReadonlySet<string>; now: Date }): Promise<void>
resolveAdClick(id: string, deps: { ads: AdRepository; campaigns: readonly AdCampaign[]; now: Date }): Promise<string | null>
adDayKey(now: Date): string
```

- [ ] **Step 1: Write the failing test** `advertising.test.ts`

```ts
import { createAdCampaign } from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import { adDayKey, createCampaignWithCapacity, recordAdEvents, resolveAdClick } from "./advertising";
import { createInMemoryAdRepository } from "./in-memory-ad-repository";

const now = new Date("2026-12-20T22:30:00.000Z");
const input = {
  id: "ad_1",
  name: "Test",
  slots: ["search_top"] as const,
  imageDesktop: "/ads/a.png",
  alt: "Reklam",
  targetUrl: "https://example.com",
  quota: 30_000,
  startsAt: "2026-12-01T00:00:00.000Z",
  endsAt: "2027-01-01T00:00:00.000Z",
};

describe("advertising", () => {
  it("uses the Istanbul day", () => {
    expect(adDayKey(now)).toBe("2026-12-21");
  });

  it("refuses a campaign beyond monthly capacity", async () => {
    const ads = createInMemoryAdRepository([createAdCampaign(input)]);
    await expect(
      createCampaignWithCapacity({ ...input, id: "ad_2", quota: 10_001 }, { ads, now }),
    ).rejects.toThrow(/kapasite/i);
  });

  it("counts only known campaigns and valid slots, once per request", async () => {
    const ads = createInMemoryAdRepository([createAdCampaign(input)]);
    await recordAdEvents(
      { slotViews: ["search_top", "search_top", "nope"], impressions: ["ad_1", "ad_1", "x"] },
      { ads, knownIds: new Set(["ad_1"]), now },
    );
    expect((await ads.slotViews("2026-12-01")).search_top).toBe(1);
    expect((await ads.listAll())[0]?.delivered).toBe(1);
  });

  it("returns only the stored target for a servable campaign", async () => {
    const ads = createInMemoryAdRepository([createAdCampaign(input)]);
    const campaigns = await ads.listAll();
    expect(await resolveAdClick("ad_1", { ads, campaigns, now })).toBe("https://example.com");
    expect(await resolveAdClick("missing", { ads, campaigns, now })).toBeNull();
    expect((await ads.listAll())[0]?.clicks).toBe(1);
  });
});
```

- [ ] **Step 2: Run** `... packages/application/src/advertising` — expected FAIL.

- [ ] **Step 3: Implement.** `ad-repository.ts` holds the two types above (import types from `@eduatlas/domain`).

`in-memory-ad-repository.ts`:

```ts
import { type AdCampaign, type AdSlot, createAdCampaign } from "@eduatlas/domain";
import type { AdRepository } from "./ad-repository";

export function createInMemoryAdRepository(seed: readonly AdCampaign[] = []): AdRepository {
  const campaigns = new Map(seed.map((c) => [c.id, c]));
  const views: { day: string; slot: AdSlot }[] = [];
  const patch = (id: string, change: Partial<AdCampaign>) => {
    const current = campaigns.get(id);
    if (current) campaigns.set(id, createAdCampaign({ ...current, ...change }));
  };
  return {
    async listAll() {
      return [...campaigns.values()];
    },
    async save(campaign) {
      campaigns.set(campaign.id, campaign);
    },
    async setActive(id, active) {
      patch(id, { active });
    },
    async recordEvents({ day, slotViews, impressions }) {
      for (const slot of slotViews) views.push({ day, slot });
      for (const id of impressions) patch(id, { delivered: (campaigns.get(id)?.delivered ?? 0) + 1 });
    },
    async recordClick(id) {
      patch(id, { clicks: (campaigns.get(id)?.clicks ?? 0) + 1 });
    },
    async slotViews(sinceDay) {
      const totals: Record<AdSlot, number> = { search_top: 0, list_inline: 0, institution_side: 0 };
      for (const view of views) if (view.day >= sinceDay) totals[view.slot] += 1;
      return totals;
    },
  };
}
```

`advertising.ts`:

```ts
import {
  AD_MONTHLY_CAPACITY,
  type AdCampaign,
  type AdSlot,
  type CreateAdCampaignInput,
  createAdCampaign,
  isAdSlot,
  isCampaignServable,
} from "@eduatlas/domain";
import type { AdRepository } from "./ad-repository";

export function adDayKey(now: Date): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

export async function createCampaignWithCapacity(
  input: CreateAdCampaignInput,
  deps: { ads: AdRepository; now: Date },
): Promise<AdCampaign> {
  const campaign = createAdCampaign(input);
  const committed = (await deps.ads.listAll())
    .filter((c) => c.id !== campaign.id && c.active && Date.parse(c.endsAt) > deps.now.getTime())
    .reduce((sum, c) => sum + Math.max(0, c.quota - c.delivered), 0);
  if (committed + campaign.quota > AD_MONTHLY_CAPACITY) {
    throw new Error(
      `Aylık gösterim kapasitesi aşılıyor. Kalan: ${Math.max(0, AD_MONTHLY_CAPACITY - committed)}.`,
    );
  }
  await deps.ads.save(campaign);
  return campaign;
}

export async function recordAdEvents(
  raw: unknown,
  deps: { ads: AdRepository; knownIds: ReadonlySet<string>; now: Date },
): Promise<void> {
  const body = (raw ?? {}) as { slotViews?: unknown; impressions?: unknown };
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, 10) : []);
  const slotViews: AdSlot[] = [...new Set(list(body.slotViews).filter(isAdSlot))];
  const impressions = [
    ...new Set(
      list(body.impressions).filter(
        (id): id is string => typeof id === "string" && deps.knownIds.has(id),
      ),
    ),
  ];
  if (slotViews.length === 0 && impressions.length === 0) return;
  await deps.ads.recordEvents({ day: adDayKey(deps.now), slotViews, impressions });
}

export async function resolveAdClick(
  id: string,
  deps: { ads: AdRepository; campaigns: readonly AdCampaign[]; now: Date },
): Promise<string | null> {
  const campaign = deps.campaigns.find((c) => c.id === id);
  if (!campaign || !isCampaignServable(campaign, deps.now)) return null;
  await deps.ads.recordClick(id, adDayKey(deps.now)).catch(() => undefined);
  return campaign.targetUrl;
}
```

`index.ts` re-exports the three modules.

- [ ] **Step 4: Run the test** — expected PASS; typecheck `@eduatlas/application`.
- [ ] **Step 5: Commit** `feat: advertising use cases`

---

### Task 3: Firestore adapter

**Files:**
- Create: `packages/firebase/src/advertising/{firestore-ad-repository.ts,index.ts}`
- Modify: `packages/firebase/src/server/index.ts` (export `createFirestoreAdRepository`)

**Interfaces — Consumes:** `AdRepository`. **Produces:** `createFirestoreAdRepository(db: Firestore): AdRepository`.

Collections: `ad_campaigns/{id}`, `ad_stats/{campaignId}_{day}` (`campaignId`, `day`, `impressions`, `clicks`), `ad_slot_stats/{slot}_{day}` (`slot`, `day`, `views`). `firestore.rules` already denies client access; the `day` range query needs no composite index.

- [ ] **Step 1: Implement**

```ts
import type { AdRepository } from "@eduatlas/application";
import { type AdCampaign, type AdSlot, createAdCampaign, isAdSlot } from "@eduatlas/domain";
import { FieldValue, type Firestore } from "firebase-admin/firestore";

export function createFirestoreAdRepository(db: Firestore): AdRepository {
  const campaigns = db.collection("ad_campaigns");
  const stats = (id: string, day: string) => db.collection("ad_stats").doc(`${id}_${day}`);
  return {
    async listAll() {
      const snapshot = await campaigns.limit(100).get();
      return snapshot.docs.flatMap((doc) => {
        try {
          return [createAdCampaign({ ...(doc.data() as AdCampaign), id: doc.id })];
        } catch {
          return [];
        }
      });
    },
    async save(campaign) {
      await campaigns.doc(campaign.id).set(JSON.parse(JSON.stringify(campaign)));
    },
    async setActive(id, active) {
      await campaigns.doc(id).update({ active });
    },
    async recordEvents({ day, slotViews, impressions }) {
      const batch = db.batch();
      for (const slot of slotViews) {
        batch.set(
          db.collection("ad_slot_stats").doc(`${slot}_${day}`),
          { slot, day, views: FieldValue.increment(1) },
          { merge: true },
        );
      }
      for (const id of impressions) {
        batch.update(campaigns.doc(id), { delivered: FieldValue.increment(1) });
        batch.set(
          stats(id, day),
          { campaignId: id, day, impressions: FieldValue.increment(1) },
          { merge: true },
        );
      }
      await batch.commit();
    },
    async recordClick(id, day) {
      const batch = db.batch();
      batch.update(campaigns.doc(id), { clicks: FieldValue.increment(1) });
      batch.set(
        stats(id, day),
        { campaignId: id, day, clicks: FieldValue.increment(1) },
        { merge: true },
      );
      await batch.commit();
    },
    async slotViews(sinceDay) {
      const totals: Record<AdSlot, number> = { search_top: 0, list_inline: 0, institution_side: 0 };
      const snapshot = await db.collection("ad_slot_stats").where("day", ">=", sinceDay).get();
      for (const doc of snapshot.docs) {
        const { slot, views } = doc.data();
        if (isAdSlot(slot)) totals[slot] += Number(views) || 0;
      }
      return totals;
    },
  };
}
```

- [ ] **Step 2:** `npm run typecheck -w @eduatlas/firebase` — expected clean.
- [ ] **Step 3: Commit** `feat: firestore ad repository`

---

### Task 4: Web wiring and routes

**Files:**
- Create: `apps/web/src/server/advertising/repository.ts`, `apps/web/src/server/advertising/get-slot-ad.ts`, `apps/web/src/app/api/ads/events/route.ts`, `apps/web/src/app/api/ads/click/route.ts`

**Interfaces — Produces:** `getAdRepository()`, `getCachedCampaigns()`, `getSlotAd(slot, {cityId?, category?}): Promise<AdViewData | null>` where `AdViewData = { id; imageDesktop; imageMobile?; alt }`.

- [ ] **Step 1: Implement** `repository.ts`

```ts
import { type AdRepository, createInMemoryAdRepository } from "@eduatlas/application";
import {
  getFirebaseServerEnv,
  isFirebaseAdminCertConfigured,
  shouldUseFirebaseEmulators,
} from "@eduatlas/config";
import type { AdCampaign } from "@eduatlas/domain";
import { createFirestoreAdRepository, getAdminFirestore } from "@eduatlas/firebase/server";

let repository: AdRepository | undefined;
let cache: { at: number; value: readonly AdCampaign[] } | undefined;
const TTL_MS = 5 * 60_000;

function canUseFirebase(): boolean {
  const env = getFirebaseServerEnv();
  if (!(env.FIREBASE_ADMIN_PROJECT_ID ?? env.NEXT_PUBLIC_FIREBASE_PROJECT_ID)) return false;
  if (shouldUseFirebaseEmulators(env)) return true;
  return isFirebaseAdminCertConfigured(env) || Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
}

export function getAdRepository(): AdRepository {
  repository ??= canUseFirebase()
    ? createFirestoreAdRepository(getAdminFirestore())
    : createInMemoryAdRepository();
  return repository;
}

/** Errors are cached as "no ads" so a quota outage does not add a read to every page view. */
export async function getCachedCampaigns(): Promise<readonly AdCampaign[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const value = await getAdRepository()
    .listAll()
    .catch(() => []);
  cache = { at: Date.now(), value };
  return value;
}

export function clearCampaignCache(): void {
  cache = undefined;
}
```

`get-slot-ad.ts`

```ts
import { type AdSlot, selectCampaign } from "@eduatlas/domain";
import { getCachedCampaigns } from "./repository";

export async function getSlotAd(
  slot: AdSlot,
  target: { cityId?: string | undefined; category?: string | undefined } = {},
) {
  const campaign = selectCampaign(await getCachedCampaigns(), {
    slot,
    ...target,
    now: new Date(),
  });
  if (!campaign) return null;
  return {
    id: campaign.id,
    imageDesktop: campaign.imageDesktop,
    ...(campaign.imageMobile ? { imageMobile: campaign.imageMobile } : {}),
    alt: campaign.alt,
  };
}
```

`events/route.ts`

```ts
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
```

`click/route.ts`

```ts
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
```

- [ ] **Step 2:** `npm run typecheck` — expected clean.
- [ ] **Step 3: Commit** `feat: ad serving and counting routes`

---

### Task 5: Banner component and placement

**Files:**
- Create: `packages/ui/src/advertising/ad-slot.tsx`, `packages/ui/src/styles/advertising.css`, `apps/web/public/ads/.gitkeep`
- Modify: `packages/ui/src/index.ts`, `packages/ui/src/styles/global.css` (`@import "./advertising.css";`), `packages/ui/src/search-results/search-results-grid.tsx`, `packages/ui/src/search-results/search-results-page.tsx`, `apps/web/src/app/search/page.tsx`, `apps/web/src/app/cities/[city]/page.tsx`, `apps/web/src/app/institutions/[slug]/page.tsx`

**Interfaces — Produces:** `<AdSlot slot={"search_top"} ad={AdViewData | null} />`.

- [ ] **Step 1: Implement** `ad-slot.tsx`

```tsx
"use client";

import { useEffect, useRef } from "react";

export type AdViewData = {
  id: string;
  imageDesktop: string;
  imageMobile?: string;
  alt: string;
};

export type AdSlotName = "search_top" | "list_inline" | "institution_side";

function send(body: { slotViews?: string[]; impressions?: string[] }) {
  navigator.sendBeacon?.("/api/ads/events", JSON.stringify(body));
}

/** Counts the slot view on mount and the impression after 1s at 50% visibility. */
export function AdSlot({ slot, ad }: { slot: AdSlotName; ad: AdViewData | null }) {
  const ref = useRef<HTMLElement>(null);
  const adId = ad?.id;

  useEffect(() => {
    send({ slotViews: [slot] });
  }, [slot]);

  useEffect(() => {
    const node = ref.current;
    if (!node || !adId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        clearTimeout(timer);
        if (!entry?.isIntersecting) return;
        timer = setTimeout(() => {
          send({ impressions: [adId] });
          observer.disconnect();
        }, 1000);
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [adId]);

  if (!ad) return null;

  return (
    <aside ref={ref} className={`ea-ad ea-ad--${slot}`} aria-label="Reklam">
      <span className="ea-ad__label">Reklam</span>
      <a href={`/api/ads/click?c=${encodeURIComponent(ad.id)}`} rel="sponsored nofollow noopener" target="_blank">
        <picture>
          {ad.imageMobile ? <source media="(max-width: 640px)" srcSet={ad.imageMobile} /> : null}
          <img src={ad.imageDesktop} alt={ad.alt} loading="lazy" />
        </picture>
      </a>
    </aside>
  );
}
```

`advertising.css`

```css
.ea-ad { display: flex; flex-direction: column; align-items: center; gap: 4px; margin: 16px auto; }
.ea-ad__label { font-size: 0.75rem; color: var(--ea-color-neutral-900); opacity: 0.65; }
.ea-ad img { display: block; max-width: 100%; height: auto; }
.ea-ad--search_top a { aspect-ratio: 970 / 90; width: min(100%, 970px); }
.ea-ad--list_inline a { aspect-ratio: 728 / 90; width: min(100%, 728px); }
.ea-ad--institution_side a { aspect-ratio: 300 / 250; width: min(100%, 300px); }
.ea-ad a img { width: 100%; }
@media (max-width: 640px) {
  .ea-ad--search_top a, .ea-ad--list_inline a { aspect-ratio: 320 / 100; }
}
```

In `packages/ui/src/index.ts` add `export { AdSlot, type AdSlotName, type AdViewData } from "./advertising/ad-slot";`.

- [ ] **Step 2: Grid and results page.** Add `inlineAd?: ReactNode` to `SearchResultsGridProps`; replace the map body with:

```tsx
{institutions.map((institution, index) => (
  <Fragment key={institution.id}>
    <li className="ea-search-results__grid-item">
      <InstitutionCard data={institution} layout="horizontal" actions={{ showFavorite: true, showCta: true }} />
    </li>
    {inlineAd && index === Math.min(4, institutions.length - 1) ? (
      <li className="ea-search-results__grid-item">{inlineAd}</li>
    ) : null}
  </Fragment>
))}
```

In `SearchResultsPage` add `topAd?: ReactNode; inlineAd?: ReactNode;`, render `{topAd}` directly before `<SearchResultsSummary …/>` and pass `inlineAd={inlineAd}` to the grid.

- [ ] **Step 3: Pages.** `search/page.tsx`:

```tsx
const adTarget = { cityId: firstParam(params.city) || undefined, category: firstParam(params.type) || undefined };
const [topAd, inlineAd] = await Promise.all([
  getSlotAd("search_top", adTarget),
  getSlotAd("list_inline", adTarget),
]);
// props on <SearchResultsPage>:
topAd={<AdSlot slot="search_top" ad={topAd} />}
inlineAd={<AdSlot slot="list_inline" ad={inlineAd} />}
```

When `AdSlot` has no ad it renders `null`, so the grid adds an empty `<li>`: give it `:empty { display: none; }` in `advertising.css` (`.ea-search-results__grid-item:empty { display: none; }`).

`cities/[city]/page.tsx`: `const topAd = await getSlotAd("search_top", { cityId: landing.slug });` and render `<AdSlot slot="search_top" ad={topAd} />` above `<CityLandingPage>`. City ids equal city slugs in this codebase (`cityId: "ankara"`).

`institutions/[slug]/page.tsx`: ads only on unclaimed, non-premium profiles:

```tsx
const showAd =
  institution.verification !== InstitutionVerification.Verified && !institution.isPremium;
const sideAd = showAd
  ? await getSlotAd("institution_side", {
      cityId: institution.location.cityId,
      category: getInstitutionTypeSlug(institution.primaryType),
    })
  : null;
// inside .ea-profile-page__main, after <InstitutionQuickInfo …/>:
{showAd ? <AdSlot slot="institution_side" ad={sideAd} /> : null}
```

This file has unrelated uncommitted changes: stage only these hunks.

- [ ] **Step 4:** `npm run typecheck` and `npx biome check` on the touched files — expected clean.
- [ ] **Step 5: Commit** `feat: ad slots on search, city and institution pages`

---

### Task 6: Admin page

**Files:**
- Create: `apps/web/src/app/admin/ads/page.tsx`, `apps/web/src/server/admin/ad-campaign-action.ts`
- Modify: `packages/ui/src/admin/admin-nav.ts` (add `{ id: "ads", label: "Reklamlar", href: "/admin/ads" }` after `billing`)

- [ ] **Step 1: Actions**

```ts
"use server";

import { createCampaignWithCapacity } from "@eduatlas/application";
import { AD_SLOTS } from "@eduatlas/domain";
import { redirect } from "next/navigation";
import { clearCampaignCache, getAdRepository } from "@/server/advertising/repository";
import { requireAdminSession } from "@/server/auth/current-session";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function createAdCampaignAction(formData: FormData): Promise<void> {
  await requireAdminSession();
  const imageMobile = text(formData, "imageMobile");
  const cityId = text(formData, "cityId");
  const category = text(formData, "category");
  let notice = "Kampanya kaydedildi.";
  try {
    await createCampaignWithCapacity(
      {
        id: `ad_${Date.now().toString(36)}`,
        name: text(formData, "name"),
        slots: AD_SLOTS.filter((slot) => formData.get(slot) === "1"),
        imageDesktop: text(formData, "imageDesktop"),
        ...(imageMobile ? { imageMobile } : {}),
        alt: text(formData, "alt"),
        targetUrl: text(formData, "targetUrl"),
        ...(cityId ? { cityId } : {}),
        ...(category ? { category } : {}),
        quota: Number(text(formData, "quota")),
        startsAt: new Date(`${text(formData, "startsAt")}T00:00:00+03:00`).toISOString(),
        endsAt: new Date(`${text(formData, "endsAt")}T23:59:59+03:00`).toISOString(),
      },
      { ads: getAdRepository(), now: new Date() },
    );
    clearCampaignCache();
  } catch (error) {
    notice = error instanceof Error ? error.message : "Kampanya kaydedilemedi.";
  }
  redirect(`/admin/ads?notice=${encodeURIComponent(notice)}`);
}

export async function toggleAdCampaignAction(formData: FormData): Promise<void> {
  await requireAdminSession();
  await getAdRepository().setActive(text(formData, "id"), formData.get("active") === "1");
  clearCampaignCache();
  redirect("/admin/ads");
}
```

An empty date makes `toISOString()` throw inside the `try`, which shows as a notice.

- [ ] **Step 2: Page** — `export const dynamic = "force-dynamic"`, `await requireAdminSession()`, then render a heading "Reklamlar", the notice, the last-30-days slot views from `getAdRepository().slotViews(adDayKey(new Date(Date.now() - 30 * 86_400_000)))`, a table of campaigns (name, slots, targeting, dates, `delivered / quota`, clicks, click rate, pause/resume form) and the create form with the field names used in Step 1. Reuse the admin form classes found in `packages/ui/src/admin/admin-billing-page.tsx`; add no new visual style.
- [ ] **Step 3:** `npm run typecheck`; start `npm run dev` only against emulators (`NEXT_PUBLIC_FIREBASE_USE_EMULATORS=true`) and create one campaign with a test image.
- [ ] **Step 4: Commit** `feat: admin ad campaigns page`

---

### Task 7: Verify and release

- [ ] Run `npx vitest run --pool=threads --maxWorkers=1 --no-isolate packages/domain/src/advertising packages/application/src/advertising`, `npm run typecheck`, `npm run build`.
- [ ] Check Vercel Pro function-invocation allowance against about 2 extra requests per page view and tell the owner before releasing.
- [ ] Ask the owner before pushing to `main` (that deploys production).
- [ ] After release: confirm `ad_slot_stats` receives writes and `/admin/ads` shows slot views. After two weeks, use them to set the real capacity and package prices.
