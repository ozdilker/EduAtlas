# Sitemap served from a stored file

Status: implemented 2026-12-21.

## Problem

`loadSitemapSnapshot` scans every published institution (about 37,000 reads) whenever its
weekly cache is cold, on a request path, out of a 50,000 daily free quota.

## Design

- Sitemap routes read refs from a Vercel Blob file. A visit costs no Firestore reads.
- A scheduled route (`CRON_SECRET`, daily at 09:00 UTC, after the quota reset) updates the file:
  it reads only institutions with `updatedAt` after the previous run, upserts published ones
  and removes the others. Refs are keyed by institution id.
- Once a month the same route rebuilds the file from a full scan, which also drops hard
  deletes. The full scan stays behind the `SITEMAP_SCAN` billing guard.
- A run that fails or reads nothing keeps the previous file.
- An incremental run reads at most 5,000 changed documents, oldest first; the next run
  continues from there.
- Until the first file exists, the current behaviour stays.
- URLs do not change.

## Cost

Vercel Blob storage (about 10-20 MB) and one daily schedule, inside the Pro plan allowance.
Check current Blob usage before building.
