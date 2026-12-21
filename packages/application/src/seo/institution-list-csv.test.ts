import { describe, expect, it } from "vitest";
import { buildSeoInstitutionCsv } from "./institution-list-csv";

const row = {
  institutionId: "i1",
  name: '=HYPERLINK("x");Okul',
  email: null,
  cityId: "istanbul",
  districtId: "istanbul-kadikoy",
  profilePath: "/institutions/okul",
  verification: "unclaimed" as never,
  clicks: 3,
  impressions: 40,
  position: 7.25,
};

describe("institution list CSV", () => {
  it("uses BOM and semicolons, quotes cells and blocks formulas", () => {
    const csv = buildSeoInstitutionCsv(
      { updatedAt: "u", dateRange: { startDate: "a", endDate: "b" }, rows: [row] },
      () => ({ city: "İstanbul", district: "Kadıköy", ownership: "Sahiplenilmemiş" }),
    );
    const [header, line] = csv.slice(1).split("\r\n");
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(header).toBe(
      "Kurum;E-posta;İl;İlçe;Profil adresi;Sahiplenme;Tıklama;Gösterim;Ortalama sıra",
    );
    expect(line).toBe(
      `"'=HYPERLINK(""x"");Okul";;İstanbul;Kadıköy;https://eduatlas.com.tr/institutions/okul;Sahiplenilmemiş;3;40;7,3`,
    );
  });
});
