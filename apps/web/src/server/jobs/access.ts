import { resolveInstitutionBillingAccess } from "@eduatlas/application";
import { BillingEntitlement, entitlementFlag } from "@eduatlas/domain";
import {
  getBillingPlanRepository,
  getInstitutionSubscriptionRepository,
} from "../billing/repository";
import { isOpenJobPosting, type JobPosting, listJobPostings } from "./repository";

export async function canPublishJobPostings(institutionId: string): Promise<boolean> {
  const [billingPlanRepository, subscriptionRepository] = await Promise.all([
    getBillingPlanRepository(),
    getInstitutionSubscriptionRepository(),
  ]);
  const access = await resolveInstitutionBillingAccess(institutionId, {
    billingPlanRepository,
    subscriptionRepository,
  });
  return entitlementFlag(access.entitlements, BillingEntitlement.JobPostings);
}

/** Postings visitors may see: open ones, while the institution's plan still includes them. */
export async function listPublicJobPostings(institutionId: string): Promise<JobPosting[]> {
  const open = (await listJobPostings(institutionId)).filter((item) => isOpenJobPosting(item));
  if (open.length === 0) return [];
  return (await canPublishJobPostings(institutionId)) ? open : [];
}
