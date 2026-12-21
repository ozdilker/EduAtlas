export class ParentReviewValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParentReviewValidationError";
  }
}

export function isParentReviewValidationError(
  error: unknown,
): error is ParentReviewValidationError {
  return error instanceof ParentReviewValidationError;
}

export class ParentReviewDuplicateError extends Error {
  constructor(message = "Bu kurum için zaten bir yorumunuz var.") {
    super(message);
    this.name = "ParentReviewDuplicateError";
  }
}

export function isParentReviewDuplicateError(error: unknown): error is ParentReviewDuplicateError {
  return error instanceof ParentReviewDuplicateError;
}

export class ParentReviewNotFoundError extends Error {
  constructor(message = "Yorum bulunamadı.") {
    super(message);
    this.name = "ParentReviewNotFoundError";
  }
}

export function isParentReviewNotFoundError(error: unknown): error is ParentReviewNotFoundError {
  return error instanceof ParentReviewNotFoundError;
}
