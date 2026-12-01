/**
 * Placeholder spam protection gate (honeypot / bot signals).
 * Returns true when the submission should be rejected as spam.
 */
export function isLeadSpamSubmission(input: { honeypot?: string }): boolean {
  return Boolean(input.honeypot?.trim());
}
