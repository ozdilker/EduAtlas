import { getButtonClassName } from "../components/button-classes";
import { Container } from "../components/container";
import { OwnerPortalShell } from "./owner-portal-shell";

export type OwnerJobPostingView = Readonly<{
  id: string;
  title: string;
  description: string;
  expiresAtLabel: string;
}>;

export type OwnerJobApplicationView = Readonly<{
  id: string;
  postingTitle: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  createdAtLabel: string;
}>;

export type OwnerJobsPageProps = {
  institutionName: string;
  institutionLogoUrl?: string;
  canPublish: boolean;
  postings: readonly OwnerJobPostingView[];
  applications: readonly OwnerJobApplicationView[];
  createAction: (formData: FormData) => Promise<void>;
  closeAction: (formData: FormData) => Promise<void>;
  deleteApplicationAction: (formData: FormData) => Promise<void>;
  statusMessage?: string;
};

export function OwnerJobsPage({
  institutionName,
  institutionLogoUrl,
  canPublish,
  postings,
  applications,
  createAction,
  closeAction,
  deleteApplicationAction,
  statusMessage,
}: OwnerJobsPageProps) {
  return (
    <OwnerPortalShell
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      activeTab="jobs"
    >
      <Container size="xl" className="ea-owner-portal">
        <header className="ea-owner-portal__hero">
          <p className="ea-owner-portal__eyebrow">Kurum paneli</p>
          <h1 className="ea-owner-portal__title">İş ilanları</h1>
          <p className="ea-owner-portal__description">
            Açık ilanlarınız kurum sayfanızda görünür ve 60 gün sonra kendiliğinden kapanır.
            Başvurular talep hakkınızdan düşmez.
          </p>
        </header>

        {statusMessage ? <p role="status">{statusMessage}</p> : null}

        {canPublish ? (
          <section className="ea-owner-widget" aria-labelledby="owner-job-new">
            <h2 id="owner-job-new" className="ea-owner-widget__title">
              Yeni ilan
            </h2>
            <form action={createAction} className="ea-profile-parent-reviews__form">
              <label className="ea-review-field">
                Pozisyon
                <input
                  className="ea-review-input"
                  name="title"
                  required
                  minLength={3}
                  maxLength={100}
                  placeholder="Örn. Matematik öğretmeni"
                />
              </label>
              <label className="ea-review-field">
                Açıklama
                <textarea
                  className="ea-review-input"
                  name="description"
                  rows={5}
                  required
                  minLength={20}
                  maxLength={2000}
                  placeholder="Aranan nitelikler, çalışma düzeni"
                />
              </label>
              <button type="submit" className={getButtonClassName({ variant: "primary" })}>
                İlanı yayınla
              </button>
            </form>
          </section>
        ) : (
          <section className="ea-owner-widget">
            <h2 className="ea-owner-widget__title">İlan yayınlamak için paket gerekiyor</h2>
            <p className="ea-owner-widget__description">
              İş ilanı yayınlama Pro ve Premium paketlerde açıktır.
            </p>
            <a className={getButtonClassName({ variant: "primary" })} href="/owner/billing">
              Paketleri gör
            </a>
          </section>
        )}

        <section className="ea-owner-widget" aria-labelledby="owner-job-open">
          <h2 id="owner-job-open" className="ea-owner-widget__title">
            Açık ilanlar
          </h2>
          {postings.length === 0 ? (
            <p className="ea-admin-muted">Açık ilanınız yok.</p>
          ) : (
            <ul className="ea-profile-parent-reviews__list">
              {postings.map((posting) => (
                <li key={posting.id} className="ea-profile-parent-reviews__item">
                  <h3>{posting.title}</h3>
                  <p className="ea-profile-jobs__text">{posting.description}</p>
                  <p className="ea-profile-parent-reviews__meta">
                    {canPublish
                      ? `${posting.expiresAtLabel} tarihine kadar yayında`
                      : "Paketiniz sona erdiği için sayfanızda görünmüyor"}
                  </p>
                  <form action={closeAction}>
                    <input type="hidden" name="postingId" value={posting.id} />
                    <button
                      type="submit"
                      className={getButtonClassName({ variant: "secondary", size: "sm" })}
                    >
                      İlanı kapat
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ea-owner-widget" aria-labelledby="owner-job-applications">
          <h2 id="owner-job-applications" className="ea-owner-widget__title">
            Başvurular
          </h2>
          {applications.length === 0 ? (
            <p className="ea-admin-muted">Henüz başvuru yok.</p>
          ) : (
            <ul className="ea-profile-parent-reviews__list">
              {applications.map((application) => (
                <li key={application.id} className="ea-profile-parent-reviews__item">
                  <h3>{application.name}</h3>
                  <p className="ea-profile-parent-reviews__meta">
                    {application.postingTitle} · {application.createdAtLabel}
                  </p>
                  <p>
                    <a href={`tel:${application.phone}`}>{application.phone}</a>
                    {" · "}
                    <a href={`mailto:${application.email}`}>{application.email}</a>
                  </p>
                  <p className="ea-profile-jobs__text">{application.message}</p>
                  <form action={deleteApplicationAction}>
                    <input type="hidden" name="applicationId" value={application.id} />
                    <button
                      type="submit"
                      className={getButtonClassName({ variant: "secondary", size: "sm" })}
                    >
                      Başvuruyu sil
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Container>
    </OwnerPortalShell>
  );
}
