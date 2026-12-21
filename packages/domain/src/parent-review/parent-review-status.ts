export const ParentReviewStatus = {
  Pending: "pending",
  Published: "published",
  Rejected: "rejected",
} as const;

export type ParentReviewStatus = (typeof ParentReviewStatus)[keyof typeof ParentReviewStatus];

const VALUES: ReadonlySet<string> = new Set(Object.values(ParentReviewStatus));

export function isParentReviewStatus(value: string): value is ParentReviewStatus {
  return VALUES.has(value);
}

export function parseParentReviewStatus(raw: string): ParentReviewStatus {
  const value = raw.trim();
  if (!isParentReviewStatus(value)) {
    throw new Error(`Unknown ParentReviewStatus: ${raw}`);
  }
  return value;
}
