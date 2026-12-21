export type BillingAdminAuditAction = Readonly<{
  readonly id: string;
  readonly type: "grant_promo_premium";
  readonly institutionId: string;
  readonly adminUserId: string;
  readonly reason: string;
  readonly planCode: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly paymentProvider: string;
  readonly createdAt: string;
}>;

export interface BillingAdminAuditRepository {
  append(action: BillingAdminAuditAction): Promise<void>;
}
