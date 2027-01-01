import type {
  InstitutionAdminListFilters,
  InstitutionAdminListPage,
  InstitutionAdminListPageInput,
  InstitutionAdminListSort,
  InstitutionListOptions,
  InstitutionPage,
  InstitutionPublishedBrowsePage,
  InstitutionRepository,
  InstitutionSearchQuery,
  InstitutionSearchRepository,
  InstitutionSearchResult,
} from "@eduatlas/application";
import {
  createInstitutionPage,
  createInstitutionSearchResult,
  DEFAULT_INSTITUTION_PAGE_SIZE,
  DuplicateInstitutionError,
  InstitutionNotFoundError,
  InstitutionSort,
  PUBLIC_SEARCH_EXACT_CAP,
  PUBLIC_SEARCH_KEYWORD_CAP,
} from "@eduatlas/application/institutions";
import {
  createInstitutionPrivateContact,
  hasAnyContactChannel,
  hasInstitutionContactWrite,
  resolveInstitutionContactSource,
  type InstitutionContactChannels,
  type InstitutionContactWrite,
  type InstitutionPrivateContactRepository,
  type InstitutionUpdateOptions,
} from "@eduatlas/application";
import {
  createInstitution,
  type Institution,
  type InstitutionId,
  InstitutionStatus,
  InstitutionVerification,
  distinctiveSearchTokens,
  institutionIdAsString,
  pickInstitutionSearchProbeToken,
} from "@eduatlas/domain";
import { searchTokenVariants } from "@eduatlas/domain/institution";
import type { Firestore } from "firebase-admin/firestore";
import { countFirestoreWrite } from "../monitoring/firestore-counter";
import {
  INSTITUTIONS_COLLECTION,
  type FirestoreInstitutionDocument,
} from "./firestore-institution-document";
import {
  applyPublicContactFields,
  contactWriteFromInstitution,
  readStoredContactChannels,
  resolveContactWrite,
  type PrivateContactDocument,
} from "./institution-contact-documents";
import { INSTITUTION_PRIVATE_CONTACTS_COLLECTION } from "./firestore-institution-private-contact-repository";
import {
  decodeAdminInstitutionListCursor,
  encodeAdminInstitutionListCursor,
} from "./admin-institution-list-cursor";
import { FirestoreInstitutionDocumentStore } from "./firestore-institution-document-store";
import {
  FirestoreInstitutionMapper,
  googleBusinessFromDocument,
} from "./firestore-institution-mapper";
import {
  createFirestoreInstitutionPrivateContactRepository,
} from "./firestore-institution-private-contact-repository";
import type {
  AdminListFilters,
  AdminListSort,
  InstitutionDocumentRecord,
  InstitutionDocumentStore,
} from "./institution-document-store";
import {
  searchInstitutionsInStore,
  toSearchDocumentsFromRecords,
} from "./institution-keyword-search";
import {
  decodePublishedBrowseCursor,
  encodePublishedBrowseCursor,
} from "./published-browse-cursor";

export type FirestoreInstitutionRepositoryOptions = {
  firestore?: Firestore;
  store?: InstitutionDocumentStore;
  privateContactRepository?: InstitutionPrivateContactRepository;
};

/**
 * Firestore adapter for InstitutionRepository + InstitutionSearchRepository.
 * Search returns an empty placeholder until the search index adapter ships.
 */
export class FirestoreInstitutionRepository
  implements InstitutionRepository, InstitutionSearchRepository
{
  private readonly store: InstitutionDocumentStore;
  private readonly privateContacts: InstitutionPrivateContactRepository | null;
  private readonly db: Firestore | null;

  constructor(options: FirestoreInstitutionRepositoryOptions) {
    this.db = options.firestore ?? null;
    if (options.store) {
      this.store = options.store;
    } else if (options.firestore) {
      this.store = new FirestoreInstitutionDocumentStore(options.firestore);
    } else {
      throw new Error("FirestoreInstitutionRepository requires firestore or store.");
    }
    this.privateContacts =
      options.privateContactRepository ??
      (options.firestore
        ? createFirestoreInstitutionPrivateContactRepository(options.firestore)
        : null);
  }

  async getById(id: InstitutionId): Promise<Institution | null> {
    const record = await this.store.getById(institutionIdAsString(id));
    if (!record) return null;
    return this.hydrateOne(FirestoreInstitutionMapper.toDomain(record.id, record.data));
  }

  async getBySlug(slug: string): Promise<Institution | null> {
    const normalized = slug.trim().toLowerCase();
    const record = await this.store.findBySlug(normalized);
    if (!record) return null;
    return this.hydrateOne(FirestoreInstitutionMapper.toDomain(record.id, record.data));
  }

  /**
   * Public /institutions browse — Firestore limit + startAfter cursor (no listAll).
   */
  async listPublishedBrowsePage(input: {
    pageSize: number;
    cursor?: string | null;
  }): Promise<InstitutionPublishedBrowsePage> {
    const pageSize = Math.max(1, Math.min(100, Math.floor(input.pageSize)));
    if (!this.store.listPublishedBrowsePage || !this.store.countPublished) {
      throw new Error(
        "InstitutionDocumentStore.listPublishedBrowsePage/countPublished required for public browse.",
      );
    }

    const cursor = decodePublishedBrowseCursor(input.cursor);
    const [page, totalPublished] = await Promise.all([
      this.store.listPublishedBrowsePage({
        limit: pageSize,
        cursor,
      }),
      this.store.countPublished(),
    ]);

    const items = await this.mapRecords(page.records);
    const nextCursor = page.nextCursor ? encodePublishedBrowseCursor(page.nextCursor) : null;

    return Object.freeze({
      items: Object.freeze(items),
      pageSize,
      nextCursor,
      totalPublished,
    });
  }

  /**
   * Sitemap snapshot pages — published + documentId cursor (never listAll).
   */
  /** Institutions changed since the last sitemap refresh, whatever their status. */
  async listUpdatedSince(input: {
    since: string;
    limit: number;
  }): Promise<readonly Institution[]> {
    if (!this.store.listUpdatedSince) {
      throw new Error("InstitutionDocumentStore.listUpdatedSince required for sitemap refresh.");
    }
    const records = await this.store.listUpdatedSince(input);
    return records.map((record) => FirestoreInstitutionMapper.toDomain(record.id, record.data));
  }

  async listPublishedSitemapPage(input: {
    pageSize: number;
    cursorId?: string | null;
  }): Promise<{
    items: readonly Institution[];
    nextCursorId: string | null;
  }> {
    const pageSize = Math.max(1, Math.min(1000, Math.floor(input.pageSize)));
    if (!this.store.listPublishedByDocumentIdPage) {
      throw new Error(
        "InstitutionDocumentStore.listPublishedByDocumentIdPage required for sitemap paging.",
      );
    }

    const page = await this.store.listPublishedByDocumentIdPage({
      limit: pageSize,
      startAfterId: input.cursorId ?? null,
    });

    // No private-contact hydration: sitemaps only need URL fields, and the lookup
    // costs one extra read per institution across the whole catalog.
    return Object.freeze({
      items: Object.freeze(
        page.records.map((record) => FirestoreInstitutionMapper.toDomain(record.id, record.data)),
      ),
      nextCursorId: page.nextCursorId,
    });
  }

  /**
   * Empty-text / structured-filter search — bounded Firestore query (no listAll).
   * Free-text search must not call this path.
   */
  private async searchStructuredPublished(
    query: InstitutionSearchQuery,
  ): Promise<InstitutionSearchResult> {
    if (!this.store.listPublishedBrowsePage || !this.store.countPublished) {
      throw new Error(
        "InstitutionDocumentStore.listPublishedBrowsePage/countPublished required for structured search.",
      );
    }

    const browseFilters = toPublishedBrowseFilters(query);

    const cursor = decodePublishedBrowseCursor(query.cursor);
    const [page, totalPublished] = await Promise.all([
      this.store.listPublishedBrowsePage({
        limit: query.pageSize,
        cursor,
        filters: browseFilters,
      }),
      this.store.countPublished(browseFilters),
    ]);

    let items = toSearchDocumentsFromRecords(page.records);

    // verified / premium are not part of the bounded Firestore query yet — apply on the page.
    if (query.filters.verification) {
      items = items.filter((item) => item.verification === query.filters.verification);
    }
    if (query.filters.isPremium !== undefined) {
      items = items.filter((item) => item.isPremium === query.filters.isPremium);
    }

    if (query.sort === InstitutionSort.NameAsc) {
      items = [...items].sort(
        (left, right) =>
          left.name.localeCompare(right.name, "tr") || left.id.localeCompare(right.id),
      );
    } else if (query.sort === InstitutionSort.NameDesc) {
      items = [...items].sort(
        (left, right) =>
          right.name.localeCompare(left.name, "tr") || left.id.localeCompare(right.id),
      );
    }

    const nextCursor = page.nextCursor ? encodePublishedBrowseCursor(page.nextCursor) : null;

    return createInstitutionSearchResult({
      query,
      items,
      totalItems: totalPublished,
      nextCursor,
    });
  }

  /**
   * Admin UI listing — Firestore limit + startAfter cursor (never listAll).
   */
  async listAdminPage(input: InstitutionAdminListPageInput): Promise<InstitutionAdminListPage> {
    const pageSize = Math.max(1, Math.min(500, Math.floor(input.pageSize)));
    const sort: InstitutionAdminListSort = input.sort ?? "name_asc";
    if (!this.store.listAdminPage || !this.store.countAdmin) {
      throw new Error(
        "InstitutionDocumentStore.listAdminPage/countAdmin required for admin listing.",
      );
    }

    const storeFilters = toAdminStoreFilters(input.filters);
    const cursor = decodeAdminInstitutionListCursor(input.cursor, sort);
    const [page, totalItems] = await Promise.all([
      this.store.listAdminPage({
        limit: pageSize,
        sort: sort as AdminListSort,
        cursor,
        filters: storeFilters,
      }),
      this.store.countAdmin(storeFilters),
    ]);

    const items = await this.mapRecords(page.records);
    const nextCursor = page.nextCursor ? encodeAdminInstitutionListCursor(page.nextCursor) : null;

    return Object.freeze({
      items: Object.freeze(items),
      pageSize,
      nextCursor,
      hasNextPage: Boolean(nextCursor),
      totalItems,
    });
  }

  /**
   * Admin filtered count via Firestore aggregation (no document download).
   */
  async countAdmin(filters?: InstitutionAdminListFilters): Promise<number> {
    if (!this.store.countAdmin) {
      throw new Error("InstitutionDocumentStore.countAdmin required for admin counts.");
    }
    return this.store.countAdmin(toAdminStoreFilters(filters));
  }

  /**
   * Sum of stored qualityScore for acquisition average KPIs (no document download).
   */
  async sumAdminQualityScore(
    filters?: InstitutionAdminListFilters,
  ): Promise<{ count: number; sum: number }> {
    if (!this.store.sumAdminQualityScore) {
      throw new Error(
        "InstitutionDocumentStore.sumAdminQualityScore required for acquisition quality averages.",
      );
    }
    return this.store.sumAdminQualityScore(toAdminStoreFilters(filters));
  }

  async findByContactEmail(
    email: string,
    options?: { readonly limit?: number },
  ): Promise<readonly Institution[]> {
    const limit = Math.max(1, Math.min(20, options?.limit ?? 5));
    if (!this.store.findByContactEmail) return Object.freeze([]);
    const records = await this.store.findByContactEmail(email, limit);
    return Object.freeze(await this.mapRecords(records));
  }

  async findByExactName(
    name: string,
    options?: {
      readonly cityId?: string;
      readonly districtId?: string;
      readonly limit?: number;
    },
  ): Promise<readonly Institution[]> {
    const limit = Math.max(1, Math.min(20, options?.limit ?? 10));
    if (!this.store.findByExactName) return Object.freeze([]);
    const records = await this.store.findByExactName({
      name: name.trim(),
      ...(options?.cityId ? { cityId: options.cityId } : {}),
      ...(options?.districtId ? { districtId: options.districtId } : {}),
      limit,
    });
    return Object.freeze(await this.mapRecords(records));
  }

  async findBySearchKeyword(
    keyword: string,
    options?: {
      readonly cityId?: string;
      readonly districtId?: string;
      readonly limit?: number;
    },
  ): Promise<readonly Institution[]> {
    const limit = Math.max(1, Math.min(20, options?.limit ?? 10));
    const token = keyword.trim();
    if (!token || !this.store.findBySearchKeyword) return Object.freeze([]);
    const records = await this.store.findBySearchKeyword({
      keyword: token,
      ...(options?.cityId ? { cityId: options.cityId } : {}),
      ...(options?.districtId ? { districtId: options.districtId } : {}),
      limit,
    });
    return Object.freeze(await this.mapRecords(records));
  }

  /**
   * Published institutions in a city with a Firestore-level limit (related cards).
   * Does not use unbounded listByCityId.
   */
  async listRelatedPublishedByCity(cityId: string, limit: number): Promise<readonly Institution[]> {
    const capped = Math.max(0, Math.floor(limit));
    if (!cityId.trim() || capped === 0) {
      return Object.freeze([]);
    }

    if (!this.store.listPublishedByCityIdLimited) {
      throw new Error(
        "InstitutionDocumentStore.listPublishedByCityIdLimited is required for related institution queries.",
      );
    }

    const records = await this.store.listPublishedByCityIdLimited(cityId.trim(), capped);
    return Object.freeze(await this.mapRecords(records));
  }

  async listPremiumByCity(cityId: string, limit: number): Promise<readonly Institution[]> {
    if (!this.store.listPublishedPremiumByCityId) {
      throw new Error("InstitutionDocumentStore.listPublishedPremiumByCityId is required.");
    }

    const records = await this.store.listPublishedPremiumByCityId(cityId, limit);
    return Object.freeze(await this.mapRecords(records));
  }

  async list(options: InstitutionListOptions = {}): Promise<InstitutionPage<Institution>> {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? DEFAULT_INSTITUTION_PAGE_SIZE;
    const sort = options.sort ?? InstitutionSort.Relevance;
    const filters = options.filters;

    // Admin free-text must never trigger nationwide listAll() without structured scope.
    const hasFreeText = Boolean(filters?.query?.trim());
    const hasFreeTextScope = Boolean(
      filters?.cityId?.trim() || filters?.districtId?.trim() || filters?.primaryType,
    );
    if (hasFreeText && !hasFreeTextScope) {
      return createInstitutionPage({
        items: [],
        page,
        pageSize,
        totalItems: 0,
      });
    }

    let records: Awaited<ReturnType<InstitutionDocumentStore["listAll"]>>;
    if (filters?.districtId && this.store.listByDistrictId) {
      records = await this.store.listByDistrictId(filters.districtId);
    } else if (filters?.cityId && this.store.listByCityId) {
      records = await this.store.listByCityId(filters.cityId);
    } else if (filters?.primaryType && this.store.listByPrimaryType) {
      records = await this.store.listByPrimaryType(filters.primaryType);
    } else {
      records = await this.store.listAll();
    }
    let institutions = [...(await this.mapRecords(records))];

    if (filters?.cityId) {
      institutions = institutions.filter((item) => item.location.cityId === filters.cityId);
    }
    if (filters?.districtId) {
      institutions = institutions.filter((item) => item.location.districtId === filters.districtId);
    }
    if (filters?.primaryType) {
      institutions = institutions.filter((item) => item.primaryType === filters.primaryType);
    }
    if (filters?.status) {
      institutions = institutions.filter((item) => item.status === filters.status);
    }
    if (filters?.verification) {
      institutions = institutions.filter((item) => item.verification === filters.verification);
    }
    if (filters?.isPremium !== undefined) {
      institutions = institutions.filter((item) => item.isPremium === filters.isPremium);
    }
    if (filters?.query) {
      const needle = filters.query.toLocaleLowerCase("tr-TR");
      institutions = institutions.filter(
        (item) =>
          item.name.toLocaleLowerCase("tr-TR").includes(needle) ||
          item.slug.toLocaleLowerCase("tr-TR").includes(needle),
      );
    }

    institutions = sortInstitutions(institutions, sort);

    const totalItems = institutions.length;
    const start = (page - 1) * pageSize;
    const items = institutions.slice(start, start + pageSize);

    return createInstitutionPage({
      items,
      page,
      pageSize,
      totalItems,
    });
  }

  async save(institution: Institution): Promise<Institution> {
    const id = FirestoreInstitutionMapper.institutionDocId(institution);
    try {
      await this.createInstitutionDocuments(institution);
    } catch (error) {
      if (isDuplicateWriteError(error)) {
        throw new DuplicateInstitutionError({ id: institution.id, slug: institution.slug });
      }
      throw error;
    }
    return institution;
  }

  /**
   * Bulk create for Excel import — WriteBatch, no per-row slug lookups.
   */
  async saveMany(institutions: readonly Institution[]): Promise<readonly Institution[]> {
    if (institutions.length === 0) {
      return Object.freeze([]);
    }

    if (this.db) {
      try {
        await this.createInstitutionDocumentBatch(institutions);
        return Object.freeze([...institutions]);
      } catch (error) {
        if (!isDuplicateWriteError(error)) throw error;
        const saved: Institution[] = [];
        for (const institution of institutions) {
          try {
            saved.push(await this.save(institution));
          } catch (itemError) {
            if (!(itemError instanceof DuplicateInstitutionError)) throw itemError;
          }
        }
        return Object.freeze(saved);
      }
    }

    const entries = institutions.map((institution) => ({
      id: FirestoreInstitutionMapper.institutionDocId(institution),
      data: this.buildCreateDocuments(institution).publicDocument,
    }));

    if (this.store.createMany) {
      try {
        await this.store.createMany(entries);
        for (const institution of institutions) {
          await this.writePrivateContactFallback(institution);
        }
        return Object.freeze([...institutions]);
      } catch (error) {
        if (isDuplicateWriteError(error)) {
          // Fall back to per-item so one duplicate does not fail the whole chunk.
          const saved: Institution[] = [];
          for (const institution of institutions) {
            try {
              saved.push(await this.save(institution));
            } catch (itemError) {
              if (!(itemError instanceof DuplicateInstitutionError)) {
                throw itemError;
              }
            }
          }
          return Object.freeze(saved);
        }
        throw error;
      }
    }

    const saved: Institution[] = [];
    for (const institution of institutions) {
      saved.push(await this.save(institution));
    }
    return Object.freeze(saved);
  }

  async update(
    institution: Institution,
    options?: InstitutionUpdateOptions,
  ): Promise<Institution> {
    const id = FirestoreInstitutionMapper.institutionDocId(institution);
    const existing = await this.store.getById(id);

    if (!existing) {
      throw new InstitutionNotFoundError({ id: institution.id });
    }

    const slugOwner = await this.store.findBySlug(institution.slug);
    if (slugOwner && slugOwner.id !== id) {
      throw new DuplicateInstitutionError({ slug: institution.slug });
    }

    const contactWrite = hasInstitutionContactWrite(options?.contactWrite)
      ? options?.contactWrite
      : undefined;
    const written = await this.replaceInstitutionDocuments(id, institution, existing.data, contactWrite);
    if (!written.contact) return institution;
    return Object.freeze({
      ...institution,
      contact: {
        ...(written.contact.phone ? { phone: written.contact.phone } : {}),
        ...(written.contact.email ? { email: written.contact.email } : {}),
        ...(written.contact.whatsappNumber
          ? { whatsappNumber: written.contact.whatsappNumber }
          : {}),
      },
    });
  }

  /**
   * Soft-deletes by setting lifecycleStatus to deleted (FIREBASE soft-delete preference).
   */
  async delete(id: InstitutionId): Promise<void> {
    const key = institutionIdAsString(id);
    const existing = await this.store.getById(key);

    if (!existing) {
      throw new InstitutionNotFoundError({ id });
    }

    const institution = FirestoreInstitutionMapper.toDomain(existing.id, existing.data);
    const deleted = createInstitution({
      id: key,
      name: institution.name,
      slug: institution.slug,
      primaryType: institution.primaryType,
      status: InstitutionStatus.Deleted,
      verification: institution.verification,
      location: {
        cityId: institution.location.cityId,
        districtId: institution.location.districtId,
        address: institution.location.address,
        locationNotes: institution.location.locationNotes,
        googleMapsUrl: institution.location.googleMapsUrl,
        latitude: institution.location.latitude,
        longitude: institution.location.longitude,
        geohash: institution.location.geohash,
      },
      contact: {
        phone: institution.contact.phone,
        email: institution.contact.email,
        whatsappNumber: institution.contact.whatsappNumber,
      },
      socialLinks: {
        websiteUrl: institution.socialLinks.websiteUrl,
        facebookUrl: institution.socialLinks.facebookUrl,
        instagramUrl: institution.socialLinks.instagramUrl,
        twitterUrl: institution.socialLinks.twitterUrl,
        youtubeUrl: institution.socialLinks.youtubeUrl,
        linkedinUrl: institution.socialLinks.linkedinUrl,
      },
      shortDescription: institution.shortDescription,
      programsSummary: institution.programsSummary,
      ageOrLevelFocus: institution.ageOrLevelFocus,
      logoUrl: institution.logoUrl,
      coverImageUrl: institution.coverImageUrl,
      galleryImages: institution.galleryImages,
      workingHours: institution.workingHours,
      promoVideoUrl: institution.promoVideoUrl,
      brochurePdfUrl: institution.brochurePdfUrl,
      amenities: institution.amenities,
      educationPrograms: institution.educationPrograms,
      faqs: institution.faqs,
      highlights: institution.highlights,
      isPremium: institution.isPremium,
      qualityScore: institution.qualityScore,
      publishedAt: institution.publishedAt,
      createdAt: institution.createdAt,
      updatedAt: new Date().toISOString(),
      leadCounters: institution.leadCounters,
      googleBusiness: institution.googleBusiness,
    });

    const mapped = FirestoreInstitutionMapper.toFirestore(deleted);
    await this.store.replace(key, applyPublicContactFields(mapped, existing.data, undefined));
  }

  /**
   * Keyword search over published institutions (Firestore fallback).
   * Empty-text / structured filters use a bounded published query (no listAll).
   * Free-text uses exact name + distinctive keyword probes — never listPublishedCandidates / listAll.
   */
  async search(query: InstitutionSearchQuery): Promise<InstitutionSearchResult> {
    if (!query.text.trim()) {
      return this.searchStructuredPublished(query);
    }

    const records = await this.loadBoundedFreeTextRecords(query);
    return searchInstitutionsInStore(records, query);
  }

  /**
   * Bounded free-text recall: exact name (≤10) + one keyword probe (≤40),
   * with one city retry when a district probe returns 0.
   */
  private async loadBoundedFreeTextRecords(
    query: InstitutionSearchQuery,
  ): Promise<Awaited<ReturnType<InstitutionDocumentStore["listAll"]>>> {
    const text = query.text.trim();
    const cityId = query.filters.cityId?.trim() || undefined;
    const districtId = query.filters.districtId?.trim() || undefined;
    const distinctive = distinctiveSearchTokens(text, { cityId, districtId });
    const byId = new Map<string, Awaited<ReturnType<InstitutionDocumentStore["listAll"]>>[number]>();

    const add = (rows: Awaited<ReturnType<InstitutionDocumentStore["listAll"]>>) => {
      for (const row of rows) {
        byId.set(row.id, row);
      }
    };

    if (this.store.findByExactName) {
      add(
        await this.store.findByExactName({
          name: text,
          ...(cityId ? { cityId } : {}),
          ...(districtId ? { districtId } : {}),
          limit: PUBLIC_SEARCH_EXACT_CAP,
        }),
      );
    }

    const probe = pickInstitutionSearchProbeToken(distinctive);
    if (!probe || !this.store.findBySearchKeyword || (!cityId && !districtId)) {
      return [...byId.values()];
    }

    const findBySearchKeyword = this.store.findBySearchKeyword.bind(this.store);
    const probeAll = async (scope: { cityId: string } | { districtId: string }) => {
      let hits = 0;
      for (const keyword of searchTokenVariants(probe)) {
        const rows = await findBySearchKeyword({
          keyword,
          ...scope,
          limit: PUBLIC_SEARCH_KEYWORD_CAP,
        });
        hits += rows.length;
        add(rows);
      }
      return hits;
    };

    if (districtId) {
      const districtHits = await probeAll({ districtId });
      if (districtHits === 0 && cityId) {
        await probeAll({ cityId });
      }
    } else if (cityId) {
      await probeAll({ cityId });
    }

    return [...byId.values()];
  }

  private async mapRecords(
    records: readonly InstitutionDocumentRecord[],
  ): Promise<Institution[]> {
    return this.hydrateMany(
      records.map((record) => FirestoreInstitutionMapper.toDomain(record.id, record.data)),
    );
  }

  private async hydrateOne(institution: Institution): Promise<Institution> {
    const [hydrated] = await this.hydrateMany([institution]);
    return hydrated ?? institution;
  }

  private async hydrateMany(
    institutions: readonly Institution[],
  ): Promise<Institution[]> {
    if (!this.privateContacts || institutions.length === 0) {
      return [...institutions];
    }
    const ids = institutions.map((item) => institutionIdAsString(item.id));
    const privateMap = await this.privateContacts.getByInstitutionIds(ids);
    return institutions.map((institution) => {
      const priv = privateMap.get(institutionIdAsString(institution.id)) ?? null;
      return Object.freeze({
        ...institution,
        contact: resolveInstitutionContactSource(institution.contact, priv),
      });
    });
  }

  private buildCreateDocuments(institution: Institution): {
    publicDocument: ReturnType<typeof FirestoreInstitutionMapper.toFirestore>;
    privateDocument: PrivateContactDocument | null;
  } {
    const contactWrite = contactWriteFromInstitution(institution);
    const updatedAt = new Date().toISOString();
    const resolved = hasInstitutionContactWrite(contactWrite)
      ? resolveContactWrite({
          legacy: {},
          privateExists: false,
          privateData: undefined,
          contactWrite,
          updatedAt,
        })
      : null;
    return {
      publicDocument: applyPublicContactFields(
        FirestoreInstitutionMapper.toFirestore(institution),
        null,
        resolved ? contactWrite : undefined,
        resolved?.contact,
      ),
      privateDocument: resolved && hasAnyContactChannel(resolved.contact) ? resolved.privateDocument : null,
    };
  }

  private async createInstitutionDocuments(institution: Institution): Promise<void> {
    const id = FirestoreInstitutionMapper.institutionDocId(institution);
    const documents = this.buildCreateDocuments(institution);
    if (this.db) {
      await this.db.runTransaction(async (transaction) => {
        const institutionRef = this.db!.collection(INSTITUTIONS_COLLECTION).doc(id);
        const existing = await transaction.get(institutionRef);
        if (existing.exists) {
          throw new Error(`INSTITUTION_DOC_EXISTS:${id}`);
        }
        transaction.create(institutionRef, documents.publicDocument);
        if (documents.privateDocument) {
          transaction.set(
            this.db!.collection(INSTITUTION_PRIVATE_CONTACTS_COLLECTION).doc(id),
            documents.privateDocument,
          );
        }
      });
      countFirestoreWrite();
      this.invalidateStoreCaches();
      return;
    }

    await this.store.create(id, documents.publicDocument);
    try {
      await this.writePrivateDocumentFallback(id, documents.privateDocument);
    } catch (error) {
      await this.store.delete(id);
      throw error;
    }
  }

  private async createInstitutionDocumentBatch(institutions: readonly Institution[]): Promise<void> {
    const chunkSize = 200;
    for (let index = 0; index < institutions.length; index += chunkSize) {
      const chunk = institutions.slice(index, index + chunkSize);
      const batch = this.db!.batch();
      for (const institution of chunk) {
        const id = FirestoreInstitutionMapper.institutionDocId(institution);
        const documents = this.buildCreateDocuments(institution);
        batch.create(this.db!.collection(INSTITUTIONS_COLLECTION).doc(id), documents.publicDocument);
        if (documents.privateDocument) {
          batch.set(
            this.db!.collection(INSTITUTION_PRIVATE_CONTACTS_COLLECTION).doc(id),
            documents.privateDocument,
          );
        }
      }
      countFirestoreWrite();
      await batch.commit();
    }
    this.invalidateStoreCaches();
  }

  private async replaceInstitutionDocuments(
    id: string,
    institution: Institution,
    existing: FirestoreInstitutionDocument,
    contactWrite: InstitutionContactWrite | undefined,
  ): Promise<{ contact?: InstitutionContactChannels }> {
    const mapperOptions = {
      leadCounters: institution.leadCounters ?? existing.leadCounters,
      googleBusiness: institution.googleBusiness ?? googleBusinessFromDocument(existing),
      searchAliases: existing.searchAliases,
    };
    if (this.db) {
      const written = await this.db.runTransaction(async (transaction) => {
        const institutionRef = this.db!.collection(INSTITUTIONS_COLLECTION).doc(id);
        const privateRef = this.db!.collection(INSTITUTION_PRIVATE_CONTACTS_COLLECTION).doc(id);
        const institutionSnap = await transaction.get(institutionRef);
        if (!institutionSnap.exists) {
          throw new InstitutionNotFoundError({ id: institution.id });
        }
        const stored = FirestoreInstitutionMapper.parseDocument(institutionSnap.data());
        const base = FirestoreInstitutionMapper.toFirestore(institution, {
          leadCounters: institution.leadCounters ?? stored.leadCounters,
          googleBusiness: institution.googleBusiness ?? googleBusinessFromDocument(stored),
          searchAliases: stored.searchAliases,
        });
        const privateSnap = contactWrite ? await transaction.get(privateRef) : null;
        const resolved = contactWrite
          ? resolveContactWrite({
              legacy: readStoredContactChannels(storedAsRecord(stored), "institution"),
              privateExists: privateSnap?.exists === true,
              privateData: privateSnap?.data() as Record<string, unknown> | undefined,
              contactWrite,
              updatedAt: new Date().toISOString(),
            })
          : null;
        const publicDocument = applyPublicContactFields(
          base,
          stored,
          contactWrite,
          resolved?.contact,
        );
        transaction.set(institutionRef, publicDocument);
        if (resolved) transaction.set(privateRef, resolved.privateDocument);
        return resolved?.contact;
      });
      countFirestoreWrite();
      this.invalidateStoreCaches();
      return { contact: written };
    }

    if (contactWrite && !this.privateContacts) {
      throw new Error("Institution contact write requires a private contact repository.");
    }
    const base = FirestoreInstitutionMapper.toFirestore(institution, mapperOptions);
    let resolvedContact: InstitutionContactChannels | undefined;
    let privateDocument: PrivateContactDocument | null = null;
    if (contactWrite && this.privateContacts) {
      const current = await this.privateContacts.getByInstitutionId(id);
      const resolved = resolveContactWrite({
        legacy: readStoredContactChannels(storedAsRecord(existing), "institution"),
        privateExists: current != null,
        privateData: current
          ? {
              phone: current.phone,
              email: current.email,
              whatsappNumber: current.whatsappNumber,
              updatedAt: current.updatedAt,
            }
          : undefined,
        contactWrite,
        updatedAt: new Date().toISOString(),
      });
      resolvedContact = resolved.contact;
      privateDocument = resolved.privateDocument;
    }
    const publicDocument = applyPublicContactFields(base, existing, contactWrite, resolvedContact);
    await this.store.replace(id, publicDocument);
    if (privateDocument) {
      try {
        await this.writePrivateDocumentFallback(id, privateDocument);
      } catch (error) {
        await this.store.replace(id, existing);
        throw error;
      }
    }
    return { contact: resolvedContact };
  }

  private async writePrivateContactFallback(institution: Institution): Promise<void> {
    const documents = this.buildCreateDocuments(institution);
    await this.writePrivateDocumentFallback(
      FirestoreInstitutionMapper.institutionDocId(institution),
      documents.privateDocument,
    );
  }

  private async writePrivateDocumentFallback(
    id: string,
    document: PrivateContactDocument | null,
  ): Promise<void> {
    if (!document || !this.privateContacts) return;
    await this.privateContacts.upsert(
      createInstitutionPrivateContact({
        institutionId: id,
        phone: document.phone ?? null,
        email: document.email ?? null,
        whatsappNumber: document.whatsappNumber ?? null,
        updatedAt: document.updatedAt,
      }),
    );
  }

  private invalidateStoreCaches(): void {
    if (this.store instanceof FirestoreInstitutionDocumentStore) {
      this.store.invalidateReadCaches();
    }
  }
}

function storedAsRecord(document: FirestoreInstitutionDocument): Record<string, unknown> {
  return {
    contactPhone: document.contactPhone,
    contactEmail: document.contactEmail,
    whatsappNumber: document.whatsappNumber,
  };
}

function isDuplicateWriteError(error: unknown): boolean {
  if (error instanceof Error && error.message.startsWith("INSTITUTION_DOC_EXISTS:")) {
    return true;
  }
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? Number((error as { code?: unknown }).code) : NaN;
  const message = error instanceof Error ? error.message : String(error);
  return code === 6 || /ALREADY_EXISTS|already exists/i.test(message);
}

function toPublishedBrowseFilters(query: InstitutionSearchQuery): {
  cityId?: string;
  districtId?: string;
  primaryTypeId?: string;
} {
  return {
    ...(query.filters.cityId ? { cityId: query.filters.cityId } : {}),
    ...(query.filters.districtId ? { districtId: query.filters.districtId } : {}),
    ...(query.filters.primaryType ? { primaryTypeId: query.filters.primaryType } : {}),
  };
}

function toAdminStoreFilters(filters?: InstitutionAdminListFilters): AdminListFilters {
  const claimStatusIn = filters?.verifications?.map(verificationToClaimStatus);
  return {
    ...(filters?.status ? { lifecycleStatus: filters.status } : {}),
    ...(filters?.cityId?.trim() ? { cityId: filters.cityId.trim() } : {}),
    ...(filters?.districtId?.trim() ? { districtId: filters.districtId.trim() } : {}),
    ...(filters?.primaryType ? { primaryTypeId: filters.primaryType } : {}),
    ...(filters?.verification
      ? { claimStatus: verificationToClaimStatus(filters.verification) }
      : !filters?.verification && claimStatusIn && claimStatusIn.length > 0
        ? { claimStatusIn }
        : {}),
    ...(filters?.isPremium !== undefined ? { isPremium: filters.isPremium } : {}),
    ...(typeof filters?.qualityScoreMin === "number"
      ? { qualityScoreMin: filters.qualityScoreMin }
      : {}),
    ...(typeof filters?.qualityScoreMaxExclusive === "number"
      ? { qualityScoreMaxExclusive: filters.qualityScoreMaxExclusive }
      : {}),
  };
}

function verificationToClaimStatus(verification: InstitutionVerification): string {
  if (verification === InstitutionVerification.Verified) {
    return "claimed";
  }
  return verification;
}

function sortInstitutions(institutions: Institution[], sort: InstitutionSort): Institution[] {
  const copy = [...institutions];

  if (sort === InstitutionSort.NameAsc) {
    copy.sort((left, right) => left.name.localeCompare(right.name, "tr"));
    return copy;
  }

  if (sort === InstitutionSort.NameDesc) {
    copy.sort((left, right) => right.name.localeCompare(left.name, "tr"));
    return copy;
  }

  copy.sort((left, right) => {
    if (right.qualityScore !== left.qualityScore) {
      return right.qualityScore - left.qualityScore;
    }
    return left.name.localeCompare(right.name, "tr");
  });

  return copy;
}

/**
 * Convenience factory for Admin Firestore wiring.
 */
export function createFirestoreInstitutionRepository(
  firestore: Firestore,
): FirestoreInstitutionRepository {
  return new FirestoreInstitutionRepository({ firestore });
}
