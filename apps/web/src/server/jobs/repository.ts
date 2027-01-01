import { getAdminFirestore } from "@eduatlas/firebase/server";

/**
 * Job postings and applications. Postings live in one document per institution, outside the
 * institution document, because institution saves rewrite that document as a whole.
 */
const POSTINGS = "institution_job_postings";
const APPLICATIONS = "job_applications";

export const MAX_OPEN_JOB_POSTINGS = 5;
export const JOB_POSTING_LIFETIME_DAYS = 60;
const APPLICATION_LIST_LIMIT = 200;

export type JobPosting = Readonly<{
  id: string;
  title: string;
  description: string;
  createdAt: string;
  expiresAt: string;
  closedAt?: string;
}>;

export type JobApplication = Readonly<{
  id: string;
  institutionId: string;
  postingId: string;
  postingTitle: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  consentAcceptedAt: string;
  createdAt: string;
}>;

export function isOpenJobPosting(posting: JobPosting, now = new Date()): boolean {
  return !posting.closedAt && Date.parse(posting.expiresAt) > now.getTime();
}

function readPostings(data: FirebaseFirestore.DocumentData | undefined): JobPosting[] {
  return Array.isArray(data?.postings) ? (data.postings as JobPosting[]) : [];
}

export async function listJobPostings(institutionId: string): Promise<JobPosting[]> {
  const snapshot = await getAdminFirestore().collection(POSTINGS).doc(institutionId).get();
  return readPostings(snapshot.data()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Returns false when the institution already has the maximum number of open postings. */
export async function addJobPosting(institutionId: string, posting: JobPosting): Promise<boolean> {
  const db = getAdminFirestore();
  const ref = db.collection(POSTINGS).doc(institutionId);
  return db.runTransaction(async (transaction) => {
    const postings = readPostings((await transaction.get(ref)).data());
    const open = postings.filter((item) => isOpenJobPosting(item));
    if (open.length >= MAX_OPEN_JOB_POSTINGS) return false;
    // Keep a short history of closed postings so the document stays small.
    const closed = postings.filter((item) => !isOpenJobPosting(item)).slice(-20);
    transaction.set(ref, {
      postings: [...closed, ...open, posting],
      updatedAt: posting.createdAt,
    });
    return true;
  });
}

export async function closeJobPosting(institutionId: string, postingId: string): Promise<void> {
  const db = getAdminFirestore();
  const ref = db.collection(POSTINGS).doc(institutionId);
  await db.runTransaction(async (transaction) => {
    const postings = readPostings((await transaction.get(ref)).data());
    const now = new Date().toISOString();
    transaction.set(ref, {
      postings: postings.map((item) =>
        item.id === postingId && !item.closedAt ? { ...item, closedAt: now } : item,
      ),
      updatedAt: now,
    });
  });
}

export async function saveJobApplication(application: JobApplication): Promise<void> {
  const { id, ...data } = application;
  await getAdminFirestore().collection(APPLICATIONS).doc(id).create(data);
}

export async function listJobApplications(institutionId: string): Promise<JobApplication[]> {
  const snapshot = await getAdminFirestore()
    .collection(APPLICATIONS)
    .where("institutionId", "==", institutionId)
    .limit(APPLICATION_LIST_LIMIT)
    .get();
  return snapshot.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as Omit<JobApplication, "id">) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Deletes only an application that belongs to the given institution. */
export async function deleteJobApplication(institutionId: string, id: string): Promise<void> {
  const ref = getAdminFirestore().collection(APPLICATIONS).doc(id);
  const snapshot = await ref.get();
  if (snapshot.data()?.institutionId === institutionId) await ref.delete();
}
