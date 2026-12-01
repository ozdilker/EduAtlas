import {
  applyInstitutionContactWrite,
  hasInstitutionContactWrite,
  normalizeContactEmail,
  normalizeContactPhone,
  type InstitutionContactChannels,
  type InstitutionContactWrite,
} from "@eduatlas/application";
import type { Institution } from "@eduatlas/domain";
import type { FirestoreInstitutionDocument } from "./firestore-institution-document";

export type PrivateContactDocument = {
  phone?: string;
  email?: string;
  whatsappNumber?: string;
  updatedAt: string;
};

export function contactWriteFromInstitution(institution: Institution): InstitutionContactWrite {
  const write: {
    phone?: string | null;
    email?: string | null;
    whatsappNumber?: string | null;
  } = {};
  if (institution.contact.phone) write.phone = institution.contact.phone;
  if (institution.contact.email) write.email = institution.contact.email;
  if (institution.contact.whatsappNumber) write.whatsappNumber = institution.contact.whatsappNumber;
  return write;
}

export function readStoredContactChannels(
  data: Record<string, unknown> | undefined,
  source: "institution" | "private",
): InstitutionContactChannels {
  if (!data) return {};
  return {
    phone: readContactString(data, source === "institution" ? "contactPhone" : "phone", source),
    email: readContactEmail(data, source === "institution" ? "contactEmail" : "email", source),
    whatsappNumber: readContactString(
      data,
      source === "institution" ? "whatsappNumber" : "whatsappNumber",
      source,
    ),
  };
}

export function currentContactChannels(input: {
  readonly privateData: Record<string, unknown> | undefined;
  readonly privateExists: boolean;
  readonly legacy: InstitutionContactChannels;
}): InstitutionContactChannels {
  if (!input.privateExists) return input.legacy;
  const updatedAt = input.privateData?.updatedAt;
  if (typeof updatedAt !== "string" || !updatedAt.trim()) {
    throw new Error("Institution private contact is missing updatedAt.");
  }
  return readStoredContactChannels(input.privateData, "private");
}

export function toPrivateContactDocument(
  contact: InstitutionContactChannels,
  updatedAt: string,
): PrivateContactDocument {
  return {
    ...(contact.phone ? { phone: contact.phone } : {}),
    ...(contact.email ? { email: contact.email } : {}),
    ...(contact.whatsappNumber ? { whatsappNumber: contact.whatsappNumber } : {}),
    updatedAt,
  };
}

/**
 * Public institution documents do not receive a new phone or WhatsApp.
 * Existing legacy values stay in place until a separate migration removes them.
 * contactEmail follows the contact write so Admin dedupe sees the current email.
 */
export function applyPublicContactFields(
  document: FirestoreInstitutionDocument,
  existing: FirestoreInstitutionDocument | null,
  contactWrite: InstitutionContactWrite | undefined,
  resolved?: InstitutionContactChannels,
): FirestoreInstitutionDocument {
  const next: FirestoreInstitutionDocument = { ...document };
  const legacyPhone = normalizeContactPhone(existing?.contactPhone);
  const legacyWhatsapp = normalizeContactPhone(existing?.whatsappNumber);
  if (legacyPhone) next.contactPhone = legacyPhone;
  else delete next.contactPhone;
  if (legacyWhatsapp) next.whatsappNumber = legacyWhatsapp;
  else delete next.whatsappNumber;

  if (!hasInstitutionContactWrite(contactWrite)) {
    const legacyEmail = normalizeContactEmail(existing?.contactEmail);
    if (legacyEmail) next.contactEmail = legacyEmail;
    else delete next.contactEmail;
    return next;
  }

  if (resolved?.email) next.contactEmail = resolved.email;
  else delete next.contactEmail;
  return next;
}

export function resolveContactWrite(input: {
  readonly legacy: InstitutionContactChannels;
  readonly privateData: Record<string, unknown> | undefined;
  readonly privateExists: boolean;
  readonly contactWrite: InstitutionContactWrite;
  readonly updatedAt: string;
}): { contact: InstitutionContactChannels; privateDocument: PrivateContactDocument } {
  const current = currentContactChannels(input);
  const contact = applyInstitutionContactWrite(current, input.contactWrite);
  return {
    contact,
    privateDocument: toPrivateContactDocument(contact, input.updatedAt),
  };
}

function readContactString(
  data: Record<string, unknown>,
  field: string,
  source: "institution" | "private",
): string | undefined {
  const value = data[field];
  if (value == null) return undefined;
  if (typeof value !== "string") {
    throw new Error(`${source} contact field ${field} is not a string.`);
  }
  return normalizeContactPhone(value);
}

function readContactEmail(
  data: Record<string, unknown>,
  field: string,
  source: "institution" | "private",
): string | undefined {
  const value = data[field];
  if (value == null) return undefined;
  if (typeof value !== "string") {
    throw new Error(`${source} contact field ${field} is not a string.`);
  }
  return normalizeContactEmail(value);
}
