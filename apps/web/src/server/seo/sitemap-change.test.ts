import { createInstitutionId, type Institution, InstitutionStatus } from "@eduatlas/domain";
import type { SitemapInstitutionRef, SitemapRefFile } from "@eduatlas/seo";
import { describe, expect, it } from "vitest";
import { toSitemapChange, usableRefFile } from "./sitemap-change";

function institution(id: string, status: InstitutionStatus): Institution {
  return {
    id: createInstitutionId(id),
    status,
    updatedAt: "2026-12-01T00:00:00.000Z",
  } as unknown as Institution;
}

const ref = { slug: "a" } as unknown as SitemapInstitutionRef;
const file = (refs: SitemapRefFile["refs"]): SitemapRefFile => ({
  version: 1,
  syncedThrough: "2026-12-23T00:00:00.000Z",
  fullScanAt: "2026-12-23T00:00:00.000Z",
  refs,
});

describe("toSitemapChange", () => {
  it("keys each institution by its own id", () => {
    const ids = ["inst_a", "inst_b"].map(
      (id) => toSitemapChange(institution(id, InstitutionStatus.Published), () => ref).id,
    );
    expect(ids).toEqual(["inst_a", "inst_b"]);
  });

  it("removes an institution that is not published", () => {
    const change = toSitemapChange(institution("inst_a", InstitutionStatus.Draft), () => ref);
    expect(change.ref).toBeNull();
  });
});

describe("usableRefFile", () => {
  it("discards a file keyed by the stringified id object", () => {
    expect(usableRefFile(file({ "[object Object]": ref }))).toBeNull();
  });

  it("keeps a correctly keyed file", () => {
    const good = file({ inst_a: ref });
    expect(usableRefFile(good)).toBe(good);
  });
});
