/**
 * Field-level update for institutions.isPremium (avoid full document rewrite).
 */
export interface InstitutionPremiumFlagRepository {
  setPremiumFlag(institutionId: string, isPremium: boolean, updatedAt: string): Promise<void>;
}
