import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InstitutionGallery } from "./institution-gallery";

const render = (items: Parameters<typeof InstitutionGallery>[0]["items"]) =>
  renderToStaticMarkup(createElement(InstitutionGallery, { items }));

describe("InstitutionGallery", () => {
  it("makes every photo a button that opens the album", () => {
    const html = render([
      { id: "g1", label: "Sınıf", imageUrl: "/a.jpg" },
      { id: "g2", label: "Bahçe", imageUrl: "/b.jpg" },
    ]);

    expect(html.split('class="ea-profile-gallery__open"')).toHaveLength(3);
    expect(html).toContain('aria-label="Sınıf: büyüt"');
    expect(html).toContain("<dialog");
  });

  it("keeps placeholders unclickable and renders no album without photos", () => {
    const html = render([{ id: "g1", label: "Yakında" }]);

    expect(html).not.toContain("<button");
    expect(html).not.toContain("<dialog");
  });
});
