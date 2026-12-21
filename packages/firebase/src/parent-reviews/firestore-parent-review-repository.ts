import {
  PARENT_REVIEWS_PER_INSTITUTION_LIMIT,
  type ParentReviewRepository,
  type ParentReviewSummary,
} from "@eduatlas/application";
import {
  createParentReview,
  institutionIdAsString,
  type ParentReview,
  type ParentReviewId,
  type ParentReviewStatus,
  parentReviewIdAsString,
} from "@eduatlas/domain";
import type { Firestore } from "firebase-admin/firestore";
import { countFirestoreRead, countFirestoreWrite } from "../monitoring/firestore-counter";

export const INSTITUTION_PARENT_REVIEWS_COLLECTION = "institution_parent_reviews";
export const INSTITUTION_REVIEW_SUMMARIES_COLLECTION = "institution_review_summaries";

type FirestoreParentReviewDocument = {
  institutionId: string;
  parentUserId: string;
  rating: number;
  reviewText: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  moderatedAt?: string;
  moderatedBy?: string;
  authorInitials?: string;
  replyText?: string;
  replyStatus?: string;
  replyAt?: string;
};

function toDocument(review: ParentReview): FirestoreParentReviewDocument {
  return {
    institutionId: institutionIdAsString(review.institutionId),
    parentUserId: review.parentUserId,
    rating: review.rating,
    reviewText: review.reviewText,
    status: review.status,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
    ...(review.moderatedAt ? { moderatedAt: review.moderatedAt } : {}),
    ...(review.moderatedBy ? { moderatedBy: review.moderatedBy } : {}),
    authorInitials: review.authorInitials,
    ...(review.replyText ? { replyText: review.replyText } : {}),
    ...(review.replyStatus ? { replyStatus: review.replyStatus } : {}),
    ...(review.replyAt ? { replyAt: review.replyAt } : {}),
  };
}

function fromDocument(id: string, data: FirestoreParentReviewDocument): ParentReview {
  return createParentReview({
    id,
    institutionId: data.institutionId,
    parentUserId: data.parentUserId,
    rating: data.rating,
    reviewText: data.reviewText,
    status: data.status,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    moderatedAt: data.moderatedAt,
    moderatedBy: data.moderatedBy,
    authorInitials: data.authorInitials,
    replyText: data.replyText,
    replyStatus: data.replyStatus,
    replyAt: data.replyAt,
  });
}

export class FirestoreParentReviewRepository implements ParentReviewRepository {
  constructor(
    private readonly db: Firestore,
    private readonly collectionPath: string = INSTITUTION_PARENT_REVIEWS_COLLECTION,
  ) {}

  private collection() {
    return this.db.collection(this.collectionPath);
  }

  async getById(id: ParentReviewId): Promise<ParentReview | null> {
    countFirestoreRead();
    const snap = await this.collection().doc(parentReviewIdAsString(id)).get();
    if (!snap.exists) return null;
    return fromDocument(snap.id, snap.data() as FirestoreParentReviewDocument);
  }

  // Single-field filters only, sorted here: no composite index has to be deployed.
  private async listWhere(
    field: "institutionId" | "parentUserId" | "status" | "replyStatus",
    value: string,
  ): Promise<ParentReview[]> {
    countFirestoreRead();
    const snap = await this.collection()
      .where(field, "==", value)
      .limit(PARENT_REVIEWS_PER_INSTITUTION_LIMIT)
      .get();
    return snap.docs
      .map((doc) => fromDocument(doc.id, doc.data() as FirestoreParentReviewDocument))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async listByInstitution(input: {
    institutionId: string;
    status: ParentReviewStatus;
    limit: number;
  }): Promise<readonly ParentReview[]> {
    const all = await this.listWhere("institutionId", input.institutionId.trim());
    return Object.freeze(
      all.filter((review) => review.status === input.status).slice(0, input.limit),
    );
  }

  async listByParent(parentUserId: string, limit: number): Promise<readonly ParentReview[]> {
    return Object.freeze((await this.listWhere("parentUserId", parentUserId)).slice(0, limit));
  }

  async listByStatus(status: ParentReviewStatus, limit: number): Promise<readonly ParentReview[]> {
    return Object.freeze((await this.listWhere("status", status)).slice(0, limit));
  }

  async listByReplyStatus(
    status: ParentReviewStatus,
    limit: number,
  ): Promise<readonly ParentReview[]> {
    return Object.freeze((await this.listWhere("replyStatus", status)).slice(0, limit));
  }

  async delete(id: ParentReviewId): Promise<void> {
    countFirestoreWrite();
    await this.collection().doc(parentReviewIdAsString(id)).delete();
  }

  async getSummary(institutionId: string): Promise<ParentReviewSummary | null> {
    countFirestoreRead();
    const snap = await this.db
      .collection(INSTITUTION_REVIEW_SUMMARIES_COLLECTION)
      .doc(institutionId)
      .get();
    if (!snap.exists) return null;
    const data = snap.data() as Partial<ParentReviewSummary>;
    return Object.freeze({
      institutionId,
      count: data.count ?? 0,
      ratingSum: data.ratingSum ?? 0,
      ...(data.lastInviteAt ? { lastInviteAt: data.lastInviteAt } : {}),
    });
  }

  async saveSummary(summary: ParentReviewSummary): Promise<void> {
    countFirestoreWrite();
    await this.db
      .collection(INSTITUTION_REVIEW_SUMMARIES_COLLECTION)
      .doc(summary.institutionId)
      .set({ ...summary });
  }

  async save(review: ParentReview): Promise<ParentReview> {
    const id = parentReviewIdAsString(review.id);
    countFirestoreWrite();
    await this.collection().doc(id).create(toDocument(review));
    return review;
  }

  async update(review: ParentReview): Promise<ParentReview> {
    const id = parentReviewIdAsString(review.id);
    countFirestoreWrite();
    await this.collection().doc(id).set(toDocument(review), { merge: false });
    return review;
  }
}

export function createFirestoreParentReviewRepository(db: Firestore): ParentReviewRepository {
  return new FirestoreParentReviewRepository(db);
}
