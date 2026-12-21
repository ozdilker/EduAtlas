import { getButtonClassName } from "../components/button-classes";
import { Container } from "../components/container";
import { OwnerPortalShell } from "./owner-portal-shell";

export type OwnerReviewRow = Readonly<{
  id: string;
  rating: number;
  reviewText: string;
  authorInitials: string;
  createdAtLabel: string;
  replyText?: string;
  replyStatus?: string;
}>;

export type OwnerReviewsPageProps = {
  institutionName: string;
  institutionLogoUrl?: string;
  reviews: readonly OwnerReviewRow[];
  replyAction: (formData: FormData) => Promise<void>;
  statusMessage?: string;
};

export function OwnerReviewsPage({
  institutionName,
  institutionLogoUrl,
  reviews,
  replyAction,
  statusMessage,
}: OwnerReviewsPageProps) {
  return (
    <OwnerPortalShell
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      activeTab="reviews"
    >
      <Container size="xl" className="ea-owner-portal">
        <header className="ea-owner-portal__hero">
          <p className="ea-owner-portal__eyebrow">Kurum paneli</p>
          <h1 className="ea-owner-portal__title">Veli yorumları</h1>
          <p className="ea-owner-portal__description">
            Sayfanızda yayınlanan yorumlar. Her yoruma bir yanıt yazabilirsiniz; yanıtınız onaydan
            sonra görünür.
          </p>
        </header>

        {statusMessage ? <p role="status">{statusMessage}</p> : null}

        {reviews.length === 0 ? (
          <p className="ea-admin-muted">Henüz yayınlanmış bir veli yorumu yok.</p>
        ) : (
          <ul className="ea-profile-parent-reviews__list">
            {reviews.map((review) => (
              <li key={review.id} className="ea-profile-parent-reviews__item">
                <p className="ea-profile-parent-reviews__rating">
                  <span aria-hidden="true">{"★".repeat(review.rating)}</span> {review.rating}/5
                </p>
                <p className="ea-profile-parent-reviews__text">{review.reviewText}</p>
                <p className="ea-profile-parent-reviews__meta">
                  {review.authorInitials} · {review.createdAtLabel}
                </p>
                {review.replyText && review.replyStatus !== "rejected" ? (
                  <div className="ea-profile-parent-reviews__reply">
                    <p className="ea-profile-parent-reviews__reply-label">
                      {review.replyStatus === "published"
                        ? "Yanıtınız (yayında)"
                        : "Yanıtınız (onay bekliyor)"}
                    </p>
                    <p className="ea-profile-parent-reviews__text">{review.replyText}</p>
                  </div>
                ) : (
                  <form action={replyAction} className="ea-profile-parent-reviews__form">
                    <input type="hidden" name="reviewId" value={review.id} />
                    <label className="ea-review-field">
                      {review.replyStatus === "rejected"
                        ? "Önceki yanıtınız onaylanmadı. Yeni yanıt"
                        : "Yanıtınız"}
                      <textarea
                        className="ea-review-input"
                        name="replyText"
                        rows={3}
                        required
                        minLength={10}
                        maxLength={1000}
                      />
                    </label>
                    <button
                      type="submit"
                      className={getButtonClassName({ variant: "secondary", size: "sm" })}
                    >
                      Yanıtı gönder
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Container>
    </OwnerPortalShell>
  );
}
