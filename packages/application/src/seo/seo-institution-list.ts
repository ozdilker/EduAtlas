import type { InstitutionVerification } from "@eduatlas/domain";
import type { SeoSnapshotDateRange } from "./seo-snapshot";

export type SeoInstitutionListRow = Readonly<{
  readonly institutionId: string;
  readonly name: string;
  readonly email: string | null;
  readonly cityId: string;
  readonly districtId: string;
  readonly profilePath: string;
  readonly verification: InstitutionVerification;
  readonly clicks: number;
  readonly impressions: number;
  readonly position: number;
}>;

export type SeoInstitutionList = Readonly<{
  readonly updatedAt: string;
  readonly dateRange: SeoSnapshotDateRange;
  readonly rows: readonly SeoInstitutionListRow[];
}>;

export type SeoRefreshStatus = Readonly<{
  readonly lastAttemptAt: string;
  readonly lastSuccessAt: string | null;
  readonly lastError: string | null;
}>;

export interface SeoRefreshStore {
  getInstitutionList(): Promise<SeoInstitutionList | null>;
  saveInstitutionList(list: SeoInstitutionList): Promise<void>;
  getStatus(): Promise<SeoRefreshStatus | null>;
  saveStatus(status: SeoRefreshStatus): Promise<void>;
}
