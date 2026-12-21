export type ParentReviewId = Readonly<{
  readonly value: string;
}>;

const PARENT_REVIEW_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function createParentReviewId(raw: string): ParentReviewId {
  const value = raw.trim();
  if (!PARENT_REVIEW_ID_PATTERN.test(value)) {
    throw new Error("ParentReviewId must be 1–128 URL-safe characters.");
  }
  return Object.freeze({ value });
}

export function parentReviewIdAsString(id: ParentReviewId): string {
  return id.value;
}
