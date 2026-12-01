import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const status = vi.hoisted(() => ({ pending: false }));
vi.mock("react-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-dom")>()),
  useFormStatus: () => ({ pending: status.pending }),
}));

const { AdminSeoRefreshButton } = await import("./admin-seo-refresh-button");

describe("AdminSeoRefreshButton", () => {
  it("is an enabled submit button before the click", () => {
    status.pending = false;
    const html = renderToStaticMarkup(createElement(AdminSeoRefreshButton));

    expect(html).toContain("Verileri yenile");
    expect(html).toContain('type="submit"');
    expect(html).not.toContain("disabled");
  });

  it("shows progress and blocks a second click while pending", () => {
    status.pending = true;
    const html = renderToStaticMarkup(createElement(AdminSeoRefreshButton));

    expect(html).toContain("Yenileniyor…");
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("sayfayı kapatmayın");
  });
});
