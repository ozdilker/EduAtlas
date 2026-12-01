/**
 * Contact field writes shared by institution saves and the private-contact migration.
 * `undefined` means the caller did not send the field.
 * `null` or a blank string means the caller cleared it.
 * Phone and WhatsApp are trimmed. Email is trimmed and lowercased.
 */
export type InstitutionContactChannels = Readonly<{
  readonly phone?: string;
  readonly email?: string;
  readonly whatsappNumber?: string;
}>;

export type InstitutionContactWrite = Readonly<{
  readonly phone?: string | null;
  readonly email?: string | null;
  readonly whatsappNumber?: string | null;
}>;

export function normalizeContactPhone(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function normalizeContactEmail(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim().toLowerCase();
  return trimmed ? trimmed : undefined;
}

export function hasInstitutionContactWrite(write: InstitutionContactWrite | undefined): boolean {
  if (!write) return false;
  return write.phone !== undefined || write.email !== undefined || write.whatsappNumber !== undefined;
}

export function applyInstitutionContactWrite(
  current: InstitutionContactChannels,
  write: InstitutionContactWrite,
): InstitutionContactChannels {
  return {
    phone: applyField(current.phone, write.phone, normalizeContactPhone),
    email: applyField(current.email, write.email, normalizeContactEmail),
    whatsappNumber: applyField(current.whatsappNumber, write.whatsappNumber, normalizeContactPhone),
  };
}

export function hasAnyContactChannel(contact: InstitutionContactChannels): boolean {
  return Boolean(contact.phone || contact.email || contact.whatsappNumber);
}

function applyField(
  current: string | undefined,
  next: string | null | undefined,
  normalize: (value: string | null | undefined) => string | undefined,
): string | undefined {
  if (next === undefined) {
    return normalize(current);
  }
  return normalize(next);
}
