# Media uploads on Vercel Blob

Status: implemented 2026-12-21. Active once a public Blob store is connected to the Vercel project.

## Why

The `eduatlas-dev-media` bucket returns 403 because the Google billing account is closed, so
institution and home page uploads fail.

## Design

- `apps/web/src/server/media/vercel-blob-object-storage.ts` implements the `ObjectStorage` port.
- It is selected when `BLOB_READ_WRITE_TOKEN` or `BLOB_STORE_ID` is set. Otherwise behaviour is
  unchanged.
- JPEG, PNG and WEBP uploads are resized to at most 1600px and re-encoded in the same format.
- Files stored in the old bucket are not migrated; they cannot be read while billing is closed.

## Cost

Blob usage is billed against the Vercel Pro monthly credit, then on demand.
