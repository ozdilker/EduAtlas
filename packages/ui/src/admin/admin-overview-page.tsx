import type { ApproveInstitutionClaimAction } from "./admin-acquisition-bulk-toolbar";
import { buildAdminNavItems } from "./admin-nav";
import { AdminOverviewClaims } from "./admin-overview-claims";
import type {
  AdminOverviewClaimView,
  AdminOverviewLeadSummaryView,
  AdminOverviewViewData,
} from "./admin-overview-content";
import { AdminShell } from "./admin-shell";

export type AdminOverviewPageProps = {
  data: AdminOverviewViewData;
  claims: readonly AdminOverviewClaimView[];
  leadSummary: AdminOverviewLeadSummaryView;
  approveClaimAction?: ApproveInstitutionClaimAction;
};

const VISIBLE_LEAD_ROWS = 15;

/**
 * Admin Overview — executive landing dashboard. Claim approval is the one write.
 */
export function AdminOverviewPage({
  data,
  claims,
  leadSummary,
  approveClaimAction,
}: AdminOverviewPageProps) {
  return (
    <AdminShell activeNavId="overview" navItems={buildAdminNavItems(data.navBadges)}>
      <header className="ea-admin-page-header">
        <div>
          <h1 className="ea-admin-page-header__title">{data.title}</h1>
          <p className="ea-admin-page-header__subtitle">{data.subtitle}</p>
        </div>
        <p className="ea-admin-page-header__meta">Güncellendi: {data.generatedAtLabel}</p>
      </header>

      <section
        className="ea-admin-overview__health"
        aria-labelledby="admin-overview-health-heading"
      >
        <h2 id="admin-overview-health-heading" className="ea-admin-section-title">
          Platform sağlığı
        </h2>
        <ul className="ea-admin-overview__stat-grid">
          {data.healthStats.map((stat) => (
            <li key={stat.id}>
              <article className="ea-admin-stat">
                <h3>{stat.label}</h3>
                <p className="ea-admin-stat__value">
                  {stat.href ? <a href={stat.href}>{stat.value}</a> : stat.value}
                </p>
                {stat.hint ? <p className="ea-admin-muted">{stat.hint}</p> : null}
              </article>
            </li>
          ))}
        </ul>
      </section>

      <AdminOverviewClaims claims={claims} approveClaimAction={approveClaimAction} />

      <LeadSummary summary={leadSummary} />

      <section
        className="ea-admin-overview__actions"
        aria-labelledby="admin-overview-actions-heading"
      >
        <h2 id="admin-overview-actions-heading" className="ea-admin-section-title">
          Hızlı işlemler
        </h2>
        <div className="ea-admin-ops__actions-grid">
          {data.quickActions.map((action) => (
            <a key={action.id} className="ea-admin-ops__action" href={action.href}>
              <strong>{action.label}</strong>
              <span className="ea-admin-muted">{action.description}</span>
            </a>
          ))}
        </div>
      </section>

      <div className="ea-admin-overview__layout">
        <div className="ea-admin-overview__activity">
          <h2 id="admin-overview-activity-heading" className="ea-sr-only">
            Son etkinlik
          </h2>
          <ActivityCard
            headingId="admin-overview-latest-institutions"
            title="Son kurumlar"
            empty="Henüz kurum kaydı yok."
            items={data.latestInstitutions}
            footerHref="/admin/acquisition"
            footerLabel="Tüm kurumlara git"
          />
          <ActivityCard
            headingId="admin-overview-latest-imports"
            title="Son içe aktarımlar"
            empty="Yakın zamanda içe aktarım kaydı yok."
            items={data.latestImports}
            footerHref="/admin/import"
            footerLabel="İçe aktarma aracına git"
          />
        </div>

        <aside className="ea-admin-overview__ai" aria-labelledby="admin-overview-ai-heading">
          <header className="ea-admin-overview__ai-header">
            <div>
              <h2 id="admin-overview-ai-heading" className="ea-admin-section-title">
                {data.aiPanel.title}
              </h2>
              <p className="ea-admin-muted">{data.aiPanel.description}</p>
            </div>
            <p className="ea-admin-overview__ai-meta">
              {data.aiPanel.agentCount} ajan · yalnızca öneri
            </p>
          </header>

          {data.aiRecommendations.length === 0 ? (
            <p className="ea-admin-muted" role="status">
              Şu an için AI önerisi yok. Kuyruklar ve kalite kuralları tetiklendiğinde burada
              görünür.
            </p>
          ) : (
            <ul className="ea-admin-overview__ai-list">
              {data.aiRecommendations.map((item) => (
                <li key={item.id} className="ea-admin-overview__ai-item">
                  <div className="ea-admin-overview__ai-item-top">
                    <h3 className="ea-admin-overview__ai-item-title">{item.title}</h3>
                    <span className="ea-admin-pill">{item.priorityLabel}</span>
                  </div>
                  <p className="ea-admin-overview__ai-item-message">{item.message}</p>
                  <div className="ea-admin-overview__ai-item-meta">
                    <span>{item.agentLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.ruleId}</span>
                  </div>
                  <a href={item.href} className="ea-admin-overview__ai-link">
                    İncele
                  </a>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </AdminShell>
  );
}

function ActivityCard({
  headingId,
  title,
  empty,
  items,
  footerHref,
  footerLabel,
}: {
  headingId: string;
  title: string;
  empty: string;
  items: AdminOverviewViewData["latestInstitutions"];
  footerHref: string;
  footerLabel: string;
}) {
  return (
    <section className="ea-admin-ops__card" aria-labelledby={headingId}>
      <h2 id={headingId} className="ea-admin-section-title">
        {title}
      </h2>
      {items.length === 0 ? (
        <p className="ea-admin-muted" role="status">
          {empty}
        </p>
      ) : (
        <ul className="ea-admin-bucket-list">
          {items.map((item) => (
            <li key={item.id}>
              <span>
                <a href={item.href} target="_blank" rel="noopener">
                  {item.title}
                </a>
                <span className="ea-admin-muted"> · {item.meta}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <a href={footerHref}>{footerLabel}</a>
    </section>
  );
}

function LeadSummary({ summary }: { summary: AdminOverviewLeadSummaryView }) {
  const stats = [
    { label: "Toplam talep", value: summary.total },
    { label: "E-postayla iletilen", value: summary.emailed },
    { label: "Kurum panelinde görülen", value: summary.inPanel },
    { label: "İletilmeyen", value: summary.undelivered },
  ];

  return (
    <section className="ea-admin-ops__card" aria-labelledby="admin-overview-leads-heading">
      <h2 id="admin-overview-leads-heading" className="ea-admin-section-title">
        Bilgi talepleri
      </h2>
      <ul className="ea-admin-overview__stat-grid">
        {stats.map((stat) => (
          <li key={stat.label}>
            <article className="ea-admin-stat">
              <h3>{stat.label}</h3>
              <p className="ea-admin-stat__value">{stat.value}</p>
            </article>
          </li>
        ))}
      </ul>
      <p className="ea-admin-muted">
        Saatte bir yenilenir. Sizin WhatsApp veya telefonla ilettikleriniz bu sayılarda görünmez.
      </p>
      {summary.rows.length === 0 ? (
        <p className="ea-admin-muted">Henüz bilgi talebi yok.</p>
      ) : (
        <>
          <LeadTable rows={summary.rows.slice(0, VISIBLE_LEAD_ROWS)} />
          {summary.rows.length > VISIBLE_LEAD_ROWS ? (
            <details>
              <summary>Diğer {summary.rows.length - VISIBLE_LEAD_ROWS} kurum</summary>
              <LeadTable rows={summary.rows.slice(VISIBLE_LEAD_ROWS)} />
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

function LeadTable({ rows }: { rows: AdminOverviewLeadSummaryView["rows"] }) {
  return (
    <div className="ea-admin-table-wrap">
      <table className="ea-admin-table">
        <thead>
          <tr>
            <th scope="col">Kurum</th>
            <th scope="col">Talep</th>
            <th scope="col">İletilen</th>
            <th scope="col">Durum</th>
            <th scope="col">Son talep</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                {row.href ? (
                  <a href={row.href} target="_blank" rel="noopener">
                    {row.name}
                  </a>
                ) : (
                  row.name
                )}
              </td>
              <td>{row.count}</td>
              <td>{row.delivered}</td>
              <td>{row.statusLabel}</td>
              <td>{row.lastAtLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
