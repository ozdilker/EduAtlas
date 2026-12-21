# Parent reviews v1

Status: approved 2026-12-21, being implemented.

## Rules

- A verified parent writes one review per institution: rating 1-5, text 10-1000 characters.
- Public author name is initials only ("A. Y."), captured at submit time.
- A parent can delete their own review.
- Nothing is public before an admin approves it. This covers reviews and institution replies.
- An institution owner writes at most one reply per published review.
- Reviews behave the same on every plan.

## E-mail

- New review or new reply: alert to the operator.
- On approval, claimed institution: "new review" mail to the owner.
- On approval, unclaimed institution with a stored e-mail: claim invite, at most one per 7 days.
- All mail is fail-open and never blocks moderation.

## Data

- `institution_parent_reviews/{id}` adds `authorInitials`, `replyText`, `replyStatus`,
  `replyAt`. The id is derived from institution and parent, so duplicates cannot be created.
- `institution_review_summaries/{institutionId}`: `count`, `ratingSum`, `lastInviteAt`.
  Recomputed from published reviews on every moderation or deletion. A profile view reads this
  one document and queries reviews only when `count > 0`.

## Surfaces

- Institution page: average, count, latest 5 reviews with replies, form, "Bildir" mail link.
- `/veli`: own reviews with status and delete.
- `/owner/reviews`: published reviews and reply form.
- `/admin/parent-reviews`: review queue and reply queue.
- Privacy and KVKK pages get a review clause.

## Not in v1

Review star markup in JSON-LD.
