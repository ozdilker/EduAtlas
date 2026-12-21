"use server";

import { submitAdApplication } from "@eduatlas/application";
import { createInstitutionId, findAdPackage, getInstitutionTypeSlug } from "@eduatlas/domain";
import { redirect } from "next/navigation";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { getObjectStorage } from "@/server/media/repository";
import { notifyOperator } from "@/server/notifications/notify-operator";
import { requireOwnerContext } from "@/server/owner/require-owner-context";
import { getAdSalesRepository } from "./repository";

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
/** Keeps three files under the hosting request body limit. */
const MAX_BYTES = 1_200_000;

async function upload(
  form: FormData,
  field: string,
  institutionId: string,
): Promise<string | undefined> {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) return undefined;
  const extension = EXTENSIONS[file.type];
  if (!extension) throw new Error("Görseller PNG, JPG veya WebP olmalı.");
  if (file.size > MAX_BYTES) throw new Error("Her görsel en fazla 1 MB olmalı.");
  const storage = await getObjectStorage();
  const put = await storage.put({
    path: `ads/${institutionId}/${Date.now().toString(36)}_${field}.${extension}`,
    contentType: file.type,
    data: new Uint8Array(await file.arrayBuffer()),
    publicReadable: true,
  });
  return put.url;
}

export async function submitAdApplicationAction(formData: FormData): Promise<void> {
  const { user, institutionId } = await requireOwnerContext();
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  let notice = "Başvurunuz alındı. Onaylandığında e-posta göndereceğiz.";
  try {
    const institutions = await getInstitutionRepository();
    const institution = await institutions.getById(createInstitutionId(institutionId));
    if (!institution) throw new Error("Kurum bulunamadı.");
    const imageDesktop = await upload(formData, "imageDesktop", institutionId);
    if (!imageDesktop) throw new Error("Yatay görsel gerekli.");
    const application = await submitAdApplication(
      {
        id: `app_${Date.now().toString(36)}`,
        institutionId,
        institutionName: institution.name,
        ownerEmail: user.email,
        cityId: institution.location.cityId,
        category: getInstitutionTypeSlug(institution.primaryType),
        packageCode: text("packageCode"),
        imageDesktop,
        imageMobile: await upload(formData, "imageMobile", institutionId),
        imageSquare: await upload(formData, "imageSquare", institutionId),
        alt: text("alt"),
        targetUrl: text("targetUrl"),
      },
      { sales: getAdSalesRepository(), now: new Date() },
    );
    await notifyOperator({
      kind: "ad_application",
      applicationId: application.id,
      institutionName: application.institutionName,
      packageName: findAdPackage(application.packageCode)?.name ?? application.packageCode,
    });
  } catch (error) {
    notice = error instanceof Error ? error.message : "Başvuru gönderilemedi.";
  }
  redirect(`/owner/ads?notice=${encodeURIComponent(notice)}`);
}
