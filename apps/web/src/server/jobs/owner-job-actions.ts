"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwnerContext } from "../owner/require-owner-context";
import { canPublishJobPostings } from "./access";
import {
  addJobPosting,
  closeJobPosting,
  deleteJobApplication,
  JOB_POSTING_LIFETIME_DAYS,
  MAX_OPEN_JOB_POSTINGS,
} from "./repository";

function done(notice: string): never {
  revalidatePath("/owner/jobs");
  redirect(`/owner/jobs?notice=${encodeURIComponent(notice)}`);
}

export async function createJobPostingAction(formData: FormData): Promise<void> {
  const { institutionId } = await requireOwnerContext();
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();

  if (!(await canPublishJobPostings(institutionId))) {
    done("İş ilanı yayınlamak için Pro veya Premium paket gerekiyor.");
  }
  if (title.length < 3 || title.length > 100 || description.length < 20) {
    done("Pozisyon adı en az 3, açıklama en az 20 karakter olmalı.");
  }

  const now = new Date();
  const added = await addJobPosting(institutionId, {
    id: `job_${crypto.randomUUID().replaceAll("-", "")}`,
    title,
    description: description.slice(0, 2000),
    createdAt: now.toISOString(),
    expiresAt: new Date(
      now.getTime() + JOB_POSTING_LIFETIME_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString(),
  });
  done(
    added
      ? "İlanınız yayında."
      : `Aynı anda en fazla ${MAX_OPEN_JOB_POSTINGS} açık ilan olabilir.`,
  );
}

export async function closeJobPostingAction(formData: FormData): Promise<void> {
  const { institutionId } = await requireOwnerContext();
  await closeJobPosting(institutionId, String(formData.get("postingId") ?? ""));
  done("İlan kapatıldı.");
}

export async function deleteJobApplicationAction(formData: FormData): Promise<void> {
  const { institutionId } = await requireOwnerContext();
  const id = String(formData.get("applicationId") ?? "").trim();
  if (id) await deleteJobApplication(institutionId, id);
  done("Başvuru silindi.");
}
