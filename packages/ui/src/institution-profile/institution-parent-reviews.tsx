"use client";

import { useActionState } from "react";
import { cn } from "../lib/cn";

export type InstitutionParentReviewItem = Readonly<{
  id: string;
  rating: number;
  reviewText: string;
  createdAtLabel: string;
  authorInitials: string;
  replyText?: string;
  /** `mailto:` link that reports this review to the operator. */
  reportHref: string;
}>;

export type InstitutionParentReviewsProps = {
  institutionId: string;
  averageRating: number | null;
  publishedCount: number;
  reviews: readonly InstitutionParentReviewItem[];
  isParentAuthenticated: boolean;
  loginHref?: string;
  submitAction?: (
    prev: { ok: boolean; message: string },
    formData: FormData,
  ) => Promise<{ ok: boolean; message: string }>;
  className?: string;
};

const initialState = { ok: false, message: "" };

/**
 * EduAtlas parent reviews section — separate from Google ratings.
 */
export function InstitutionParentReviews({
  institutionId,
  averageRating,
  publishedCount,
  reviews,
  isParentAuthenticated,
  loginHref = "/veli/giris",
  submitAction,
  className,
}: InstitutionParentReviewsProps) {
  const [state, formAction, pending] = useActionState(
    submitAction ?? (async () => initialState),
    initialState,
  );

  const hasReviews = reviews.length > 0;
  const showForm = Boolean(submitAction);

  if (!hasReviews && !showForm) {
    return null;
  }

  return (
    <section
      className={cn("ea-profile-section", "ea-profile-parent-reviews", className)}
      aria-labelledby="institution-parent-reviews-heading"
    >
      <h2 id="institution-parent-reviews-heading" className="ea-profile-section__title">
        Veli yorumları (EduAtlas)
      </h2>

      {hasReviews ? (
        <div className="ea-profile-parent-reviews__summary">
          {averageRating !== null ? (
            <p className="ea-profile-parent-reviews__average">
              <span aria-hidden="true">★</span>{" "}
              {averageRating.toLocaleString("tr-TR", {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
              <span className="ea-profile-parent-reviews__count">
                {" "}
                · {publishedCount.toLocaleString("tr-TR")} EduAtlas değerlendirme
              </span>
            </p>
          ) : null}
          <ul className="ea-profile-parent-reviews__list">
            {reviews.map((review) => (
              <li key={review.id} className="ea-profile-parent-reviews__item">
                <p
                  className="ea-profile-parent-reviews__rating"
                  aria-label={`${review.rating} yıldız`}
                >
                  {"★".repeat(review.rating)}
                  <span className="ea-profile-parent-reviews__rating-empty" aria-hidden="true">
                    {"★".repeat(Math.max(0, 5 - review.rating))}
                  </span>
                </p>
                <p className="ea-profile-parent-reviews__text">{review.reviewText}</p>
                <p className="ea-profile-parent-reviews__meta">
                  {review.authorInitials} · {review.createdAtLabel} ·{" "}
                  <a href={review.reportHref}>Bildir</a>
                </p>
                {review.replyText ? (
                  <div className="ea-profile-parent-reviews__reply">
                    <p className="ea-profile-parent-reviews__reply-label">Kurumun yanıtı</p>
                    <p className="ea-profile-parent-reviews__text">{review.replyText}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="ea-admin-muted">Henüz yayınlanmış EduAtlas veli yorumu yok.</p>
      )}

      {showForm ? (
        <div className="ea-profile-parent-reviews__form-wrap">
          <h3 className="ea-profile-parent-reviews__form-title">Yorum yaz</h3>
          {isParentAuthenticated && submitAction ? (
            <form action={formAction} className="ea-profile-parent-reviews__form">
              <p className="ea-admin-muted">
                Yorumunuz onaydan sonra adınızın baş harfleriyle yayınlanır.
              </p>
              <input type="hidden" name="institutionId" value={institutionId} />
              <label className="ea-review-field">
                Puan (1–5)
                <select className="ea-review-input" name="rating" required defaultValue="5">
                  {[5, 4, 3, 2, 1].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ea-review-field">
                Yorumunuz
                <textarea
                  className="ea-review-input"
                  name="reviewText"
                  rows={4}
                  required
                  minLength={10}
                  maxLength={1000}
                  placeholder="Deneyiminizi kısaca yazın (en az 10 karakter)"
                />
              </label>
              <button type="submit" className="ea-button ea-button--primary" disabled={pending}>
                {pending ? "Gönderiliyor…" : "Yorumu gönder"}
              </button>
              {state.message ? (
                <p
                  className="ea-review-status"
                  role="status"
                  data-tone={state.ok ? "info" : "error"}
                >
                  {state.message}
                </p>
              ) : null}
            </form>
          ) : (
            <p className="ea-admin-muted">
              Yorum yazmak için <a href={loginHref}>veli girişi</a> yapın.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
