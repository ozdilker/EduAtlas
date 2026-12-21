import type { SitemapInstitutionRef } from "./types";

/** How often the whole catalog is read again; catches hard deletes and missed writes. */
export const SITEMAP_FULL_SCAN_INTERVAL_MS = 30 * 86_400_000;
/** Most changed documents one incremental run reads; the rest follows on the next run. */
export const SITEMAP_CHANGES_PER_RUN = 5_000;
/** Re-read window, so a write that lands while a run is in progress is not lost. */
const SYNC_OVERLAP_MS = 5 * 60_000;

export type SitemapRefFile = Readonly<{
  readonly version: 1;
  /** Changes up to this moment are in `refs`. */
  readonly syncedThrough: string;
  readonly fullScanAt: string;
  /** Keyed by institution id, so a slug change replaces the old address. */
  readonly refs: Readonly<Record<string, SitemapInstitutionRef>>;
}>;

export type SitemapChange = Readonly<{
  readonly id: string;
  readonly updatedAt: string;
  /** Null when the institution must no longer be listed. */
  readonly ref: SitemapInstitutionRef | null;
}>;

export type SitemapRefSource = Readonly<{
  readonly readAll: () => Promise<readonly SitemapChange[]>;
  /** Changes at or after `since`, oldest first. */
  readonly readChanged: (since: string, limit: number) => Promise<readonly SitemapChange[]>;
}>;

export type RefreshSitemapRefFileResult = Readonly<{
  readonly mode: "full" | "incremental" | "skipped";
  /** Null when the stored file must be left as it is. */
  readonly file: SitemapRefFile | null;
  readonly read: number;
}>;

export async function refreshSitemapRefFile(
  input: Readonly<{
    previous: SitemapRefFile | null;
    now: string;
    fullScanAllowed: boolean;
    forceFull?: boolean;
  }>,
  source: SitemapRefSource,
): Promise<RefreshSitemapRefFileResult> {
  const { previous, now } = input;
  const due =
    !previous ||
    input.forceFull === true ||
    Date.parse(now) - Date.parse(previous.fullScanAt) >= SITEMAP_FULL_SCAN_INTERVAL_MS;
  const syncedThrough = new Date(Date.parse(now) - SYNC_OVERLAP_MS).toISOString();

  if (due && input.fullScanAllowed) {
    const all = await source.readAll();
    const refs: Record<string, SitemapInstitutionRef> = {};
    for (const change of all) {
      if (change.ref) refs[change.id] = change.ref;
    }
    // An empty catalog is a failed read, never a real state.
    if (Object.keys(refs).length === 0) return { mode: "skipped", file: null, read: all.length };
    return {
      mode: "full",
      file: { version: 1, syncedThrough, fullScanAt: now, refs },
      read: all.length,
    };
  }

  if (!previous) return { mode: "skipped", file: null, read: 0 };

  const changes = await source.readChanged(previous.syncedThrough, SITEMAP_CHANGES_PER_RUN);
  const refs: Record<string, SitemapInstitutionRef> = { ...previous.refs };
  for (const change of changes) {
    if (change.ref) refs[change.id] = change.ref;
    else delete refs[change.id];
  }
  const truncated = changes.length >= SITEMAP_CHANGES_PER_RUN;
  const lastRead = changes.at(-1)?.updatedAt;
  // A full page that all carries one timestamp cannot be paged past: scan everything next time.
  const stuck = truncated && lastRead === previous.syncedThrough;
  return {
    mode: "incremental",
    file: {
      version: 1,
      syncedThrough: truncated ? (lastRead ?? syncedThrough) : syncedThrough,
      fullScanAt: stuck ? new Date(0).toISOString() : previous.fullScanAt,
      refs,
    },
    read: changes.length,
  };
}
