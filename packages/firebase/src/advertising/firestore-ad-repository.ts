import type { AdRepository } from "@eduatlas/application";
import { type AdCampaign, type AdSlot, createAdCampaign, isAdSlot } from "@eduatlas/domain";
import { FieldValue, type Firestore } from "firebase-admin/firestore";

export function createFirestoreAdRepository(db: Firestore): AdRepository {
  const campaigns = db.collection("ad_campaigns");
  const stats = (id: string, day: string) => db.collection("ad_stats").doc(`${id}_${day}`);
  return {
    async listAll() {
      // Newest end date first, so finished campaigns never push running ones past the limit.
      const snapshot = await campaigns.orderBy("endsAt", "desc").limit(100).get();
      return snapshot.docs.flatMap((doc) => {
        try {
          return [createAdCampaign({ ...(doc.data() as AdCampaign), id: doc.id })];
        } catch {
          return [];
        }
      });
    },
    async save(campaign) {
      await campaigns.doc(campaign.id).set(JSON.parse(JSON.stringify(campaign)));
    },
    async setActive(id, active) {
      await campaigns.doc(id).update({ active });
    },
    async recordEvents({ day, slotViews, impressions }) {
      const batch = db.batch();
      for (const slot of slotViews) {
        batch.set(
          db.collection("ad_slot_stats").doc(`${slot}_${day}`),
          { slot, day, views: FieldValue.increment(1) },
          { merge: true },
        );
      }
      for (const id of impressions) {
        batch.update(campaigns.doc(id), { delivered: FieldValue.increment(1) });
        batch.set(
          stats(id, day),
          { campaignId: id, day, impressions: FieldValue.increment(1) },
          { merge: true },
        );
      }
      await batch.commit();
    },
    async recordClick(id, day) {
      const batch = db.batch();
      batch.update(campaigns.doc(id), { clicks: FieldValue.increment(1) });
      batch.set(
        stats(id, day),
        { campaignId: id, day, clicks: FieldValue.increment(1) },
        { merge: true },
      );
      await batch.commit();
    },
    async slotViews(sinceDay) {
      const totals: Record<AdSlot, number> = {
        search_top: 0,
        list_inline: 0,
        institution_side: 0,
        home: 0,
      };
      const snapshot = await db.collection("ad_slot_stats").where("day", ">=", sinceDay).get();
      for (const doc of snapshot.docs) {
        const { slot, views } = doc.data();
        if (isAdSlot(slot)) totals[slot] += Number(views) || 0;
      }
      return totals;
    },
  };
}
