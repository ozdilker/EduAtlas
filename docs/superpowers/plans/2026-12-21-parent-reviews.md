# Parent reviews v1: implementation plan

Spec: `../specs/2026-12-21-parent-reviews-design.md`. Executed inline; builds on the
uncommitted review slice already in the tree.

1. Domain and use cases, test first: initials, reply fields, deterministic id, summary
   recompute, delete own, reply, reply moderation.
2. Firestore and in-memory repository. Queries use single-field indexes only (filter and sort
   in memory, bounded), so no index or rules deployment is needed.
3. Mail: operator alerts, owner "new review" mail, weekly-limited invite for unclaimed
   institutions. All fail-open.
4. Surfaces: institution page, `/veli`, `/owner/reviews`, `/admin/parent-reviews`, privacy and
   KVKK clauses.
5. Verify: vitest, typecheck, biome on touched files, emulator build, browser check.

Release is a separate, owner-approved step. Stage only review hunks; the tree holds unrelated
work.
