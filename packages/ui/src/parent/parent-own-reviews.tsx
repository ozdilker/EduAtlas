import { getButtonClassName } from "../components/button-classes";

export type ParentOwnReviewRow = Readonly<{
  id: string;
  institutionName: string;
  href?: string;
  rating: number;
  reviewText: string;
  statusLabel: string;
}>;

export function ParentOwnReviews({
  reviews,
  deleteAction,
}: {
  reviews: readonly ParentOwnReviewRow[];
  deleteAction: (formData: FormData) => Promise<void>;
}) {
  return (
    <section className="ea-parent-profile__section" aria-labelledby="parent-reviews-heading">
      <div className="ea-parent-profile__section-head">
        <div>
          <h2 id="parent-reviews-heading" className="ea-parent-profile__section-title">
            Yorumlarım
          </h2>
          <p className="ea-parent-profile__section-copy">
            {reviews.length === 0
              ? "Henüz yorum yazmadınız. Kurum sayfasından yazabilirsiniz."
              : "Yorumlar onaydan sonra yayınlanır."}
          </p>
        </div>
      </div>
      {reviews.length > 0 ? (
        <ul className="ea-profile-parent-reviews__list">
          {reviews.map((review) => (
            <li key={review.id} className="ea-profile-parent-reviews__item">
              <p className="ea-profile-parent-reviews__text">
                <strong>
                  {review.href ? (
                    <a href={review.href}>{review.institutionName}</a>
                  ) : (
                    review.institutionName
                  )}
                </strong>{" "}
                · {review.rating}/5 · {review.statusLabel}
              </p>
              <p className="ea-profile-parent-reviews__text">{review.reviewText}</p>
              <form action={deleteAction}>
                <input type="hidden" name="reviewId" value={review.id} />
                <button
                  type="submit"
                  className={getButtonClassName({ variant: "secondary", size: "sm" })}
                >
                  Yorumu sil
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
