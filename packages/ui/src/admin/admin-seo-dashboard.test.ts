import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminSeoDashboard, type AdminSeoDashboardViewData } from "./admin-seo-dashboard";

const row = {
  institutionId: "i1",
  name: "Örnek Anaokulu",
  cityLabel: "Ankara",
  districtLabel: "Çankaya",
  profileHref: "/institutions/ornek",
  adminHref: "/admin/acquisition?q=ornek",
  email: null,
  ownershipLabel: "Sahiplenilmemiş",
  clicks: 3,
  impressions: 10,
  ctrLabel: "%30",
  positionLabel: "4,0",
};

const data: AdminSeoDashboardViewData = {
  institutionList: {
    updatedAtLabel: null,
    errorMessage: null,
    csvHref: "/api/admin/seo/institutions.csv",
    rows: [],
  },
  title: "SEO",
  subtitle: "Özet",
  hasSnapshot: true,
  updatedAtLabel: null,
  dateRangeLabel: null,
  summary: null,
  topSearchedInstitutions: [row, { ...row, institutionId: "i2", email: "bilgi@ornek.test" }],
  siteSearch: { available: false, message: "" },
  topInstitutionPages: [],
  topQueries: [],
  lowCtrPages: [],
  midPositionQueries: [],
  unmatchedPages: [],
  actionPlan: {
    activeActions: [],
    completedActions: [],
    prioritizedActions: [],
    ctrPageOpportunities: [],
    rankingPageOpportunities: [],
    queryOpportunities: [],
    unmatchedUrlOpportunities: [],
    orphanedTasks: [],
  },
  ownership: { verified: 0, unclaimed: 0, pending: 0, revoked: 0, pendingClaimRequests: 0 },
  opportunityThresholdsLabel: "",
  ga4: {
    hasSnapshot: false,
    updatedAtLabel: null,
    dateRangeLabel: null,
    totalInstitutionViewsLabel: null,
    topInstitutionViews: [],
    unmatchedCount: 0,
    searchTermInstrumented: false,
    eventsInstrumented: [],
    analyticsConsoleHref: "https://analytics.test",
    searchConsoleHref: "https://search.test",
    emptyStateMessage: "",
    snapshotCommandHint: "",
  },
  emptyStateMessage: "Veri yok",
  snapshotCommandHint: "",
};

const render = (override: Partial<AdminSeoDashboardViewData> = {}) =>
  renderToStaticMarkup(createElement(AdminSeoDashboard, { data: { ...data, ...override } }));

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("AdminSeoDashboard", () => {
  it("shows every section as a tab with only the first panel visible", () => {
    const html = render();

    expect(count(html, 'role="tab"')).toBe(11);
    expect(count(html, 'role="tabpanel"')).toBe(11);
    expect(count(html, 'hidden=""')).toBe(10);
    expect(count(html, 'aria-selected="true"')).toBe(1);
  });

  it("drops the Search Console tabs when there is no snapshot", () => {
    expect(count(render({ hasSnapshot: false }), 'role="tab"')).toBe(6);
  });

  it("tells apart institutions with and without an e-mail address", () => {
    const html = render();

    expect(html).toContain("E-posta yok");
    expect(html).toContain("bilgi@ornek.test");
    expect(html).toContain("2 kurumun 1 tanesinde e-posta var");
    expect(count(html, "mailto:")).toBe(1);
  });
});
