import type { AdSalesRepository } from "@eduatlas/application";
import type { AdApplication, AdOrder } from "@eduatlas/domain";
import type { Firestore } from "firebase-admin/firestore";

const withoutUndefined = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export function createFirestoreAdSalesRepository(db: Firestore): AdSalesRepository {
  const applications = db.collection("ad_applications");
  const orders = db.collection("ad_orders");
  return {
    async saveApplication(application) {
      await applications.doc(application.id).set(withoutUndefined(application));
    },
    async getApplication(id) {
      if (!id || id.includes("/")) return null;
      const snapshot = await applications.doc(id).get();
      return snapshot.exists ? (snapshot.data() as AdApplication) : null;
    },
    async listApplications(filter) {
      const query = filter?.institutionId
        ? applications.where("institutionId", "==", filter.institutionId)
        : applications.orderBy("createdAt", "desc");
      const snapshot = await query.limit(50).get();
      return snapshot.docs
        .map((doc) => doc.data() as AdApplication)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async saveOrder(order) {
      await orders.doc(order.merchantOid).set(withoutUndefined(order));
    },
    async listPendingOrders(sinceIso) {
      // Single-field range query, so no composite index; status is filtered here.
      const snapshot = await orders.where("createdAt", ">=", sinceIso).limit(100).get();
      return snapshot.docs
        .map((doc) => doc.data() as AdOrder)
        .filter((order) => order.status === "pending");
    },
    async activatePaidOrder({ merchantOid, totalAmountKurus, buildCampaign }) {
      return db.runTransaction(async (tx) => {
        const orderRef = orders.doc(merchantOid);
        const orderSnapshot = await tx.get(orderRef);
        if (!orderSnapshot.exists) return "order_not_found";
        const order = orderSnapshot.data() as AdOrder;
        if (order.status === "paid") return "already_paid";
        if (order.amountKurus !== totalAmountKurus) return "amount_mismatch";
        const applicationRef = applications.doc(order.applicationId);
        const applicationSnapshot = await tx.get(applicationRef);
        if (!applicationSnapshot.exists) return "order_not_found";
        const campaign = buildCampaign(applicationSnapshot.data() as AdApplication);
        tx.set(db.collection("ad_campaigns").doc(campaign.id), withoutUndefined(campaign));
        tx.update(orderRef, { status: "paid" });
        tx.update(applicationRef, { status: "paid" });
        return "activated";
      });
    },
    async markOrderFailed(merchantOid) {
      const ref = orders.doc(merchantOid);
      const snapshot = await ref.get();
      if (!snapshot.exists) return "order_not_found";
      if ((snapshot.data() as AdOrder).status === "pending") await ref.update({ status: "failed" });
      return "ok";
    },
  };
}
