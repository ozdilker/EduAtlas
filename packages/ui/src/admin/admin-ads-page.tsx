import { buildAdminNavItems } from "./admin-nav";
import { AdminShell } from "./admin-shell";

export type AdminAdCampaignViewData = {
  id: string;
  name: string;
  slots: string;
  targeting: string;
  dates: string;
  delivered: number;
  quota: number;
  clicks: number;
  active: boolean;
};

export type AdminAdApplicationViewData = {
  id: string;
  institutionName: string;
  packageName: string;
  targetUrl: string;
  alt: string;
  images: string[];
};

export type AdminAdsPageProps = {
  applications: AdminAdApplicationViewData[];
  reviewAction: (formData: FormData) => Promise<void>;
  campaigns: AdminAdCampaignViewData[];
  /** Page views per slot in the last 30 days, counted even when a slot was empty. */
  slotViews: { label: string; views: number }[];
  slots: { key: string; label: string }[];
  notice?: string;
  createAction: (formData: FormData) => Promise<void>;
  toggleAction: (formData: FormData) => Promise<void>;
};

const FIELDS = [
  { name: "name", label: "Kampanya adı", type: "text", required: true },
  { name: "imageDesktop", label: "Görsel (ör. /ads/dosya.png)", type: "text", required: true },
  { name: "imageMobile", label: "Mobil görsel (isteğe bağlı)", type: "text", required: false },
  { name: "alt", label: "Görsel açıklaması", type: "text", required: true },
  { name: "targetUrl", label: "Hedef adres (https://…)", type: "url", required: true },
  { name: "cityId", label: "Şehir (ör. ankara, boş = tümü)", type: "text", required: false },
  { name: "category", label: "Kurum türü (boş = tümü)", type: "text", required: false },
  { name: "quota", label: "Gösterim kotası", type: "number", required: true },
  { name: "startsAt", label: "Başlangıç", type: "date", required: true },
  { name: "endsAt", label: "Bitiş", type: "date", required: true },
] as const;

export function AdminAdsPage({
  applications,
  reviewAction,
  campaigns,
  slotViews,
  slots,
  notice,
  createAction,
  toggleAction,
}: AdminAdsPageProps) {
  return (
    <AdminShell activeNavId="ads" navItems={buildAdminNavItems()}>
      <header className="ea-admin-page-header">
        <h1 className="ea-admin-page-title">Reklamlar</h1>
        <p className="ea-admin-muted">
          Son 30 günde reklam alanı görüntülenmesi:{" "}
          {slotViews.map((slot) => `${slot.label} ${slot.views}`).join(" · ")}
        </p>
      </header>
      {notice ? (
        <p className="ea-admin-visuals__status" role="status">
          {notice}
        </p>
      ) : null}

      {applications.length > 0 ? (
        <ul className="ea-admin-visuals__grid">
          {applications.map((application) => (
            <li key={application.id} className="ea-admin-visuals__card">
              <div className="ea-admin-visuals__body">
                <h2 className="ea-admin-visuals__label">
                  Onay bekliyor: {application.institutionName} ({application.packageName})
                </h2>
                <p className="ea-admin-muted">{application.alt}</p>
                <p>
                  <a href={application.targetUrl} target="_blank" rel="noopener noreferrer">
                    {application.targetUrl}
                  </a>
                </p>
                {application.images.map((src) => (
                  <img key={src} src={src} alt={application.alt} style={{ maxWidth: "100%" }} />
                ))}
                <form action={reviewAction}>
                  <input type="hidden" name="id" value={application.id} />
                  <label className="ea-admin-visuals__hint">
                    Not (kuruma iletilir)
                    <input className="ea-review-input" name="note" />
                  </label>
                  <button
                    type="submit"
                    name="decision"
                    value="approve"
                    className="ea-button ea-button--primary"
                  >
                    Onayla
                  </button>{" "}
                  <button
                    type="submit"
                    name="decision"
                    value="reject"
                    className="ea-button ea-button--secondary"
                  >
                    Reddet
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="ea-admin-visuals__grid">
        {campaigns.map((campaign) => (
          <li key={campaign.id} className="ea-admin-visuals__card">
            <div className="ea-admin-visuals__body">
              <h2 className="ea-admin-visuals__label">
                {campaign.name}{" "}
                <span className="ea-admin-muted">({campaign.active ? "yayında" : "durdu"})</span>
              </h2>
              <p className="ea-admin-muted">
                {campaign.slots} · {campaign.targeting} · {campaign.dates}
              </p>
              <p>
                Gösterim {campaign.delivered}
                {campaign.quota ? ` / ${campaign.quota}` : ""} · Tıklama {campaign.clicks} · Oran %
                {campaign.delivered
                  ? ((campaign.clicks / campaign.delivered) * 100).toFixed(2)
                  : "0.00"}
              </p>
              <form action={toggleAction}>
                <input type="hidden" name="id" value={campaign.id} />
                <input type="hidden" name="active" value={campaign.active ? "0" : "1"} />
                <button type="submit" className="ea-button ea-button--primary">
                  {campaign.active ? "Durdur" : "Yayına al"}
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>

      <section className="ea-admin-visuals__card">
        <form action={createAction} className="ea-admin-visuals__body">
          <h2 className="ea-admin-visuals__label">Yeni kampanya</h2>
          {FIELDS.map((field) => (
            <label key={field.name} className="ea-admin-visuals__hint">
              {field.label}
              <input
                className="ea-review-input"
                name={field.name}
                type={field.type}
                required={field.required}
              />
            </label>
          ))}
          <fieldset>
            <legend className="ea-admin-visuals__hint">Reklam alanları</legend>
            {slots.map((slot) => (
              <label key={slot.key} className="ea-admin-visuals__hint">
                <input type="checkbox" name={slot.key} value="1" /> {slot.label}
              </label>
            ))}
          </fieldset>
          <button type="submit" className="ea-button ea-button--primary">
            Kaydet
          </button>
        </form>
      </section>
    </AdminShell>
  );
}
