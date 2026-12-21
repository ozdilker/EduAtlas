import {
  AD_PACKAGES,
  adPackageTotalKurus,
  DEFAULT_ORGANIZATION_CONTACT_EMAIL,
} from "@eduatlas/domain";
import { Container } from "@eduatlas/ui";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Reklam verin | EduAtlas",
  description: "EduAtlas'ta kurumunuzu velilere gösterin: reklam paketleri, fiyatlar ve kurallar.",
  alternates: { canonical: "/reklam" },
};

const money = new Intl.NumberFormat("tr-TR");

const PLACES = {
  none: "Tüm şehirlerde, liste aralarında.",
  city: "Kurumunuzun şehrinde, liste aralarında ve kurum sayfalarında.",
  "city-category":
    "Kurumunuzun şehrinde ve türünde tüm reklam alanlarında; ana sayfada ise herkese.",
} as const;

export default function AdvertisingRoute() {
  return (
    <Container size="md">
      <h1>EduAtlas'ta reklam verin</h1>
      <p>
        Sayfasını sahiplenmiş kurumlar kurum panelindeki <a href="/owner/ads">Reklam</a> bölümünden
        başvurabilir. Başvurunuz onaylandıktan sonra kartla ödersiniz; reklam 30 gün yayınlanır.
      </p>
      <h2>Paketler</h2>
      <ul>
        {AD_PACKAGES.map((item) => (
          <li key={item.code}>
            <strong>{item.name}</strong>: {money.format(item.priceTry)} TL + KDV (
            {money.format(adPackageTotalKurus(item) / 100)} TL), {item.days} gün.{" "}
            {PLACES[item.targeting]}
          </li>
        ))}
      </ul>
      <p>
        Her alanda sınırlı sayıda reklam yayınlanır ve gösterim sırayla paylaşılır. Belirli bir
        gösterim veya tıklama sayısı taahhüt edilmez.
      </p>
      <h2>Kurallar</h2>
      <ul>
        <li>Reklamlar "Reklam" etiketiyle gösterilir.</li>
        <li>Yanıltıcı, kanıtlanamayan başarı veya fiyat iddiası içeren görseller kabul edilmez.</li>
        <li>Siyasi, yetişkinlere yönelik veya eğitimle ilgisiz içerik kabul edilmez.</li>
        <li>Öğrenci fotoğrafı kullanılacaksa gerekli izinler reklam verenin sorumluluğundadır.</li>
        <li>Kurallara aykırı reklam yayından kaldırılabilir.</li>
      </ul>
      <p>
        Kurum paneliniz yoksa veya sorunuz varsa{" "}
        <a href={`mailto:${DEFAULT_ORGANIZATION_CONTACT_EMAIL}`}>
          {DEFAULT_ORGANIZATION_CONTACT_EMAIL}
        </a>{" "}
        adresine yazın.
      </p>
    </Container>
  );
}
