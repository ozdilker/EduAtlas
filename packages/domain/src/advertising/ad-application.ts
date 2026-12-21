import type { AdPackageCode } from "./ad-package";

export type AdApplicationStatus = "pending_review" | "approved" | "rejected" | "paid";

/** An institution's request to advertise; becomes a campaign once paid. */
export type AdApplication = Readonly<{
  id: string;
  institutionId: string;
  institutionName: string;
  ownerEmail: string;
  packageCode: AdPackageCode;
  cityId?: string;
  category?: string;
  imageDesktop: string;
  imageMobile?: string;
  imageSquare?: string;
  alt: string;
  targetUrl: string;
  status: AdApplicationStatus;
  reviewNote?: string;
  createdAt: string;
}>;

export type AdOrderStatus = "pending" | "paid" | "failed";

export type AdOrder = Readonly<{
  /** Starts with `AD` so the payment callback can route it. */
  merchantOid: string;
  applicationId: string;
  institutionId: string;
  amountKurus: number;
  status: AdOrderStatus;
  createdAt: string;
}>;

export function isAdMerchantOid(merchantOid: string): boolean {
  return merchantOid.startsWith("AD");
}
