import { getOrganizationContact } from "@eduatlas/application";
import type { OrganizationContact } from "@eduatlas/domain";
import { createInMemoryOrganizationContactRepository } from "@eduatlas/firebase/server";
import { getOrganizationContactRepository } from "./organization-contact-repository";

/** For editing screens: a failed read must surface, or defaults could be saved over real data. */
export async function getStoredOrganizationContact(): Promise<OrganizationContact> {
  const organizationContactRepository = await getOrganizationContactRepository();
  return getOrganizationContact({ organizationContactRepository });
}

/** For public pages: falls back to the default contact when Firestore is unavailable. */
export async function getPublicOrganizationContact(): Promise<OrganizationContact> {
  try {
    return await getStoredOrganizationContact();
  } catch (error) {
    console.warn(
      "[eduatlas] Organization contact fell back to defaults:",
      error instanceof Error ? error.message : error,
    );
    return getOrganizationContact({
      organizationContactRepository: createInMemoryOrganizationContactRepository(),
    });
  }
}
