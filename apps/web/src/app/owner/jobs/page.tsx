import { createInstitutionId } from "@eduatlas/domain";
import { OwnerJobsPage } from "@eduatlas/ui";
import { redirect } from "next/navigation";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { canPublishJobPostings } from "@/server/jobs/access";
import {
  closeJobPostingAction,
  createJobPostingAction,
  deleteJobApplicationAction,
} from "@/server/jobs/owner-job-actions";
import { isOpenJobPosting, listJobApplications, listJobPostings } from "@/server/jobs/repository";
import { requireOwnerContext } from "@/server/owner/require-owner-context";

export const dynamic = "force-dynamic";

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" }).format(
    new Date(iso),
  );

export default async function OwnerJobsRoute({
  searchParams,
}: {
  searchParams?: Promise<{ notice?: string }>;
}) {
  const { institutionId } = await requireOwnerContext();
  const institutions = await getInstitutionRepository();
  const [institution, canPublish, postings, applications, params] = await Promise.all([
    institutions.getById(createInstitutionId(institutionId)),
    canPublishJobPostings(institutionId),
    listJobPostings(institutionId),
    listJobApplications(institutionId),
    searchParams,
  ]);
  if (!institution) {
    redirect("/owner/onboarding?reason=missing_institution");
  }

  return (
    <OwnerJobsPage
      institutionName={institution.name}
      {...(institution.logoUrl ? { institutionLogoUrl: institution.logoUrl } : {})}
      canPublish={canPublish}
      postings={postings
        .filter((posting) => isOpenJobPosting(posting))
        .map((posting) => ({
          id: posting.id,
          title: posting.title,
          description: posting.description,
          expiresAtLabel: formatDate(posting.expiresAt),
        }))}
      applications={applications.map((application) => ({
        id: application.id,
        postingTitle: application.postingTitle,
        name: application.name,
        phone: application.phone,
        email: application.email,
        message: application.message,
        createdAtLabel: formatDate(application.createdAt),
      }))}
      createAction={createJobPostingAction}
      closeAction={closeJobPostingAction}
      deleteApplicationAction={deleteJobApplicationAction}
      {...(params?.notice ? { statusMessage: params.notice.slice(0, 200) } : {})}
    />
  );
}
