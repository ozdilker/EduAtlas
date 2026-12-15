import { summarizePhoneReveals } from "@eduatlas/application/contact-access";
import type { OwnerPhoneRevealsView } from "@eduatlas/ui";
import { getPhoneRevealRepository } from "@/server/leads/phone-reveal-repository";

/** Reads at most this many events: enough for a 30-day summary, bounded for quota. */
const PHONE_REVEAL_READ_LIMIT = 300;

/** Fail-open: a statistics read must never break the owner's leads page. */
export async function getOwnerPhoneReveals(
  institutionId: string,
): Promise<OwnerPhoneRevealsView | undefined> {
  try {
    const events = await getPhoneRevealRepository().listByInstitution(
      institutionId,
      PHONE_REVEAL_READ_LIMIT,
    );
    const summary = summarizePhoneReveals(events, new Date());
    return { ...summary, recent: [...summary.recent] };
  } catch {
    return undefined;
  }
}
