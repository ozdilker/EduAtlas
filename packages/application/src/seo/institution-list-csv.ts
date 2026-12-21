import type { SeoInstitutionList, SeoInstitutionListRow } from "./seo-institution-list";

const HEADER = [
  "Kurum",
  "E-posta",
  "İl",
  "İlçe",
  "Profil adresi",
  "Sahiplenme",
  "Tıklama",
  "Gösterim",
  "Ortalama sıra",
];

function cell(value: string): string {
  // A leading = + - @ would be run as a formula by spreadsheet apps.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function buildSeoInstitutionCsv(
  list: SeoInstitutionList,
  describe: (row: SeoInstitutionListRow) => { city: string; district: string; ownership: string },
): string {
  const lines = list.rows.map((row) => {
    const labels = describe(row);
    return [
      row.name,
      row.email ?? "",
      labels.city,
      labels.district,
      `https://eduatlas.com.tr${row.profilePath}`,
      labels.ownership,
      String(row.clicks),
      String(row.impressions),
      row.position.toFixed(1).replace(".", ","),
    ]
      .map(cell)
      .join(";");
  });
  return `﻿${[HEADER.join(";"), ...lines].join("\r\n")}\r\n`;
}
