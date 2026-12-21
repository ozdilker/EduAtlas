import { assertOperationAllowed, isBillingProtectionError } from "@eduatlas/application";
import { type Institution, InstitutionStatus } from "@eduatlas/domain";
import { createFirestoreInstitutionRepository, getAdminFirestore } from "@eduatlas/firebase/server";
import { refreshSitemapRefFile, type SitemapChange, type SitemapRefSource } from "@eduatlas/seo";
import { getBillingProtectionDeps } from "@/server/billing-protection/repository";
import { toSitemapRef } from "./load-sitemap-snapshot";
import { readSitemapRefFile, writeSitemapRefFile } from "./sitemap-ref-store";

function toChange(institution: Institution): SitemapChange {
  return {
    id: String(institution.id),
    updatedAt: institution.updatedAt,
    ref: institution.status === InstitutionStatus.Published ? toSitemapRef(institution) : null,
  };
}

/**
 * Reads Firestore directly, without the quota fallback the pages use: a failed read must
 * fail the run, not shorten the file.
 */
function createSource(): SitemapRefSource {
  const repository = createFirestoreInstitutionRepository(getAdminFirestore());
  return {
    async readAll() {
      const changes: SitemapChange[] = [];
      let cursorId: string | null = null;
      do {
        const page: Awaited<ReturnType<typeof repository.listPublishedSitemapPage>> =
          await repository.listPublishedSitemapPage({ pageSize: 1000, cursorId });
        changes.push(...page.items.map(toChange));
        cursorId = page.nextCursorId;
      } while (cursorId);
      return changes;
    },
    async readChanged(since, limit) {
      return (await repository.listUpdatedSince({ since, limit })).map(toChange);
    },
  };
}

async function isFullScanAllowed(): Promise<boolean> {
  try {
    await assertOperationAllowed("SITEMAP_SCAN", await getBillingProtectionDeps());
    return true;
  } catch (error) {
    if (isBillingProtectionError(error)) return false;
    throw error;
  }
}

export async function refreshSitemapRefs(input: { forceFull?: boolean } = {}) {
  const result = await refreshSitemapRefFile(
    {
      previous: await readSitemapRefFile(),
      now: new Date().toISOString(),
      fullScanAllowed: await isFullScanAllowed(),
      forceFull: input.forceFull,
    },
    createSource(),
  );
  if (result.file) await writeSitemapRefFile(result.file);
  return {
    mode: result.mode,
    read: result.read,
    listed: result.file ? Object.keys(result.file.refs).length : null,
  };
}
