import {
  createParentReview,
  createPublishedInstitution,
  type Institution,
  InstitutionType,
  InstitutionVerification,
  institutionIdAsString,
  type ParentReview,
  ParentReviewStatus,
} from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import type { InstitutionRepository } from "../institutions/institution-repository";
import { deleteOwnParentReview } from "./delete-own-parent-review";
import { listPublishedParentReviews } from "./list-published-parent-reviews";
import { moderateParentReview } from "./moderate-parent-review";
import { moderateParentReviewReply, submitParentReviewReply } from "./parent-review-reply";
import type { ParentReviewRepository, ParentReviewSummary } from "./parent-review-repository";
import { sendParentReviewMail } from "./send-parent-review-mail";
import { submitParentReview } from "./submit-parent-review";

function publishedInstitution(): Institution {
  return createPublishedInstitution({
    id: "inst_1",
    name: "Test Kurum",
    slug: "test-kurum",
    primaryType: InstitutionType.EtutMerkezi,
    verification: InstitutionVerification.Verified,
    location: { cityId: "c1", districtId: "d1", address: "Adres" },
    shortDescription: "Kisa",
    publishedAt: "2026-07-01T10:00:00.000Z",
    createdAt: "2026-07-01T10:00:00.000Z",
    updatedAt: "2026-07-01T10:00:00.000Z",
  });
}

function memoryInstitutions(seed: Institution[]): InstitutionRepository {
  const map = new Map(seed.map((i) => [institutionIdAsString(i.id), i]));
  return {
    async getById(id) {
      return map.get(institutionIdAsString(id)) ?? null;
    },
  } as InstitutionRepository;
}

function memoryReviews() {
  const byId = new Map<string, ParentReview>();
  const summaries = new Map<string, ParentReviewSummary>();
  return {
    byId,
    async getById(id) {
      return byId.get(id.value) ?? null;
    },
    async listByParent(parentUserId, limit) {
      return [...byId.values()]
        .filter((review) => review.parentUserId === parentUserId)
        .slice(0, limit);
    },
    async listByReplyStatus(status, limit) {
      return [...byId.values()].filter((review) => review.replyStatus === status).slice(0, limit);
    },
    async delete(id) {
      byId.delete(id.value);
    },
    async getSummary(institutionId) {
      return summaries.get(institutionId) ?? null;
    },
    async saveSummary(summary) {
      summaries.set(summary.institutionId, summary);
    },
    async listByInstitution(input) {
      return [...byId.values()]
        .filter(
          (review) =>
            institutionIdAsString(review.institutionId) === input.institutionId &&
            review.status === input.status,
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, input.limit);
    },
    async listByStatus(status, limit) {
      return [...byId.values()].filter((review) => review.status === status).slice(0, limit);
    },
    async save(review) {
      byId.set(review.id.value, review);
      return review;
    },
    async update(review) {
      byId.set(review.id.value, review);
      return review;
    },
  } satisfies ParentReviewRepository & { byId: Map<string, ParentReview> };
}

describe("parent reviews", () => {
  it("creates pending review on submit", async () => {
    const reviews = memoryReviews();
    const result = await submitParentReview(
      {
        institutionId: "inst_1",
        parentUserId: "parent_1",
        rating: 5,
        reviewText: "Kurumu beğendik, iletişim çok iyiydi.",
        now: "2026-11-09T12:00:00.000Z",
      },
      {
        parentReviewRepository: reviews,
        institutionRepository: memoryInstitutions([publishedInstitution()]),
      },
    );
    expect(result.review.status).toBe(ParentReviewStatus.Pending);
  });

  it("hides pending reviews from published listing", async () => {
    const reviews = memoryReviews();
    await reviews.save(
      createParentReview({
        id: "pr_pending",
        institutionId: "inst_1",
        parentUserId: "parent_1",
        rating: 4,
        reviewText: "Henüz onaylanmamış yorum metni.",
        status: ParentReviewStatus.Pending,
        createdAt: "2026-11-09T12:00:00.000Z",
        updatedAt: "2026-11-09T12:00:00.000Z",
      }),
    );

    const listed = await listPublishedParentReviews(
      { institutionId: "inst_1" },
      { parentReviewRepository: reviews },
    );
    expect(listed.reviews).toHaveLength(0);
    expect(listed.averageRating).toBeNull();
  });

  it("shows published reviews and keeps Google rating independent", async () => {
    const reviews = memoryReviews();
    const submitted = await submitParentReview(
      {
        institutionId: "inst_1",
        parentUserId: "parent_2",
        rating: 5,
        reviewText: "Onay sonrası görünecek yorum metni.",
        now: "2026-11-09T12:00:00.000Z",
      },
      {
        parentReviewRepository: reviews,
        institutionRepository: memoryInstitutions([publishedInstitution()]),
      },
    );

    await moderateParentReview(
      {
        reviewId: submitted.review.id.value,
        action: "publish",
        moderatedBy: "admin_1",
        now: "2026-11-09T13:00:00.000Z",
      },
      { parentReviewRepository: reviews },
    );

    const listed = await listPublishedParentReviews(
      { institutionId: "inst_1" },
      { parentReviewRepository: reviews },
    );
    expect(listed.reviews).toHaveLength(1);
    expect(listed.averageRating).toBe(5);
    expect(listed.publishedCount).toBe(1);

    // Google snapshot remains a separate institution field — not mutated by review flow.
    const institution = publishedInstitution();
    expect(institution.googleBusiness?.rating).toBeUndefined();
    expect(listed.averageRating).not.toBe(institution.googleBusiness?.rating);
  });
});

async function publishedReview(parentUserId = "parent_1", authorName = "ayşe nur yılmaz") {
  const reviews = memoryReviews();
  const deps = {
    parentReviewRepository: reviews,
    institutionRepository: memoryInstitutions([publishedInstitution()]),
  };
  const input = {
    institutionId: "inst_1",
    parentUserId,
    authorName,
    rating: 4,
    reviewText: "Öğretmenler ilgili, servis düzenli.",
  };
  const { review } = await submitParentReview(input, deps);
  const moderation = { reviewId: review.id.value, action: "publish" as const, moderatedBy: "a" };
  const first = await moderateParentReview(moderation, deps);
  return { reviews, deps, input, moderation, first, reviewId: review.id.value };
}

describe("parent review rules", () => {
  it("publishes initials only and reports the first publication once", async () => {
    const { first, moderation, deps } = await publishedReview();
    expect(first.review.authorInitials).toBe("A. Y.");
    expect(first.newlyPublished).toBe(true);
    expect((await moderateParentReview(moderation, deps)).newlyPublished).toBe(false);
  });

  it("allows one review per parent and institution", async () => {
    const { input, deps } = await publishedReview();
    await expect(submitParentReview(input, deps)).rejects.toThrow("zaten");
  });

  it("averages every published review, not just the listed ones", async () => {
    const { reviews, deps, input } = await publishedReview();
    for (const [index, rating] of [5, 5, 5, 5, 5, 5].entries()) {
      const { review } = await submitParentReview(
        { ...input, parentUserId: `p${index}`, rating },
        deps,
      );
      await moderateParentReview(
        { reviewId: review.id.value, action: "publish", moderatedBy: "a" },
        deps,
      );
    }
    const listed = await listPublishedParentReviews(
      { institutionId: "inst_1" },
      { parentReviewRepository: reviews },
    );
    expect(listed.reviews).toHaveLength(5);
    expect(listed.publishedCount).toBe(7);
    expect(listed.averageRating).toBe(4.9);
  });

  it("lets only the author delete, and drops it from the totals", async () => {
    const { reviews, deps, reviewId } = await publishedReview();
    await expect(
      deleteOwnParentReview({ reviewId, parentUserId: "someone_else" }, deps),
    ).rejects.toThrow();
    await deleteOwnParentReview({ reviewId, parentUserId: "parent_1" }, deps);
    expect((await reviews.getSummary("inst_1"))?.count).toBe(0);
  });

  it("takes one reply from the reviewed institution, pending until approved", async () => {
    const { deps, reviewId } = await publishedReview();
    const reply = {
      reviewId,
      institutionId: "inst_1",
      replyText: "Değerlendirmeniz için teşekkürler.",
    };
    await expect(
      submitParentReviewReply({ ...reply, institutionId: "inst_2" }, deps),
    ).rejects.toThrow();
    expect((await submitParentReviewReply(reply, deps)).replyStatus).toBe("pending");
    await expect(submitParentReviewReply(reply, deps)).rejects.toThrow("zaten");
    const approved = await moderateParentReviewReply({ reviewId, action: "publish" }, deps);
    expect(approved.replyStatus).toBe("published");
    expect(approved.authorInitials).toBe("A. Y.");
  });
});

describe("parent review mail", () => {
  const sent: string[] = [];
  const emailService = {
    async send(message: { to: string; html: string }) {
      sent.push(message.html);
      return { messageId: "m", accepted: true };
    },
  };
  const base = {
    institution: publishedInstitution(),
    recipient: "okul@example.test",
    siteBaseUrl: "https://example.test",
  };

  it("invites an unclaimed institution at most once a week", async () => {
    const deps = { emailService, parentReviewRepository: memoryReviews() };
    const at = (now: string) => sendParentReviewMail({ ...base, claimed: false, now }, deps);
    expect(await at("2026-12-01T00:00:00.000Z")).toBe("invite");
    expect(await at("2026-12-07T00:00:00.000Z")).toBe("skipped");
    expect(await at("2026-12-09T00:00:00.000Z")).toBe("invite");
    expect(sent.at(-1)).toContain("/institutions/test-kurum");
  });

  it("always tells the owner, and never throws on a failing mail server", async () => {
    const deps = { emailService, parentReviewRepository: memoryReviews() };
    expect(await sendParentReviewMail({ ...base, claimed: true }, deps)).toBe("owner");
    expect(sent.at(-1)).toContain("/owner/reviews");
    const broken = {
      async send(): Promise<never> {
        throw new Error("smtp down");
      },
    };
    expect(
      await sendParentReviewMail({ ...base, claimed: true }, { ...deps, emailService: broken }),
    ).toBe("failed");
  });
});
