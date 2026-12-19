import { describe, expect, it } from "vitest";
import { isSeoRefreshCoolingDown, refreshSeoSnapshot } from "./refresh-seo-snapshot";
import type { SearchConsoleRow } from "./search-console-source";

const row = (
  key: string,
  clicks: number,
  impressions = clicks * 10,
  position = 5,
): SearchConsoleRow => ({ key, clicks, impressions, ctr: clicks / impressions, position });
const url = (slug: string) => `https://eduatlas.com.tr/institutions/${slug}`;

function setup(institutionRows: SearchConsoleRow[], options: { fail?: boolean } = {}) {
  const saved: { list?: any; snapshot?: any; status?: any } = {};
  const deps = {
    now: new Date("2026-12-01T10:00:00.000Z"),
    source: {
      query: async (input: { pageContains?: string; dimension: string }) => {
        if (options.fail) throw new Error("GSC 403");
        if (input.pageContains) return institutionRows;
        if (input.dimension === "total") return [row("total", 12_300, 1_280_000)];
        return input.dimension === "page"
          ? [row("https://eduatlas.com.tr/", 3)]
          : [row("anaokulu", 2)];
      },
    },
    institutionRepository: {
      getBySlug: async (slug: string) =>
        slug.startsWith("missing")
          ? null
          : ({
              id: { value: `inst_${slug}` },
              name: slug,
              slug,
              status: "published",
              verification: "unclaimed",
              location: { cityId: "istanbul", districtId: "istanbul-kadikoy" },
              contact: { email: `${slug}@example.com` },
            } as never),
    },
    snapshotRepository: {
      getLatest: async () => null,
      saveLatest: async (s: any) => {
        saved.snapshot = s;
        return s;
      },
    },
    refreshStore: {
      getInstitutionList: async () => null,
      saveInstitutionList: async (l: any) => {
        saved.list = l;
      },
      getStatus: async () => null,
      saveStatus: async (s: any) => {
        saved.status = s;
      },
    },
  };
  return { deps, saved };
}

describe("refreshSeoSnapshot", () => {
  it("keeps the 100 best matched institutions by clicks, then impressions", async () => {
    const rows = Array.from({ length: 120 }, (_, i) => row(url(`k${i}`), i));
    rows.push(row(url("missing-one"), 999), row(url("tie"), 119, 5000));
    const { deps, saved } = setup(rows);
    expect(await refreshSeoSnapshot(deps)).toEqual({ ok: true, institutions: 100 });
    expect(saved.list.rows).toHaveLength(100);
    expect(saved.list.rows[0].name).toBe("tie");
    expect(saved.list.rows[1].name).toBe("k119");
    expect(saved.list.rows[0].email).toBe("tie@example.com");
    expect(saved.status.lastError).toBeNull();
  });

  it("takes the summary from the site totals, not from the top rows", async () => {
    const { deps, saved } = setup([row(url("a"), 1)]);
    await refreshSeoSnapshot(deps);
    expect(saved.snapshot.summary).toMatchObject({ clicks: 12_300, impressions: 1_280_000 });
  });

  it("merges two URLs of the same institution", async () => {
    const { deps, saved } = setup([row(url("a"), 2, 20, 4), row(`${url("a")}/`, 3, 60, 8)]);
    await refreshSeoSnapshot(deps);
    expect(saved.list.rows).toHaveLength(1);
    expect(saved.list.rows[0]).toMatchObject({ clicks: 5, impressions: 80, position: 7 });
  });

  it("writes nothing but the status on failure or empty data", async () => {
    for (const { deps, saved } of [setup([], {}), setup([row(url("a"), 1)], { fail: true })]) {
      const result = await refreshSeoSnapshot(deps);
      expect(result.ok).toBe(false);
      expect(saved.list).toBeUndefined();
      expect(saved.snapshot).toBeUndefined();
      expect(saved.status.lastError).toBeTruthy();
    }
  });

  it("cools down for five minutes", () => {
    const status = {
      lastAttemptAt: "2026-12-01T10:00:00.000Z",
      lastSuccessAt: null,
      lastError: null,
    };
    expect(isSeoRefreshCoolingDown(status, new Date("2026-12-01T10:04:59.000Z"))).toBe(true);
    expect(isSeoRefreshCoolingDown(status, new Date("2026-12-01T10:05:00.000Z"))).toBe(false);
    expect(isSeoRefreshCoolingDown(null, new Date())).toBe(false);
  });
});
