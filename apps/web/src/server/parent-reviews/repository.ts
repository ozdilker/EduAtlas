import type { ParentReviewRepository, ParentReviewSummary } from "@eduatlas/application";
import {
  getFirebaseServerEnv,
  isFirebaseAdminCertConfigured,
  shouldUseFirebaseEmulators,
} from "@eduatlas/config";
import {
  institutionIdAsString,
  type ParentReview,
  type ParentReviewId,
  type ParentReviewStatus as ParentReviewStatusType,
  parentReviewIdAsString,
} from "@eduatlas/domain";
import {
  createFirestoreParentReviewRepository,
  getAdminFirestore,
} from "@eduatlas/firebase/server";

let repoPromise: Promise<ParentReviewRepository> | undefined;

function canUseFirebaseBackend(): boolean {
  const env = getFirebaseServerEnv();
  const projectId = env.FIREBASE_ADMIN_PROJECT_ID ?? env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) return false;
  if (shouldUseFirebaseEmulators(env)) return true;
  return isFirebaseAdminCertConfigured(env) || Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
}

class InMemoryParentReviewRepository implements ParentReviewRepository {
  private readonly byId = new Map<string, ParentReview>();
  private readonly summaries = new Map<string, ParentReviewSummary>();

  async getById(id: ParentReviewId): Promise<ParentReview | null> {
    return this.byId.get(parentReviewIdAsString(id)) ?? null;
  }

  async listByInstitution(input: {
    institutionId: string;
    status: ParentReviewStatusType;
    limit: number;
  }): Promise<readonly ParentReview[]> {
    return Object.freeze(
      [...this.byId.values()]
        .filter(
          (review) =>
            institutionIdAsString(review.institutionId) === input.institutionId.trim() &&
            review.status === input.status,
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, input.limit),
    );
  }

  async listByStatus(
    status: ParentReviewStatusType,
    limit: number,
  ): Promise<readonly ParentReview[]> {
    return Object.freeze(
      [...this.byId.values()]
        .filter((review) => review.status === status)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, limit),
    );
  }

  async listByParent(parentUserId: string, limit: number): Promise<readonly ParentReview[]> {
    return Object.freeze(
      [...this.byId.values()]
        .filter((review) => review.parentUserId === parentUserId)
        .slice(0, limit),
    );
  }

  async listByReplyStatus(
    status: ParentReviewStatusType,
    limit: number,
  ): Promise<readonly ParentReview[]> {
    return Object.freeze(
      [...this.byId.values()].filter((review) => review.replyStatus === status).slice(0, limit),
    );
  }

  async delete(id: ParentReviewId): Promise<void> {
    this.byId.delete(parentReviewIdAsString(id));
  }

  async getSummary(institutionId: string): Promise<ParentReviewSummary | null> {
    return this.summaries.get(institutionId) ?? null;
  }

  async saveSummary(summary: ParentReviewSummary): Promise<void> {
    this.summaries.set(summary.institutionId, summary);
  }

  async save(review: ParentReview): Promise<ParentReview> {
    const id = parentReviewIdAsString(review.id);
    if (this.byId.has(id)) {
      throw new Error(`PARENT_REVIEW_EXISTS:${id}`);
    }
    this.byId.set(id, review);
    return review;
  }

  async update(review: ParentReview): Promise<ParentReview> {
    const id = parentReviewIdAsString(review.id);
    this.byId.set(id, review);
    return review;
  }
}

export function getParentReviewRepository(): Promise<ParentReviewRepository> {
  if (!repoPromise) {
    repoPromise = Promise.resolve(
      canUseFirebaseBackend()
        ? createFirestoreParentReviewRepository(getAdminFirestore())
        : new InMemoryParentReviewRepository(),
    );
  }
  return repoPromise;
}

export function resetParentReviewRepositoryForTests(): void {
  repoPromise = undefined;
}
