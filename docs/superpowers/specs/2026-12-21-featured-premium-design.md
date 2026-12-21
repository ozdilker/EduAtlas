# Featured Premium box on search

**Date:** 2026-12-21
**Status:** Approved in chat by the owner; implemented 2026-12-21, not yet released.

## Why

Premium is sold through PayTR and the owner panel promises better visibility, but city,
district and type listings are ordered by `qualityScore` only. Premium gets a small boost in
name search and nothing else.

## Behaviour

- **Page:** `/search`, only when a city is selected, the search text is empty, and it is the
  first page (no cursor).
- **Who:** published institutions with `isPremium === true`. Expiry is already handled by the
  `expire-premiums` schedule, which clears the flag.
- **Match:** same city, plus district and type when selected. No match means no box. Never
  fill from another city, district or type.
- **Count:** at most 3. With more than 3 matches, pick 3 at random on each render.
- **Label:** the box and its cards are marked "Öne çıkan", because this is paid placement.
- **Regular list:** unchanged. A featured institution also stays in its normal position, so
  ordering, counts and cursor paging are not touched.

## Design

| Layer | Change |
|---|---|
| `domain` | Pure function `pickFeatured(candidates, filters, random, limit = 3)`: filters by district and type, returns up to `limit` in random order. |
| `application` | `InstitutionRepository.listPremiumByCity?(cityId, limit)` port and a use case that applies `pickFeatured`. |
| `firebase` | Query `cityId ==`, `lifecycleStatus == published`, `isPremium == true`, limit 30. In-memory implementation for tests. |
| `apps/web` | Cached loader (`unstable_cache`, 10 minutes, per city, plain card objects only) and wiring in `app/search/page.tsx`. |
| `ui` | Featured block above the results list, using existing search card styles and design tokens. |

## Cost and safety

- No paid service.
- One bounded query per city per 10 minutes; an empty result costs one read.
- Equality filters only, so no new composite index is expected. Confirm against the emulator
  or one production read before release.
- Fail-open: if the query fails (for example on quota), the box is hidden and search works.
- Cards use the same locked view as other cards; no private contact data.
- A newly bought or expired Premium can take up to 10 minutes to show.

## Tests

- `pickFeatured`: district and type filtering, limit, fewer than 3, none, injected random.
- Use case with the in-memory repository: non-published and non-Premium excluded.
- Page wiring: no box with search text, without a city, or with a cursor; repository error
  hides the box.

## Out of scope

- `/institutions`, city and category landing pages, home page.
- Impression and click reports for Premium institutions.
- Changes to name-search scoring or list ordering.
