import type { AdSlot } from "./ad-campaign";

export type AdPackageCode = "baslangic" | "standart" | "one-cikan";

export type AdPackage = Readonly<{
  code: AdPackageCode;
  name: string;
  /** Excluding VAT. */
  priceTry: number;
  days: number;
  /** What the campaign is narrowed to, taken from the buying institution. */
  targeting: "none" | "city" | "city-category";
  slots: readonly AdSlot[];
}>;

export const AD_VAT_RATE = 0.2;

export const AD_PACKAGES: readonly AdPackage[] = Object.freeze([
  {
    code: "baslangic",
    name: "Başlangıç",
    priceTry: 750,
    days: 30,
    targeting: "none",
    slots: ["list_inline"],
  },
  {
    code: "standart",
    name: "Standart",
    priceTry: 1400,
    days: 30,
    targeting: "city",
    slots: ["list_inline", "institution_side"],
  },
  {
    code: "one-cikan",
    name: "Öne Çıkan",
    priceTry: 2500,
    days: 30,
    targeting: "city-category",
    slots: ["search_top", "list_inline", "institution_side", "home"],
  },
]);

export function findAdPackage(code: string): AdPackage | undefined {
  return AD_PACKAGES.find((item) => item.code === code);
}

export function adPackageTotalKurus(item: AdPackage): number {
  return Math.round(item.priceTry * (1 + AD_VAT_RATE) * 100);
}
