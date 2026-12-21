# Advertising on EduAtlas — design

Date: 2026-12-17
Status: phase 1 live. Phase 2 design (bottom of this file) waiting for owner approval.

## Goal

Earn recurring revenue from display ads, sold mainly to institutions, to offset running costs.
Unsold space is filled by AdSense later.

## Context

- Search Console (owner's screenshot, period assumed to be the last 28 days): 12.3k clicks,
  1.28M impressions, both growing more than 100%.
- No page-view analytics exists. Monthly page views are assumed to be about 20k (15k–30k).
- Estimated monthly revenue at this traffic: AdSense 300–2,500 TRY, direct sales 4,000–6,000 TRY
  when sold out. These are assumptions, not measurements.

## Out of scope

- Self-serve purchase by companies that are not institutions (they contact the owner).
- Paid boosting of search results (`sponsoredListing`, `cityShowcase`, `categoryShowcase`).
- Click-based or auction pricing.

## Ad slots

| Slot key | Page | Size (desktop / mobile) |
|---|---|---|
| `search_top` | search and city/category lists, above results | 970×90 / 320×100 |
| `list_inline` | lists, after the 5th result | 728×90 / 320×100 |
| `institution_side` | institution profile sidebar (inline on mobile) | 300×250 |

Rules:

- Every ad carries a visible "Reklam" label.
- The slot reserves its height, so loading causes no layout shift.
- A claimed or premium institution's own profile never shows another institution's ad.
- An empty slot renders nothing until AdSense is enabled.
- The design follows `DESIGN-SYSTEM.md`. No new visual style is introduced.

## Packages

Admin-editable documents in `ad_packages`, in the style of `billing_plans`. Prices exclude VAT.
Each runs for 30 days.

| Package | Impressions | Targeting | Slots | Price |
|---|---|---|---|---|
| Başlangıç | 5,000 | none | `list_inline` | 750 TRY |
| Standart | 10,000 | city | `list_inline`, `institution_side` | 1,400 TRY |
| Öne Çıkan | 20,000 | city and category | all | 2,500 TRY |

Prices are a proposal to be tested. No public rate card for education-specific impression
packages was found.

**Capacity.** The admin sets a monthly impression capacity (start: 40,000). A new campaign cannot
be activated if the remaining quotas of active campaigns plus its own exceed the capacity. A
narrowly targeted package must also be checked against the traffic of its city before sale;
until page views are measured, the owner checks this by hand.

**Delivery.** A campaign ends after 30 days or when its quota is used. If it under-delivers, it
is extended by up to 30 days at no charge.

## Data model

Follows the existing layering (`domain` → `application` → `firebase` → `apps/web`), slice name
`advertising`.

- `ad_packages`: code, name, impressions, days, targeting level, slot keys, price, active.
- `ad_campaigns`: institution id (optional for admin-made ones), package code, price snapshot,
  image path per size, target URL, city id, category, status, review note, starts/ends,
  delivered impressions, clicks.
- `ad_stats/{campaignId}_{yyyy-mm-dd}`: impressions, clicks.
- `ad_orders/{merchantOid}`: campaign id, amount in kurus, status.

Status: `draft → pending_review → approved (awaiting payment) → active → completed`, or
`rejected`. Review happens **before** payment, so a rejected creative needs no refund.

## Serving and counting

- Active campaigns are read once and cached (TTL 5 minutes). A page view adds no per-campaign
  Firestore read.
- Selection: filter by slot and targeting, then weight by remaining quota divided by remaining
  days.
- An impression counts when at least half of the ad is visible for one second. The browser sends
  one request per page covering all seen ads.
- A click goes through `/api/ads/click?c=<id>`, which counts and redirects to the stored URL. The
  URL is never taken from the query string.
- Counters use `FieldValue.increment`. At 40k impressions a month this is about 1.3k writes a
  day, inside the free 20k, but it shares that budget with the rest of the site.
- Bots are excluded by user agent, and requests are rate limited by hashed IP.
- Ads fail closed and silent: any error renders an empty slot and never breaks the page.

## Purchase flow

1. Owner panel `/owner/ads`: pick a package, upload images, enter the target URL, submit.
2. Admin `/admin/ads` approves or rejects with a note. The owner is e-mailed.
3. Owner pays with PayTR.
4. The existing callback verifies the HMAC and routes by `merchantOid` prefix (`ad…`) to ad
   fulfilment, idempotently, in a transaction. `createPaymentOrder` accepts only `pro` and
   `premium`, so ad orders are a separate type.
5. The campaign becomes active. The owner sees impressions, clicks and remaining quota.

Public page `/reklam` describes the packages and how to get in touch.

## Privacy, legal and tax

- Own banners set no cookies and store no personal data.
- AdSense does set advertising cookies: it needs a consent banner and updates to `/cookies`,
  `/privacy` and `/kvkk` before it is switched on.
- Invoices and tax treatment: ask the accountant before the first sale.
- Terms for advertisers (allowed content, under-delivery, cancellation) are needed before the
  first sale.

## Blockers and costs

- **Image storage returns 403** because Google billing is closed. Phase 1 works around it with
  images committed under `apps/web/public/ads/`. Phase 2 needs working storage; the cost of any
  option is told to the owner before it is chosen.
- Counting adds server requests on Vercel. Whether the Pro allowance covers them must be checked
  before phase 1 ships.
- The Google billing debt might affect AdSense approval. This is unverified.

## Phases

1. **Measure and show.** Page-view measurement, slots, campaigns created by the admin (images in
   the repository), impression and click counting, admin report. The owner sells by hand and is
   paid outside the site.
2. **Self-serve.** Packages, `/owner/ads`, review, PayTR, `/reklam`.
3. **AdSense** in unsold slots, with consent.

## Testing

Unit tests with in-memory repositories: status transitions, targeting and selection, capacity
check, quota and date expiry, idempotent fulfilment, bad HMAC, click redirect only to the stored
URL, and owner access limited to their own campaigns.

## Open questions

- Package prices and the starting capacity.
- Which measurement tool: Google Analytics (free) or an own page counter.

## Phase 2: self-serve sale (2026-12-21)

Decided by the owner: packages are sold by duration, payment is PayTR in the owner panel.
This replaces the impression packages above.

| Package | 30 days, targeting | Slots | Price + VAT |
|---|---|---|---|
| Başlangıç | none | `list_inline` | 750 TRY |
| Standart | one city | `list_inline`, `institution_side` | 1,400 TRY |
| Öne Çıkan | city and category | all, including `home` | 2,500 TRY |

No impression promise. Each slot holds at most 4 running campaigns per city (`home`: 3 in
total); a sale that would exceed this is refused before payment. Campaigns in one slot share
views equally. The owner sees impressions and clicks.

Flow: `/owner/ads` (package, images, target URL) → admin approves or rejects in `/admin/ads`,
owner is e-mailed → owner pays with PayTR → the callback activates the campaign for 30 days.
Only claimed institutions can buy. `/reklam` describes the packages and the content rules.

Technical points:
- Images go to Vercel Blob; the `/ads/` path rule of phase 1 is widened to Blob URLs.
- Ad orders are their own type (`ad_orders`, merchant id prefix `AD`); plan orders are untouched.
- Activation is transactional and idempotent. A pending order holds its slot for one hour.
- Phase 1 hand-made campaigns keep working.
- Cost: Blob storage for banners (cents), PayTR commission per sale, ad counter writes inside
  the free 20k a day.

Before the first sale (owner): accountant on invoicing, approve the advertiser terms, one PayTR
test-mode payment.

