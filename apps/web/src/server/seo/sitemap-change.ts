import { type Institution, InstitutionStatus, institutionIdAsString } from "@eduatlas/domain";
import type { SitemapChange, SitemapInstitutionRef, SitemapRefFile } from "@eduatlas/seo";

export function toSitemapChange(
  institution: Institution,
  toRef: (institution: Institution) => SitemapInstitutionRef,
): SitemapChange {
  return {
    id: institutionIdAsString(institution.id),
    updatedAt: institution.updatedAt,
    ref: institution.status === InstitutionStatus.Published ? toRef(institution) : null,
  };
}

/**
 * Files written before 2026-12-23 put every institution under one key, so they hold a single
 * address. Treating such a file as missing makes the next run read the whole catalog again.
 */
export function usableRefFile(file: SitemapRefFile | null): SitemapRefFile | null {
  return file && !("[object Object]" in file.refs) ? file : null;
}
