import { describe, expect, it, vi } from "vitest";
import {
  refreshSitemapRefFile,
  SITEMAP_CHANGES_PER_RUN,
  type SitemapChange,
  type SitemapRefFile,
} from "./ref-file";

const ref = (slug: string) => ({
  slug,
  updatedAt: "2026-12-01T00:00:00.000Z",
  citySlug: "istanbul",
  districtSlug: "avcilar",
  typeSlug: "lise",
});
const change = (id: string, slug: string | null, updatedAt = "2026-12-21T08:00:00.000Z") => ({
  id,
  updatedAt,
  ref: slug ? ref(slug) : null,
});
const previous: SitemapRefFile = {
  version: 1,
  syncedThrough: "2026-12-20T09:00:00.000Z",
  fullScanAt: "2026-12-01T09:00:00.000Z",
  refs: { a: ref("a"), b: ref("b") },
};
const now = "2026-12-21T09:00:00.000Z";
const source = (all: SitemapChange[], changed: SitemapChange[] = []) => ({
  readAll: vi.fn(async () => all),
  readChanged: vi.fn(async () => changed),
});

describe("refreshSitemapRefFile", () => {
  it("scans everything when there is no file yet", async () => {
    const result = await refreshSitemapRefFile(
      { previous: null, now, fullScanAllowed: true },
      source([change("a", "a"), change("b", null)]),
    );
    expect(result.mode).toBe("full");
    expect(Object.keys(result.file?.refs ?? {})).toEqual(["a"]);
  });

  it("applies only the changes: rename, removal and addition", async () => {
    const reads = source([], [change("a", "a-new"), change("b", null), change("c", "c")]);
    const result = await refreshSitemapRefFile({ previous, now, fullScanAllowed: true }, reads);
    expect(reads.readAll).not.toHaveBeenCalled();
    expect(reads.readChanged).toHaveBeenCalledWith(previous.syncedThrough, SITEMAP_CHANGES_PER_RUN);
    expect(Object.values(result.file?.refs ?? {}).map((item) => item.slug)).toEqual(["a-new", "c"]);
    expect(result.file?.syncedThrough).toBe("2026-12-21T08:55:00.000Z");
  });

  it("scans again after a month, unless the billing guard forbids it", async () => {
    const later = "2027-01-05T09:00:00.000Z";
    const allowed = await refreshSitemapRefFile(
      { previous, now: later, fullScanAllowed: true },
      source([change("z", "z")]),
    );
    expect(allowed.mode).toBe("full");
    const blocked = await refreshSitemapRefFile(
      { previous, now: later, fullScanAllowed: false },
      source([]),
    );
    expect(blocked.mode).toBe("incremental");
  });

  it("keeps the old file when a full scan reads nothing", async () => {
    const result = await refreshSitemapRefFile(
      { previous, now, fullScanAllowed: true, forceFull: true },
      source([]),
    );
    expect(result.file).toBeNull();
  });

  it("continues where a capped run stopped", async () => {
    const many = Array.from({ length: SITEMAP_CHANGES_PER_RUN }, (_, i) =>
      change(`n${i}`, `n${i}`, "2026-12-20T12:00:00.000Z"),
    );
    const result = await refreshSitemapRefFile(
      { previous, now, fullScanAllowed: true },
      source([], many),
    );
    expect(result.file?.syncedThrough).toBe("2026-12-20T12:00:00.000Z");
  });
});
