import type { ParentReview, ParentReviewId, ParentReviewStatus } from "@eduatlas/domain";

export type ListParentReviewsByInstitutionInput = Readonly<{
  readonly institutionId: string;
  readonly status: ParentReviewStatus;
  readonly limit: number;
}>;

/** Published totals for one institution, so a profile view costs a single read. */
export type ParentReviewSummary = Readonly<{
  readonly institutionId: string;
  readonly count: number;
  readonly ratingSum: number;
  /** When the unclaimed institution was last invited because of a review. */
  readonly lastInviteAt?: string;
}>;

export interface ParentReviewRepository {
  getById(id: ParentReviewId): Promise<ParentReview | null>;
  listByParent(parentUserId: string, limit: number): Promise<readonly ParentReview[]>;
  listByInstitution(input: ListParentReviewsByInstitutionInput): Promise<readonly ParentReview[]>;
  listByStatus(status: ParentReviewStatus, limit: number): Promise<readonly ParentReview[]>;
  listByReplyStatus(status: ParentReviewStatus, limit: number): Promise<readonly ParentReview[]>;
  /** Fails when the id is taken. */
  save(review: ParentReview): Promise<ParentReview>;
  update(review: ParentReview): Promise<ParentReview>;
  delete(id: ParentReviewId): Promise<void>;
  getSummary(institutionId: string): Promise<ParentReviewSummary | null>;
  saveSummary(summary: ParentReviewSummary): Promise<void>;
}
