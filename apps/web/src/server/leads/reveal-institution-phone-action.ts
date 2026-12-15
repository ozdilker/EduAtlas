"use server";

import { revealInstitutionPhone } from "@eduatlas/application/contact-access";
import { createInstitutionId } from "@eduatlas/domain";
import { getInstitutionRepository } from "@/server/institutions/repository";
import { isPublicInstitution } from "@/server/institutions/to-profile-view";
import { readLeadClientKey } from "./lead-rate-limiter";
import { getPhoneRevealRepository } from "./phone-reveal-repository";

export type RevealPhoneActionResult =
  | { readonly ok: true; readonly phone: string; readonly href: string }
  | { readonly ok: false; readonly message: string };

/**
 * "Telefonu Görüntüle": returns the institution's private phone and records an anonymous
 * statistic for the institution. The number is read on the server, never taken from the client.
 */
export async function revealInstitutionPhoneAction(
  institutionId: string,
): Promise<RevealPhoneActionResult> {
  const id = String(institutionId ?? "").trim();
  if (!id) return { ok: false, message: "Telefon bilgisi bulunamadı." };

  try {
    const repository = await getInstitutionRepository();
    const institution = await repository.getById(createInstitutionId(id));
    if (!institution || !isPublicInstitution(institution)) {
      return { ok: false, message: "Telefon bilgisi bulunamadı." };
    }

    const result = await revealInstitutionPhone(
      {
        institutionId: id,
        phone: institution.contact.phone,
        visitorKey: await readLeadClientKey(),
      },
      { phoneRevealRepository: getPhoneRevealRepository() },
    );

    if (result.status === "rate_limited") {
      return { ok: false, message: "Çok fazla deneme yaptınız. Lütfen daha sonra tekrar deneyin." };
    }
    if (result.status === "unavailable") {
      return { ok: false, message: "Telefon bilgisi bulunamadı." };
    }
    return { ok: true, phone: result.phone, href: `tel:${result.phone.replaceAll(/\s+/g, "")}` };
  } catch {
    return { ok: false, message: "Şu anda telefon gösterilemiyor. Lütfen tekrar deneyin." };
  }
}
