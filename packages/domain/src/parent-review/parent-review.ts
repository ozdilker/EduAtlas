import { createInstitutionId, type InstitutionId } from "../institution/institution-id";
import { createParentReviewId, type ParentReviewId } from "./parent-review-id";
import {
  ParentReviewStatus,
  type ParentReviewStatus as ParentReviewStatusType,
  parseParentReviewStatus,
} from "./parent-review-status";

export const PARENT_REVIEW_TEXT_MIN = 10;
export const PARENT_REVIEW_TEXT_MAX = 1000;
export const PARENT_REVIEW_RATING_MIN = 1;
export const PARENT_REVIEW_RATING_MAX = 5;

export type ParentReview = Readonly<{
  readonly id: ParentReviewId;
  readonly institutionId: InstitutionId;
  readonly parentUserId: string;
  readonly rating: number;
  readonly reviewText: string;
  readonly status: ParentReviewStatusType;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly moderatedAt?: string;
  readonly moderatedBy?: string;
  /** Public author name, captured at submit time ("A. Y."). */
  readonly authorInitials: string;
  readonly replyText?: string;
  readonly replyStatus?: ParentReviewStatusType;
  readonly replyAt?: string;
}>;

export type CreateParentReviewInput = {
  id: string;
  institutionId: string;
  parentUserId: string;
  rating: number;
  reviewText: string;
  status?: ParentReviewStatusType | string;
  createdAt: string;
  updatedAt: string;
  moderatedAt?: string;
  moderatedBy?: string;
  authorInitials?: string;
  replyText?: string;
  replyStatus?: ParentReviewStatusType | string;
  replyAt?: string;
};

export function createParentReview(input: CreateParentReviewInput): ParentReview {
  const parentUserId = input.parentUserId.trim();
  const reviewText = input.reviewText.trim();
  if (!parentUserId) {
    throw new Error("ParentReview.parentUserId is required.");
  }
  if (
    !Number.isInteger(input.rating) ||
    input.rating < PARENT_REVIEW_RATING_MIN ||
    input.rating > PARENT_REVIEW_RATING_MAX
  ) {
    throw new Error(
      `ParentReview.rating must be an integer between ${PARENT_REVIEW_RATING_MIN} and ${PARENT_REVIEW_RATING_MAX}.`,
    );
  }
  if (reviewText.length < PARENT_REVIEW_TEXT_MIN || reviewText.length > PARENT_REVIEW_TEXT_MAX) {
    throw new Error(
      `ParentReview.reviewText must be ${PARENT_REVIEW_TEXT_MIN}–${PARENT_REVIEW_TEXT_MAX} characters.`,
    );
  }
  assertIso(input.createdAt, "createdAt");
  assertIso(input.updatedAt, "updatedAt");
  if (input.moderatedAt !== undefined) {
    assertIso(input.moderatedAt, "moderatedAt");
  }

  const replyText = input.replyText?.trim() ?? "";
  if (
    replyText &&
    (replyText.length < PARENT_REVIEW_TEXT_MIN || replyText.length > PARENT_REVIEW_TEXT_MAX)
  ) {
    throw new Error(
      `ParentReview.replyText must be ${PARENT_REVIEW_TEXT_MIN}–${PARENT_REVIEW_TEXT_MAX} characters.`,
    );
  }

  const status =
    typeof input.status === "string"
      ? parseParentReviewStatus(input.status)
      : (input.status ?? ParentReviewStatus.Pending);

  return Object.freeze({
    id: createParentReviewId(input.id),
    institutionId: createInstitutionId(input.institutionId),
    parentUserId,
    rating: input.rating,
    reviewText,
    status,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    ...(input.moderatedAt?.trim() ? { moderatedAt: input.moderatedAt.trim() } : {}),
    ...(input.moderatedBy?.trim() ? { moderatedBy: input.moderatedBy.trim() } : {}),
    authorInitials: input.authorInitials?.trim() || DEFAULT_PARENT_AUTHOR,
    ...(replyText
      ? {
          replyText,
          replyStatus: parseParentReviewStatus(input.replyStatus ?? ParentReviewStatus.Pending),
          ...(input.replyAt?.trim() ? { replyAt: input.replyAt.trim() } : {}),
        }
      : {}),
  });
}

export const DEFAULT_PARENT_AUTHOR = "Veli";

/** "Ayşe Yılmaz" → "A. Y." so a public review never carries the parent's name. */
export function buildAuthorInitials(displayName: string | undefined): string {
  const words = (displayName ?? "")
    .split(/\s+/)
    .map((word) => word.match(/\p{L}/u)?.[0])
    .filter((letter): letter is string => Boolean(letter));
  if (words.length === 0) return DEFAULT_PARENT_AUTHOR;
  const picked = words.length === 1 ? words : [words[0], words[words.length - 1]];
  return picked.map((letter) => `${letter?.toLocaleUpperCase("tr-TR")}.`).join(" ");
}

export function computeParentReviewAverage(ratings: readonly number[]): number | null {
  if (ratings.length === 0) return null;
  const sum = ratings.reduce((acc, value) => acc + value, 0);
  return Math.round((sum / ratings.length) * 10) / 10;
}

function assertIso(value: string, field: string): void {
  if (Number.isNaN(Date.parse(value))) {
    throw new Error(`ParentReview.${field} must be an ISO timestamp.`);
  }
}
