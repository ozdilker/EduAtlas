"use client";

import { useState } from "react";
import { getButtonClassName } from "../components/button-classes";
import { Container } from "../components/container";
import { OwnerPortalShell } from "./owner-portal-shell";

export type OwnerAdsPageProps = {
  institutionName: string;
  institutionLogoUrl?: string;
  packages: readonly { code: string; label: string }[];
  applications: readonly {
    id: string;
    packageName: string;
    createdAt: string;
    status: "pending_review" | "approved" | "rejected" | "paid";
    reviewNote?: string;
    stats?: string;
  }[];
  submitAction: (formData: FormData) => Promise<void>;
  onPay: (
    applicationId: string,
  ) => Promise<{ ok: true; iframeToken: string } | { ok: false; message: string }>;
  notice?: string;
};

const STATUS_LABELS = {
  pending_review: "Onay bekliyor",
  approved: "Onaylandı, ödeme bekliyor",
  rejected: "Onaylanmadı",
  paid: "Ödendi",
} as const;

const FILES = [
  { name: "imageDesktop", label: "Yatay görsel, 728×90 (zorunlu)", required: true },
  { name: "imageMobile", label: "Mobil görsel, 320×100 (isteğe bağlı)", required: false },
  {
    name: "imageSquare",
    label: "Kare görsel, 300×250 (Standart ve Öne Çıkan için zorunlu)",
    required: false,
  },
] as const;

export function OwnerAdsPage({
  institutionName,
  institutionLogoUrl,
  packages,
  applications,
  submitAction,
  onPay,
  notice,
}: OwnerAdsPageProps) {
  const [iframeToken, setIframeToken] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  async function pay(id: string) {
    setPaying(true);
    setPayError(null);
    const result = await onPay(id);
    if (result.ok) setIframeToken(result.iframeToken);
    else setPayError(result.message);
    setPaying(false);
  }

  return (
    <OwnerPortalShell
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      activeTab="ads"
    >
      <Container size="xl" className="ea-owner-portal">
        <header className="ea-owner-portal__hero">
          <p className="ea-owner-portal__eyebrow">Kurum paneli</p>
          <h1 className="ea-owner-portal__title">Reklam</h1>
          <p className="ea-owner-portal__description">
            Görselinizi gönderin; onayladıktan sonra ödeme yaparsınız ve reklamınız 30 gün
            yayınlanır. <a href="/reklam">Paketler ve reklam kuralları</a>
          </p>
        </header>

        {notice ? <p role="status">{notice}</p> : null}
        {payError ? <p role="alert">{payError}</p> : null}

        {applications.map((application) => (
          <section key={application.id}>
            <h2>
              {application.packageName} · {application.createdAt}
            </h2>
            <p>{STATUS_LABELS[application.status]}</p>
            {application.reviewNote ? <p>Not: {application.reviewNote}</p> : null}
            {application.stats ? <p>{application.stats}</p> : null}
            {application.status === "approved" ? (
              <button
                type="button"
                className={getButtonClassName({ variant: "primary" })}
                disabled={paying}
                onClick={() => pay(application.id)}
              >
                Ödemeye geç
              </button>
            ) : null}
          </section>
        ))}

        {iframeToken ? (
          <iframe
            title="PayTR ödeme"
            src={`https://www.paytr.com/odeme/guvenli/${iframeToken}`}
            className="ea-owner-billing__pay-iframe"
          />
        ) : null}

        <form action={submitAction}>
          <h2>Yeni başvuru</h2>
          <p>
            <label htmlFor="ad-package">Paket</label>
            <select id="ad-package" name="packageCode" className="ea-review-input">
              {packages.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
          </p>
          {FILES.map((file) => (
            <p key={file.name}>
              <label>
                {file.label}
                <input
                  type="file"
                  name={file.name}
                  accept="image/png,image/jpeg,image/webp"
                  required={file.required}
                  className="ea-review-input"
                />
              </label>
            </p>
          ))}
          <p>
            <label>
              Görseldeki metin
              <input name="alt" required maxLength={120} className="ea-review-input" />
            </label>
          </p>
          <p>
            <label>
              Tıklanınca açılacak adres (https://…)
              <input name="targetUrl" type="url" required className="ea-review-input" />
            </label>
          </p>
          <button type="submit" className={getButtonClassName({ variant: "primary" })}>
            Onaya gönder
          </button>
        </form>
      </Container>
    </OwnerPortalShell>
  );
}
