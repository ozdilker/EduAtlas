import type {
  SeoInstitutionList,
  SeoRefreshStatus,
  SeoRefreshStore,
} from "@eduatlas/application/seo";
import type { Firestore } from "firebase-admin/firestore";
import { countFirestoreRead, countFirestoreWrite } from "../monitoring/firestore-counter";
import { SEO_SNAPSHOTS_COLLECTION } from "./firestore-seo-snapshot-repository";

export function createFirestoreSeoRefreshStore(db: Firestore): SeoRefreshStore {
  const doc = (id: string) => db.collection(SEO_SNAPSHOTS_COLLECTION).doc(id);
  async function read<T>(id: string): Promise<T | null> {
    countFirestoreRead();
    const snap = await doc(id).get();
    return snap.exists ? (snap.data() as T) : null;
  }
  async function write(id: string, data: object): Promise<void> {
    countFirestoreWrite();
    await doc(id).set(data);
  }
  return {
    getInstitutionList: () => read<SeoInstitutionList>("institutions_latest"),
    saveInstitutionList: (list) =>
      write("institutions_latest", { ...list, rows: list.rows.map((row) => ({ ...row })) }),
    getStatus: () => read<SeoRefreshStatus>("refresh_status"),
    saveStatus: (status) => write("refresh_status", { ...status }),
  };
}
