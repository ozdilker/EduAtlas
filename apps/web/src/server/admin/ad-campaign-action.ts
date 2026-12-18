"use server";

import { createCampaignWithCapacity } from "@eduatlas/application";
import { AD_SLOTS } from "@eduatlas/domain";
import { redirect } from "next/navigation";
import { clearCampaignCache, getAdRepository } from "@/server/advertising/repository";
import { requireAdminSession } from "@/server/auth/current-session";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function createAdCampaignAction(formData: FormData): Promise<void> {
  await requireAdminSession();
  const imageMobile = text(formData, "imageMobile");
  const cityId = text(formData, "cityId");
  const category = text(formData, "category");
  let notice = "Kampanya kaydedildi.";
  try {
    await createCampaignWithCapacity(
      {
        id: `ad_${Date.now().toString(36)}`,
        name: text(formData, "name"),
        slots: AD_SLOTS.filter((slot) => formData.get(slot) === "1"),
        imageDesktop: text(formData, "imageDesktop"),
        ...(imageMobile ? { imageMobile } : {}),
        alt: text(formData, "alt"),
        targetUrl: text(formData, "targetUrl"),
        ...(cityId ? { cityId } : {}),
        ...(category ? { category } : {}),
        quota: Number(text(formData, "quota")),
        startsAt: new Date(`${text(formData, "startsAt")}T00:00:00+03:00`).toISOString(),
        endsAt: new Date(`${text(formData, "endsAt")}T23:59:59+03:00`).toISOString(),
      },
      { ads: getAdRepository(), now: new Date() },
    );
    clearCampaignCache();
  } catch (error) {
    notice = error instanceof Error ? error.message : "Kampanya kaydedilemedi.";
  }
  redirect(`/admin/ads?notice=${encodeURIComponent(notice)}`);
}

export async function toggleAdCampaignAction(formData: FormData): Promise<void> {
  await requireAdminSession();
  await getAdRepository().setActive(text(formData, "id"), formData.get("active") === "1");
  clearCampaignCache();
  redirect("/admin/ads");
}
