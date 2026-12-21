import type { InstitutionPremiumFlagRepository } from "@eduatlas/application";
import type { Firestore } from "firebase-admin/firestore";
import { INSTITUTIONS_COLLECTION } from "../institutions/firestore-institution-document";
import { countFirestoreWrite } from "../monitoring/firestore-counter";

export class FirestoreInstitutionPremiumFlagRepository implements InstitutionPremiumFlagRepository {
  constructor(
    private readonly db: Firestore,
    private readonly collectionPath: string = INSTITUTIONS_COLLECTION,
  ) {}

  async setPremiumFlag(
    institutionId: string,
    isPremium: boolean,
    updatedAt: string,
  ): Promise<void> {
    const id = institutionId.trim();
    if (!id) return;
    countFirestoreWrite();
    await this.db.collection(this.collectionPath).doc(id).set(
      {
        isPremium,
        updatedAt,
      },
      { merge: true },
    );
  }
}

export function createFirestoreInstitutionPremiumFlagRepository(
  db: Firestore,
): InstitutionPremiumFlagRepository {
  return new FirestoreInstitutionPremiumFlagRepository(db);
}
