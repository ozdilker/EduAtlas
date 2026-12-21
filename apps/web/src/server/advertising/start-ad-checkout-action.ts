"use server";

import { startAdCheckout } from "@eduatlas/application";
import { createMerchantOid, formatOrganizationAddressForPaytr } from "@eduatlas/domain";
import { headers } from "next/headers";
import { getSeoSiteConfig } from "@/lib/seo-site";
import { createPaytrTokenGateway } from "@/server/billing/paytr-client";
import { isPaytrConfigured } from "@/server/billing/paytr-env";
import { requireOwnerContext } from "@/server/owner/require-owner-context";
import { getPublicOrganizationContact } from "@/server/site/get-public-organization-contact";
import { getAdRepository, getAdSalesRepository } from "./repository";

export async function startAdCheckoutAction(
  applicationId: string,
): Promise<{ ok: true; iframeToken: string } | { ok: false; message: string }> {
  try {
    if (!isPaytrConfigured()) return { ok: false, message: "Ödeme altyapısı hazır değil." };
    const { user, institutionId } = await requireOwnerContext();
    const origin = getSeoSiteConfig().siteUrl.replace(/\/+$/, "");
    const [headerList, contact] = await Promise.all([headers(), getPublicOrganizationContact()]);
    const result = await startAdCheckout(
      {
        applicationId,
        institutionId,
        merchantOid: `AD${createMerchantOid().slice(2)}`,
        email: user.email,
        userName: user.displayName?.trim() || "EduAtlas Kullanıcı",
        userPhone: contact.phone.trim() || "05000000000",
        userAddress: formatOrganizationAddressForPaytr(contact).trim() || "Türkiye",
        userIp: headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
        merchantOkUrl: `${origin}/owner/billing/result?status=ok`,
        merchantFailUrl: `${origin}/owner/billing/result?status=fail`,
      },
      {
        sales: getAdSalesRepository(),
        ads: getAdRepository(),
        paytr: createPaytrTokenGateway(),
        now: new Date(),
      },
    );
    return { ok: true, iframeToken: result.iframeToken };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ödeme başlatılamadı.";
    return { ok: false, message };
  }
}
