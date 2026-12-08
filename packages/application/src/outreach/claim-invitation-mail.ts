import { renderMailBodyBlock, renderMailDocument, resolveMailLogoUrl } from "../mail-design";
import type { RenderedEmail } from "../notifications/email-templates";
import { applyMailTokens } from "./apply-mail-tokens";

export const CLAIM_INVITATION_CTA_LABEL = "Sayfanızı görün";

export const CLAIM_INVITATION_DEFAULT_BODY_LINES: readonly string[] = Object.freeze([
  "Merhaba,",
  "{{institutionName}} için EduAtlas'ta bir tanıtım sayfası yayında. EduAtlas, velilerin özel eğitim kurumlarını aradığı bir rehber.",
]);

const CLOSING_LINES = Object.freeze([
  "Bilgileriniz eksik ya da eski olabilir. Sayfanızı ücretsiz sahiplenirseniz onaydan sonra:",
  "• Bilgilerinizi kendiniz güncellersiniz.",
  "• Velilerden gelen bilgi taleplerini panelinizden takip edersiniz (ücretsiz pakette sayı sınırı vardır).",
  "Sorunuz olursa bu maili yanıtlamanız yeterli.",
  "İlker Özdemir, EduAtlas",
]);

/** Honest sender notice with a reply-based opt-out (there is no unsubscribe page). */
const OPT_OUT_NOTICE =
  'Bu maili kurumunuzun herkese açık e-posta adresine gönderdik. Yeni mail istemiyorsanız "istemiyorum" yazıp yanıtlayın.';

export type RenderClaimInvitationMailInput = Readonly<{
  readonly subject: string;
  readonly preheader: string;
  readonly institutionName: string;
  /** The recipient institution's public page. */
  readonly ctaHref: string;
  /** Intro paragraphs; the benefits, signature and opt-out notice are fixed. */
  readonly bodyLines?: readonly string[];
  /** Visible H1. Defaults to the personalized subject. */
  readonly heroTitle?: string;
  /** Absolute URL for header mark; defaults to production brand asset. */
  readonly logoUrl?: string;
}>;

/**
 * Institution Claim Invitation — Growth Center HTML template composition.
 * Subject, preheader and intro come from campaign draft fields.
 */
export function renderClaimInvitationMail(input: RenderClaimInvitationMailInput): RenderedEmail {
  const tokens = { institutionName: input.institutionName };
  const subject = applyMailTokens(input.subject.trim(), tokens);
  const preheader = applyMailTokens(input.preheader.trim(), tokens);
  const ctaHref = input.ctaHref.trim();
  const introLines = (
    input.bodyLines?.length ? input.bodyLines : CLAIM_INVITATION_DEFAULT_BODY_LINES
  ).map((line) => applyMailTokens(line, tokens));
  const heroTitle = applyMailTokens(input.heroTitle?.trim() || input.subject.trim(), tokens);

  if (!subject) throw new Error("Claim invitation subject is required.");
  if (!preheader) throw new Error("Claim invitation preheader is required.");
  if (!ctaHref) throw new Error("Claim invitation ctaHref is required.");
  if (!heroTitle) throw new Error("Claim invitation hero title is required.");

  const logoUrl = input.logoUrl?.trim() || resolveMailLogoUrl("https://eduatlas.com.tr");

  const bodyHtml = [
    renderMailBodyBlock({
      title: heroTitle,
      bodyLines: introLines,
      ctaLabel: CLAIM_INVITATION_CTA_LABEL,
      ctaHref,
    }),
    renderMailBodyBlock({ bodyLines: CLOSING_LINES }),
  ].join("");

  const text = [
    ...introLines,
    "",
    `${CLAIM_INVITATION_CTA_LABEL}: ${ctaHref}`,
    "",
    ...CLOSING_LINES,
    "",
    OPT_OUT_NOTICE,
  ].join("\n");

  const document = renderMailDocument({
    subject,
    preview: preheader,
    bodyHtml,
    text,
    logoUrl,
    footer: { notice: OPT_OUT_NOTICE },
  });

  return Object.freeze({
    subject,
    html: document.html,
    text: document.text,
  });
}
