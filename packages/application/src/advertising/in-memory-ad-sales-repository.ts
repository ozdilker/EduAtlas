import type { AdApplication, AdOrder } from "@eduatlas/domain";
import type { AdRepository } from "./ad-repository";
import type { AdSalesRepository } from "./ad-sales-repository";

export function createInMemoryAdSalesRepository(ads: AdRepository): AdSalesRepository {
  const applications = new Map<string, AdApplication>();
  const orders = new Map<string, AdOrder>();
  return {
    async saveApplication(application) {
      applications.set(application.id, application);
    },
    async getApplication(id) {
      return applications.get(id) ?? null;
    },
    async listApplications(filter) {
      return [...applications.values()]
        .filter((a) => !filter?.institutionId || a.institutionId === filter.institutionId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async saveOrder(order) {
      orders.set(order.merchantOid, order);
    },
    async listPendingOrders(sinceIso) {
      return [...orders.values()].filter((o) => o.status === "pending" && o.createdAt >= sinceIso);
    },
    async activatePaidOrder({ merchantOid, totalAmountKurus, buildCampaign }) {
      const order = orders.get(merchantOid);
      if (!order) return "order_not_found";
      if (order.status === "paid") return "already_paid";
      if (order.amountKurus !== totalAmountKurus) return "amount_mismatch";
      const application = applications.get(order.applicationId);
      if (!application) return "order_not_found";
      await ads.save(buildCampaign(application));
      orders.set(merchantOid, { ...order, status: "paid" });
      applications.set(application.id, { ...application, status: "paid" });
      return "activated";
    },
    async markOrderFailed(merchantOid) {
      const order = orders.get(merchantOid);
      if (!order) return "order_not_found";
      if (order.status === "pending") orders.set(merchantOid, { ...order, status: "failed" });
      return "ok";
    },
  };
}
