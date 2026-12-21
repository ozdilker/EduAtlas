import { buildAdminNavItems } from "./admin-nav";
import { AdminShell } from "./admin-shell";

export type AdminParentReviewRow = Readonly<{
  id: string;
  institutionId: string;
  institutionName: string;
  authorInitials: string;
  replyText?: string;
  rating: number;
  reviewText: string;
  status: string;
  createdAt: string;
  moderatedAt?: string;
}>;

export type AdminParentReviewsPageProps = {
  pending: readonly AdminParentReviewRow[];
  published: readonly AdminParentReviewRow[];
  replies: readonly AdminParentReviewRow[];
  moderateAction: (formData: FormData) => Promise<void>;
  moderateReplyAction: (formData: FormData) => Promise<void>;
  statusMessage?: string;
};

export function AdminParentReviewsPage({
  pending,
  published,
  replies,
  moderateAction,
  moderateReplyAction,
  statusMessage,
}: AdminParentReviewsPageProps) {
  return (
    <AdminShell activeNavId="parent-reviews" navItems={buildAdminNavItems()}>
      <header className="ea-admin-page-header">
        <h1 className="ea-admin-page-title">Veli yorumları</h1>
        <p className="ea-admin-muted">
          Bekleyen yorumları onaylayın veya reddedin. Kurum inceleme kuyruğundan ayrıdır.
        </p>
      </header>

      {statusMessage ? (
        <p className="ea-admin-visuals__status" role="status">
          {statusMessage}
        </p>
      ) : null}

      <section className="ea-admin-visuals__card" style={{ marginBottom: "1.5rem" }}>
        <div className="ea-admin-visuals__body">
          <h2 className="ea-admin-visuals__label">Bekleyen ({pending.length})</h2>
          {pending.length === 0 ? (
            <p className="ea-admin-muted">Bekleyen yorum yok.</p>
          ) : (
            <ul className="ea-admin-visuals__body">
              {pending.map((row) => (
                <li
                  key={row.id}
                  className="ea-admin-visuals__card"
                  style={{ marginBottom: "0.75rem" }}
                >
                  <div className="ea-admin-visuals__body">
                    <p>
                      <strong>{row.rating}/5</strong> · {row.institutionName} · {row.authorInitials}
                    </p>
                    <p>{row.reviewText}</p>
                    <p className="ea-admin-muted">{row.createdAt}</p>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <form action={moderateAction}>
                        <input type="hidden" name="reviewId" value={row.id} />
                        <input type="hidden" name="action" value="publish" />
                        <button type="submit" className="ea-button ea-button--primary">
                          Onayla
                        </button>
                      </form>
                      <form action={moderateAction}>
                        <input type="hidden" name="reviewId" value={row.id} />
                        <input type="hidden" name="action" value="reject" />
                        <button type="submit" className="ea-button">
                          Reddet
                        </button>
                      </form>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="ea-admin-visuals__card" style={{ marginBottom: "1.5rem" }}>
        <div className="ea-admin-visuals__body">
          <h2 className="ea-admin-visuals__label">Bekleyen kurum yanıtları ({replies.length})</h2>
          {replies.length === 0 ? (
            <p className="ea-admin-muted">Bekleyen yanıt yok.</p>
          ) : (
            <ul className="ea-admin-visuals__body">
              {replies.map((row) => (
                <li key={row.id} className="ea-admin-visuals__card">
                  <div className="ea-admin-visuals__body">
                    <p>
                      <strong>{row.institutionName}</strong>
                    </p>
                    <p className="ea-admin-muted">Yorum: {row.reviewText}</p>
                    <p>Yanıt: {row.replyText}</p>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      {(["publish", "reject"] as const).map((action) => (
                        <form key={action} action={moderateReplyAction}>
                          <input type="hidden" name="reviewId" value={row.id} />
                          <input type="hidden" name="action" value={action} />
                          <button
                            type="submit"
                            className={
                              action === "publish" ? "ea-button ea-button--primary" : "ea-button"
                            }
                          >
                            {action === "publish" ? "Yanıtı onayla" : "Reddet"}
                          </button>
                        </form>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="ea-admin-visuals__card">
        <div className="ea-admin-visuals__body">
          <h2 className="ea-admin-visuals__label">Yayında ({published.length})</h2>
          {published.length === 0 ? (
            <p className="ea-admin-muted">Yayınlanmış yorum yok.</p>
          ) : (
            <ul className="ea-admin-visuals__body">
              {published.map((row) => (
                <li
                  key={row.id}
                  className="ea-admin-visuals__card"
                  style={{ marginBottom: "0.75rem" }}
                >
                  <div className="ea-admin-visuals__body">
                    <p>
                      <strong>{row.rating}/5</strong> · {row.institutionName} · {row.authorInitials}
                    </p>
                    <p>{row.reviewText}</p>
                    <form action={moderateAction}>
                      <input type="hidden" name="reviewId" value={row.id} />
                      <input type="hidden" name="action" value="unpublish" />
                      <button type="submit" className="ea-button">
                        Kaldır
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </AdminShell>
  );
}
