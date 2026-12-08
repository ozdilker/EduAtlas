import {
  evaluateInstitutionProfileCompleteness,
  type Institution,
  InstitutionStatus,
  institutionIdAsString,
} from "@eduatlas/domain";
import type { EmailService } from "./email-service";
import { renderEmailTemplate } from "./email-templates";

/** Remembers which institutions were already congratulated. */
export interface ProfileCompletionMailStore {
  /** Atomically reserves the one mail; `false` when it was already reserved. */
  claim(institutionId: string, claimedAt: string): Promise<boolean>;
  /** Gives the reservation back after a failed delivery. */
  release(institutionId: string): Promise<void>;
}

export function createInMemoryProfileCompletionMailStore(): ProfileCompletionMailStore {
  const claimed = new Set<string>();
  return {
    async claim(institutionId) {
      if (claimed.has(institutionId)) return false;
      claimed.add(institutionId);
      return true;
    },
    async release(institutionId) {
      claimed.delete(institutionId);
    },
  };
}

export type SendProfileCompletionEmailResult = Readonly<{
  readonly status: "sent" | "failed" | "skipped";
  readonly skipReason?: "incomplete" | "not_published" | "missing_recipient" | "already_sent";
}>;

/**
 * Congratulates an institution the first time its panel completeness reaches 100%.
 * Never throws: the profile save that triggered it must always succeed.
 */
export async function sendProfileCompletionEmail(
  input: {
    institution: Institution;
    /** Looked up only for complete profiles. */
    resolveRecipient: () => Promise<string | undefined>;
    siteBaseUrl: string;
    mailFrom?: string;
    now?: string;
  },
  deps: { emailService: EmailService; store: ProfileCompletionMailStore },
): Promise<SendProfileCompletionEmailResult> {
  const { institution } = input;
  try {
    if (evaluateInstitutionProfileCompleteness(institution).overallPercentage < 100) {
      return { status: "skipped", skipReason: "incomplete" };
    }
    if (institution.status !== InstitutionStatus.Published) {
      return { status: "skipped", skipReason: "not_published" };
    }
    const to = (await input.resolveRecipient())?.trim();
    if (!to) {
      return { status: "skipped", skipReason: "missing_recipient" };
    }

    const institutionId = institutionIdAsString(institution.id);
    if (!(await deps.store.claim(institutionId, input.now ?? new Date().toISOString()))) {
      return { status: "skipped", skipReason: "already_sent" };
    }

    try {
      const origin = input.siteBaseUrl.replace(/\/+$/, "");
      const rendered = renderEmailTemplate({
        title: "Tebrikler, EduAtlas profiliniz %100 tamamlandı",
        preview: `${institution.name} profili eksiksiz.`,
        bodyLines: [
          "Merhaba,",
          `${institution.name} profilini eksiksiz tamamladı. Emeğiniz için teşekkür ederiz.`,
          "Veliler artık kurumunuzun tanıtımını, programlarını, fotoğraflarını ve olanaklarını tek sayfada görebiliyor.",
          "Sayfanızı web sitenizde ve sosyal medya hesaplarınızda paylaşabilirsiniz.",
        ],
        ctaLabel: "Profilimi görüntüle",
        ctaHref: `${origin}/institutions/${encodeURIComponent(institution.slug)}`,
      });
      await deps.emailService.send({
        ...(input.mailFrom?.trim() ? { from: input.mailFrom.trim() } : {}),
        to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        messageId: `profile_complete_${institutionId}`,
      });
    } catch (error) {
      await deps.store.release(institutionId);
      throw error;
    }
    return { status: "sent" };
  } catch (error) {
    console.warn("[profile-completion-mail] failed", {
      institutionId: institutionIdAsString(institution.id),
      error: error instanceof Error ? error.name : "unknown",
    });
    return { status: "failed" };
  }
}
