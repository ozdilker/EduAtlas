import { cn } from "../lib/cn";

export type OwnerPhoneRevealsView = {
  today: number;
  last7Days: number;
  last30Days: number;
  /** ISO timestamps, newest first. */
  recent: string[];
};

export type OwnerPhoneRevealsSectionProps = {
  data: OwnerPhoneRevealsView;
  className?: string;
};

const TIME_FORMAT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

function formatRevealTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : TIME_FORMAT.format(date);
}

/**
 * Anonymous count of parents who asked to see the institution's phone number.
 */
export function OwnerPhoneRevealsSection({ data, className }: OwnerPhoneRevealsSectionProps) {
  const items = [
    { id: "today", label: "Bugün", value: data.today },
    { id: "week", label: "Son 7 gün", value: data.last7Days },
    { id: "month", label: "Son 30 gün", value: data.last30Days },
  ] as const;

  return (
    <section
      className={cn("ea-owner-widget", className)}
      aria-labelledby="owner-phone-reveals-heading"
    >
      <h2 id="owner-phone-reveals-heading" className="ea-owner-widget__title">
        Telefonunuzu görmek isteyenler
      </h2>
      <p className="ea-owner-widget__meta">
        Sayfanızda &ldquo;Telefonu Görüntüle&rdquo; düğmesine basan velilerin sayısı. Veli bilgisi
        paylaşılmaz; aynı kişi aynı gün bir kez sayılır.
      </p>
      <ul className="ea-owner-stat-grid">
        {items.map((item) => (
          <li key={item.id} className="ea-owner-stat-grid__item">
            <p className="ea-owner-stat-grid__value">{item.value}</p>
            <p className="ea-owner-stat-grid__label">{item.label}</p>
          </li>
        ))}
      </ul>
      {data.recent.length > 0 ? (
        <ul className="ea-owner-widget__meta">
          {data.recent.map((iso) => (
            <li key={iso}>{formatRevealTime(iso)}</li>
          ))}
        </ul>
      ) : (
        <p className="ea-owner-widget__meta">Henüz telefon görüntüleme olmadı.</p>
      )}
    </section>
  );
}
