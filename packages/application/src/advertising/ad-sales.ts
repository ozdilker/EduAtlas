import {
  AD_UNLIMITED_QUOTA,
  type AdApplication,
  type AdCampaign,
  type AdPackage,
  type AdSlot,
  adPackageTotalKurus,
  createAdCampaign,
  findAdPackage,
} from "@eduatlas/domain";
import { buildPaytrUserBasket, verifyPaytrNotificationHash } from "../billing/paytr-crypto";
import type { PaytrTokenGateway } from "../billing/paytr-token-gateway";
import type { AdRepository } from "./ad-repository";
import type { AdSalesRepository } from "./ad-sales-repository";

/** Running campaigns allowed per slot and city; the home slot is counted nationwide. */
export const AD_SLOT_LIMIT = 4;
export const AD_HOME_SLOT_LIMIT = 3;
/** An unpaid order keeps its place this long. */
export const AD_ORDER_HOLD_MS = 3_600_000;

const DAY_MS = 86_400_000;

type Placement = Readonly<{ slots: readonly AdSlot[]; cityId?: string | undefined }>;

/** Returns the first slot with no room for the new placement, or null. */
export function findFullAdSlot(running: readonly Placement[], next: Placement): AdSlot | null {
  for (const slot of next.slots) {
    const inSlot = running.filter((r) => r.slots.includes(slot));
    if (slot === "home") {
      if (inSlot.length >= AD_HOME_SLOT_LIMIT) return slot;
      continue;
    }
    const nationwide = inSlot.filter((r) => !r.cityId).length;
    const perCity = new Map<string, number>();
    for (const r of inSlot) {
      if (r.cityId) perCity.set(r.cityId, (perCity.get(r.cityId) ?? 0) + 1);
    }
    const local = next.cityId ? (perCity.get(next.cityId) ?? 0) : Math.max(0, ...perCity.values());
    if (nationwide + local >= AD_SLOT_LIMIT) return slot;
  }
  return null;
}

export type SubmitAdApplicationInput = Readonly<{
  id: string;
  institutionId: string;
  institutionName: string;
  ownerEmail: string;
  /** The institution's own city and type; the package decides which of them apply. */
  cityId: string;
  category: string;
  packageCode: string;
  imageDesktop: string;
  imageMobile?: string | undefined;
  imageSquare?: string | undefined;
  alt: string;
  targetUrl: string;
}>;

function requirePackage(code: string): AdPackage {
  const item = findAdPackage(code);
  if (!item) throw new Error("Reklam paketi bulunamadı.");
  return item;
}

function toCampaign(application: AdApplication, now: Date): AdCampaign {
  const item = requirePackage(application.packageCode);
  return createAdCampaign({
    id: `ad_${application.id}`,
    name: `${application.institutionName} (${item.name})`,
    slots: item.slots,
    imageDesktop: application.imageDesktop,
    ...(application.imageMobile ? { imageMobile: application.imageMobile } : {}),
    ...(application.imageSquare ? { imageSquare: application.imageSquare } : {}),
    alt: application.alt,
    targetUrl: application.targetUrl,
    ...(application.cityId ? { cityId: application.cityId } : {}),
    ...(application.category ? { category: application.category } : {}),
    quota: AD_UNLIMITED_QUOTA,
    startsAt: now.toISOString(),
    endsAt: new Date(now.getTime() + item.days * DAY_MS).toISOString(),
  });
}

export async function submitAdApplication(
  input: SubmitAdApplicationInput,
  deps: { sales: AdSalesRepository; now: Date },
): Promise<AdApplication> {
  const item = requirePackage(input.packageCode);
  if (!input.alt.trim()) throw new Error("Görsel açıklaması gerekli.");
  if (!/^https:\/\/[^\s]+$/i.test(input.targetUrl.trim())) {
    throw new Error("Hedef adres https:// ile başlamalı.");
  }
  if (item.slots.includes("institution_side") && !input.imageSquare) {
    throw new Error("Bu paket için 300×250 görsel de gerekli.");
  }
  const open = (await deps.sales.listApplications({ institutionId: input.institutionId })).filter(
    (a) => a.status === "pending_review",
  );
  if (open.length > 0) throw new Error("Onay bekleyen bir başvurunuz zaten var.");

  const application: AdApplication = Object.freeze({
    id: input.id,
    institutionId: input.institutionId,
    institutionName: input.institutionName,
    ownerEmail: input.ownerEmail,
    packageCode: item.code,
    ...(item.targeting !== "none" ? { cityId: input.cityId } : {}),
    ...(item.targeting === "city-category" ? { category: input.category } : {}),
    imageDesktop: input.imageDesktop,
    ...(input.imageMobile ? { imageMobile: input.imageMobile } : {}),
    ...(input.imageSquare ? { imageSquare: input.imageSquare } : {}),
    alt: input.alt.trim(),
    targetUrl: input.targetUrl.trim(),
    status: "pending_review",
    createdAt: deps.now.toISOString(),
  });
  // Rejects unsupported image locations before anything is stored.
  toCampaign(application, deps.now);
  await deps.sales.saveApplication(application);
  return application;
}

export async function reviewAdApplication(
  input: { id: string; approve: boolean; note?: string },
  deps: { sales: AdSalesRepository },
): Promise<AdApplication> {
  const application = await deps.sales.getApplication(input.id);
  if (!application) throw new Error("Başvuru bulunamadı.");
  if (application.status !== "pending_review") throw new Error("Başvuru zaten değerlendirilmiş.");
  const note = input.note?.trim();
  const reviewed: AdApplication = {
    ...application,
    status: input.approve ? "approved" : "rejected",
    ...(note ? { reviewNote: note } : {}),
  };
  await deps.sales.saveApplication(reviewed);
  return reviewed;
}

export async function startAdCheckout(
  input: {
    applicationId: string;
    institutionId: string;
    merchantOid: string;
    email: string;
    userName: string;
    userPhone: string;
    userAddress: string;
    userIp: string;
    merchantOkUrl: string;
    merchantFailUrl: string;
  },
  deps: { sales: AdSalesRepository; ads: AdRepository; paytr: PaytrTokenGateway; now: Date },
): Promise<{ merchantOid: string; iframeToken: string }> {
  const application = await deps.sales.getApplication(input.applicationId);
  if (!application || application.institutionId !== input.institutionId) {
    throw new Error("Başvuru bulunamadı.");
  }
  if (application.status !== "approved") throw new Error("Bu başvuru ödemeye açık değil.");
  const item = requirePackage(application.packageCode);

  const running: Placement[] = (await deps.ads.listAll()).filter(
    (c) => c.active && Date.parse(c.endsAt) > deps.now.getTime(),
  );
  const holdSince = new Date(deps.now.getTime() - AD_ORDER_HOLD_MS).toISOString();
  for (const order of await deps.sales.listPendingOrders(holdSince)) {
    if (order.applicationId === application.id) continue;
    const held = await deps.sales.getApplication(order.applicationId);
    const heldPackage = held && findAdPackage(held.packageCode);
    if (held && heldPackage) running.push({ slots: heldPackage.slots, cityId: held.cityId });
  }
  if (findFullAdSlot(running, { slots: item.slots, cityId: application.cityId })) {
    throw new Error("Bu paketin reklam alanları şu anda dolu. Lütfen daha sonra tekrar deneyin.");
  }

  const amountKurus = adPackageTotalKurus(item);
  await deps.sales.saveOrder({
    merchantOid: input.merchantOid,
    applicationId: application.id,
    institutionId: application.institutionId,
    amountKurus,
    status: "pending",
    createdAt: deps.now.toISOString(),
  });
  const iframeToken = await deps.paytr.getIframeToken({
    merchantOid: input.merchantOid,
    email: input.email,
    paymentAmountKurus: amountKurus,
    userBasket: buildPaytrUserBasket(`Reklam ${item.name} ${item.days} gün`, amountKurus / 100),
    userName: input.userName,
    userAddress: input.userAddress,
    userPhone: input.userPhone,
    userIp: input.userIp,
    merchantOkUrl: input.merchantOkUrl,
    merchantFailUrl: input.merchantFailUrl,
  });
  return { merchantOid: input.merchantOid, iframeToken };
}

export async function handleAdPaytrNotification(
  input: {
    merchantOid: string;
    status: string;
    totalAmount: string;
    hash: string;
    merchantSalt: string;
    merchantKey: string;
  },
  deps: { sales: AdSalesRepository; now: Date },
): Promise<{ kind: "ok" | "bad_hash" | "order_not_found" | "amount_mismatch" }> {
  if (!verifyPaytrNotificationHash(input)) return { kind: "bad_hash" };
  if (input.status !== "success") {
    const failed = await deps.sales.markOrderFailed(input.merchantOid);
    return { kind: failed };
  }
  const result = await deps.sales.activatePaidOrder({
    merchantOid: input.merchantOid,
    totalAmountKurus: Number.parseInt(input.totalAmount, 10),
    buildCampaign: (application) => toCampaign(application, deps.now),
  });
  if (result === "activated" || result === "already_paid") return { kind: "ok" };
  return { kind: result };
}
