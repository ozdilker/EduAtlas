# Featured Premium Box Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Show up to 3 Premium institutions, labelled "Öne çıkan", above city search results.

**Architecture:** A pure domain picker, one bounded repository query per city, a 10-minute cache
in `apps/web`, and an optional block in `SearchResultsPage`. Spec:
`docs/superpowers/specs/2026-12-21-featured-premium-design.md`.

**Tech Stack:** Next.js 16, Firestore Admin SDK, Vitest.

## Global Constraints

- No paid service. Equality filters only; fail open; no private contact data.
- Only `/search` with a city, no text, first page. Regular list unchanged.
- No commit, push or deploy without the owner's approval.

No separate application use case: the loader calls the repository port and then the domain
picker, so a use case would only forward the call.

## Tasks

- [x] **1. Domain picker** — `packages/domain/src/institution/featured.ts` (+ test).
  `pickFeatured<T extends FeaturedCandidate>(candidates, filters, random = Math.random, limit = 3): T[]`,
  where `FeaturedCandidate = { districtId: string; primaryType: string; verified: boolean }` and
  `filters = { districtId?: string; primaryType?: string; verifiedOnly?: boolean }`.
- [x] **2. Repository** — port `listPremiumByCity?(cityId, limit)` in
  `institution-repository.ts`; store method `listPublishedPremiumByCityId?` in the Firestore and
  in-memory stores; repository method; `wrapRead` entry in
  `apps/web/src/server/institutions/repository.ts`. Test in the repository test file.
- [x] **3. Page** — `apps/web/src/server/institutions/load-featured-institutions.ts` (+ test);
  `featuredInstitutions` prop on `SearchResultsPage`; wiring in `app/search/page.tsx`; styles in
  `packages/ui/src/styles/search-results.css`.
- [x] **4. Verify** — tests, `npm run typecheck`, biome on changed files, emulator build.
