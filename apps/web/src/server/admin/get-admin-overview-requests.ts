import { getAdminFirestore } from "@eduatlas/firebase/server";
import type { AdminOverviewClaimView, AdminOverviewLeadSummaryView } from "@eduatlas/ui";
import { unstable_cache } from "next/cache";
import { getClaimRequestRepository } from "../claims/claim-request-repository";
import { getInstitutionRepository } from "../institutions/repository";

const LEAD_LIMIT = 1000;
const CLAIM_LIMIT = 30;

const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "medium",
  timeZone: "Europe/Istanbul",
});

/**
 * Parent information requests per institution, and whether each one reached the institution.
 * Cached for an hour: one refresh reads every request, its institution and the sent invites.
 */
export const getAdminLeadSummary = unstable_cache(
  async (): Promise<AdminOverviewLeadSummaryView> => {
    const db = getAdminFirestore();
    const [leads, sentInvites] = await Promise.all([
      db
        .collection("leads")
        .orderBy("createdAt", "desc")
        .limit(LEAD_LIMIT)
        .select("institutionId", "createdAt")
        .get(),
      db
        .collection("mail_delivery_logs")
        .where("notificationKind", "==", "institution_claim_invite")
        .where("status", "==", "sent")
        .select("leadId")
        .get(),
    ]);
    const emailedLeadIds = new Set(sentInvites.docs.map((doc) => String(doc.get("leadId"))));

    const byInstitution = new Map<string, { count: number; emailed: number; lastAt: string }>();
    for (const doc of leads.docs) {
      const id = String(doc.get("institutionId"));
      const entry = byInstitution.get(id) ?? {
        count: 0,
        emailed: 0,
        lastAt: String(doc.get("createdAt")),
      };
      entry.count += 1;
      if (emailedLeadIds.has(doc.id)) entry.emailed += 1;
      byInstitution.set(id, entry);
    }

    const refs = [...byInstitution.keys()].map((id) => db.collection("institutions").doc(id));
    const institutions = refs.length
      ? await db.getAll(...refs, { fieldMask: ["name", "slug", "claimStatus"] })
      : [];

    let emailed = 0;
    let inPanel = 0;
    const rows = institutions.map((doc) => {
      const entry = byInstitution.get(doc.id) ?? { count: 0, emailed: 0, lastAt: "" };
      const claimed = doc.get("claimStatus") === "claimed";
      const inPanelCount = claimed ? entry.count - entry.emailed : 0;
      emailed += entry.emailed;
      inPanel += inPanelCount;
      const slug = doc.get("slug");
      return {
        id: doc.id,
        name: String(doc.get("name") ?? doc.id),
        href: slug ? `/institutions/${slug}` : null,
        count: entry.count,
        delivered: entry.emailed + inPanelCount,
        statusLabel: claimed
          ? "Kurum panelinde görüyor"
          : entry.emailed === entry.count
            ? "E-postayla iletildi"
            : entry.emailed > 0
              ? "Bir kısmı iletildi"
              : "İletilmedi",
        lastAt: entry.lastAt,
      };
    });
    rows.sort((left, right) => right.count - left.count || right.lastAt.localeCompare(left.lastAt));

    return {
      total: leads.size,
      emailed,
      inPanel,
      undelivered: leads.size - emailed - inPanel,
      rows: rows.map(({ lastAt, ...row }) => ({
        ...row,
        lastAtLabel: lastAt ? dateFormat.format(new Date(lastAt)) : "—",
      })),
    };
  },
  ["admin-lead-summary"],
  { revalidate: 3600 },
);

/** Claim requests, open ones first, with the institution each one asks for. */
export async function getAdminOverviewClaims(): Promise<readonly AdminOverviewClaimView[]> {
  const [claimRequestRepository, institutionRepository] = await Promise.all([
    getClaimRequestRepository(),
    getInstitutionRepository(),
  ]);
  const claims = await claimRequestRepository.listRecent({ limit: CLAIM_LIMIT });

  const rows = await Promise.all(
    claims.map(async (claim) => {
      const institution = await institutionRepository.getById(claim.institutionId);
      return {
        claimRequestId: claim.id.value,
        institutionId: claim.institutionId.value,
        institutionName: institution?.name ?? claim.institutionId.value,
        institutionHref: institution ? `/institutions/${institution.slug}` : null,
        applicantName: claim.applicantName,
        applicantEmail: claim.email,
        applicantPhone: claim.phone,
        message: claim.message ?? "",
        evidenceHref: claim.evidenceUrl?.startsWith("https://") ? claim.evidenceUrl : null,
        status: claim.status,
        createdAtLabel: dateFormat.format(new Date(claim.createdAt)),
      };
    }),
  );

  return rows.sort(
    (left, right) => Number(right.status === "pending") - Number(left.status === "pending"),
  );
}
