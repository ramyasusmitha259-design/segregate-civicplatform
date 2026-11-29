/**
 * Phase 9 Stage 3: Dynamic Verified Waste Knowledge Service.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Implements an integrated knowledge service that:
 * 1. Combines the static V1_WASTE_TAXONOMY_MATRIX with approved dynamic records from Firestore.
 * 2. Caches approved records in-memory with TTL to eliminate unnecessary Firestore reads.
 * 3. Enforces that only APPROVED records passing isPublishableKnowledgeRecord() are accepted.
 * 4. Supports multilingual matching across English, Telugu, and Hindi names and aliases.
 * 5. Provides deep contextual matching (material composition, condition, composite packaging).
 * 6. Safely abstains on ambiguity or material mismatch rather than defaulting to Dry waste.
 * 7. Seamlessly falls back to the static taxonomy matrix if Firestore is offline or unavailable.
 */

import {
  VerifiedKnowledgeRecord,
  WasteCondition,
} from '../types/knowledge';
import {
  validateVerifiedKnowledgeRecord,
  isPublishableKnowledgeRecord,
  fromTaxonomyEntry,
} from '../taxonomy/KnowledgeValidator';
import { V1_WASTE_TAXONOMY_MATRIX } from '../taxonomy/V1TaxonomyMatrix';
import { AiRecognitionOutput } from '../types/waste';
import { IndianLanguageCode } from '../types/language';

export type KnowledgeMatchType =
  | 'EXACT_MATCH'
  | 'HIGH_CONFIDENCE'
  | 'AMBIGUOUS_MULTIPLE'
  | 'MATERIAL_MISMATCH'
  | 'NO_MATCH';

export interface KnowledgeMatchResult {
  matchType: KnowledgeMatchType;
  matchedRecord?: VerifiedKnowledgeRecord;
  candidateRecords?: VerifiedKnowledgeRecord[];
  ambiguityReason?: string;
}

export interface IVerifiedKnowledgeService {
  getAllApprovedRecords(): Promise<VerifiedKnowledgeRecord[]>;
  getRecordById(id: string): Promise<VerifiedKnowledgeRecord | null>;
  search(query: string, language?: IndianLanguageCode): Promise<VerifiedKnowledgeRecord[]>;
  matchRecognition(recognition: AiRecognitionOutput): Promise<KnowledgeMatchResult>;
  refreshCache(): Promise<void>;
  addApprovedRecord(record: VerifiedKnowledgeRecord): boolean;
  evictRecord(recordId: string): boolean;
  clearCacheForTesting(): void;
  injectRecordsForTesting(records: VerifiedKnowledgeRecord[]): void;
}

/**
 * Normalizes text for case-insensitive, punctuation-insensitive matching.
 */
function normalizeText(text: string | undefined | null): string {
  if (!text) return '';
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"'\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Material family classification to detect physical contradictions.
 */
/**
 * Material family classification to detect physical contradictions.
 */
function getMaterialFamily(material: string): string {
  const m = material.toLowerCase();

  // 1. Sanitary items & hygiene composites (must take precedence over composite)
  if (
    m.includes('sanitary') ||
    m.includes('diaper') ||
    m.includes('napkin') ||
    m.includes('biohazard') ||
    m.includes('condom') ||
    m.includes('bandage')
  ) {
    return 'sanitary';
  }

  // 2. Domestic hazardous & small e-waste
  if (
    m.includes('battery') ||
    m.includes('lithium') ||
    m.includes('mercury') ||
    m.includes('pharmaceutical') ||
    m.includes('medicine') ||
    m.includes('pesticide') ||
    m.includes('insecticide') ||
    m.includes('solvent') ||
    m.includes('chemical') ||
    m.includes('acid')
  ) {
    return 'hazardous';
  }

  // 3. Inert ceramic / terracotta
  if (
    m.includes('ceramic') ||
    m.includes('porcelain') ||
    m.includes('clay') ||
    m.includes('terracotta') ||
    m.includes('crockery')
  ) {
    return 'inert_ceramic';
  }

  // 4. Composite & multi-layer packaging
  if (
    m.includes('composite') ||
    m.includes('aseptic') ||
    m.includes('tetra') ||
    m.includes('multilayer') ||
    m.includes('laminate')
  ) {
    return 'composite';
  }

  // 5. Glass
  if (m.includes('glass') || m.includes('cullet')) return 'glass';

  // 6. Metal
  if (
    m.includes('metal') ||
    m.includes('steel') ||
    m.includes('aluminium') ||
    m.includes('aluminum') ||
    m.includes('copper') ||
    m.includes('iron') ||
    /\b(tin|tins|foil)\b/i.test(m)
  ) {
    return 'metal';
  }

  // 7. Paper & cardboard
  if (
    m.includes('paper') ||
    m.includes('cardboard') ||
    m.includes('carton') ||
    m.includes('newspaper') ||
    m.includes('magazine')
  ) {
    return 'paper';
  }

  // 8. Plastic (word boundaries for short acronyms like 'pet' so 'petals' does not match)
  if (
    m.includes('plastic') ||
    /\b(pet|hdpe|ldpe|pp|pvc|ps|lldpe)\b/i.test(m) ||
    m.includes('polythene') ||
    m.includes('polyethylene') ||
    m.includes('polypropylene') ||
    m.includes('polymer')
  ) {
    return 'plastic';
  }

  // 9. Organic biomass, floral, kitchen leftovers
  const isPackagingOrContainer = /\b(pouch|packet|bag|wrapper|sachet|bottle|jar|container|box|can|tin|carton|film)\b/i.test(m);
  if (
    m.includes('organic') ||
    m.includes('flower') ||
    m.includes('floral') ||
    m.includes('petal') ||
    m.includes('leaf') ||
    m.includes('leaves') ||
    m.includes('tulsi') ||
    m.includes('plant') ||
    m.includes('garden') ||
    m.includes('biomass') ||
    m.includes('peel') ||
    m.includes('fruit') ||
    m.includes('vegetable') ||
    m.includes('compost') ||
    m.includes('biodegradable') ||
    m.includes('curry') ||
    m.includes('dal') ||
    m.includes('sambar') ||
    m.includes('rice') ||
    m.includes('roti') ||
    m.includes('chapati') ||
    m.includes('bread') ||
    m.includes('meat') ||
    m.includes('fish') ||
    m.includes('bone') ||
    m.includes('egg') ||
    (!isPackagingOrContainer && (m.includes('food') || m.includes('leftover') || m.includes('cooked')))
  ) {
    return 'organic';
  }

  return 'unknown';
}

export class VerifiedKnowledgeService implements IVerifiedKnowledgeService {
  private static instance: VerifiedKnowledgeService | null = null;

  // In-memory cache of validated, approved knowledge records indexed by ID
  private memoryCache: Map<string, VerifiedKnowledgeRecord> = new Map();
  private lastCacheFetchTimestamp: number = 0;
  private cacheTtlMs: number = 60 * 60 * 1000; // 1-hour cache TTL
  private isInitialized: boolean = false;

  constructor() {
    this.initializeBaseline();
  }

  public static getInstance(): VerifiedKnowledgeService {
    if (!VerifiedKnowledgeService.instance) {
      VerifiedKnowledgeService.instance = new VerifiedKnowledgeService();
    }
    return VerifiedKnowledgeService.instance;
  }

  /**
   * Initializes immutable baseline from V1_WASTE_TAXONOMY_MATRIX.
   * Ensures zero-latency offline operation even if Firestore is never contacted.
   */
  private initializeBaseline(): void {
    if (this.isInitialized) return;

    for (const entry of V1_WASTE_TAXONOMY_MATRIX) {
      const record = fromTaxonomyEntry(entry, 'swm2026_static_baseline');
      // Only approved baseline entries enter active published cache
      if (record.reviewStatus === 'APPROVED' && isPublishableKnowledgeRecord(record)) {
        this.memoryCache.set(record.id, record);
      }
    }
    this.isInitialized = true;
  }

  /**
   * Loads approved dynamic knowledge records from Firestore if online.
   * Strictly filters records through isPublishableKnowledgeRecord().
   */
  public async refreshCache(): Promise<void> {
    try {
      // Dynamic import to prevent Node test execution failures if Firebase is uninitialized
      const { db } = await import('../../lib/firebase/config').catch(() => ({ db: null }));
      if (!db) {
        return; // Retain static baseline in offline/test environment
      }

      const { collection, getDocs, query, where } = (await import('firebase/firestore').catch(() => ({} as any))) as any;
      if (!collection || !query || !where || !getDocs) {
        return;
      }

      // Query only APPROVED records per Firestore security rule specification with 2.5s timeout
      const q = query(collection(db, 'verifiedKnowledge'), where('reviewStatus', '==', 'APPROVED'));
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Firestore knowledge fetch timed out after 2500ms')), 2500)
      );
      const snapshot = (await Promise.race([getDocs(q), timeoutPromise])) as any;

      snapshot.forEach((docSnap: any) => {
        const data = docSnap.data();
        const validation = validateVerifiedKnowledgeRecord(data);
        if (validation.isValid && isPublishableKnowledgeRecord(data)) {
          this.memoryCache.set(data.id, validation.value);
        } else {
          console.warn(`[VerifiedKnowledgeService] Rejected unpublishable record '${data?.id}' from Firestore.`);
        }
      });

      this.lastCacheFetchTimestamp = Date.now();
    } catch (err) {
      // Graceful fallback: Never crash the application if Firestore is unreachable
      console.warn('[VerifiedKnowledgeService] Firestore dynamic lookup unavailable; serving static baseline:', err);
    }
  }

  /**
   * Returns all approved and publishable records currently cached.
   */
  public async getAllApprovedRecords(): Promise<VerifiedKnowledgeRecord[]> {
    const now = Date.now();
    if (now - this.lastCacheFetchTimestamp > this.cacheTtlMs && this.lastCacheFetchTimestamp > 0) {
      await this.refreshCache();
    }
    return Array.from(this.memoryCache.values());
  }

  /**
   * Retrieves an approved record by ID.
   */
  public async getRecordById(id: string): Promise<VerifiedKnowledgeRecord | null> {
    const all = await this.getAllApprovedRecords();
    return all.find((r) => r.id === id || r.identity.id === id) || null;
  }

  /**
   * Multilingual search supporting English, Telugu, and Hindi names and aliases.
   */
  public async search(queryText: string, language?: IndianLanguageCode): Promise<VerifiedKnowledgeRecord[]> {
    const all = await this.getAllApprovedRecords();
    const cleanQ = normalizeText(queryText);
    if (!cleanQ) return [];

    const queryTokens = cleanQ.split(' ').filter((t) => t.length > 2);

    return all.filter((record) => {
      // 1. Check canonical names across all three languages
      const nameEn = normalizeText(record.identity.canonicalName.en);
      const nameTe = normalizeText(record.identity.canonicalName.te);
      const nameHi = normalizeText(record.identity.canonicalName.hi);

      if (nameEn.includes(cleanQ) || cleanQ.includes(nameEn)) return true;
      if (nameTe.includes(cleanQ) || cleanQ.includes(nameTe)) return true;
      if (nameHi.includes(cleanQ) || cleanQ.includes(nameHi)) return true;

      // 2. Check multilingual aliases
      const aliasesEn = (record.identity.aliases.en || []).map(normalizeText);
      const aliasesTe = (record.identity.aliases.te || []).map(normalizeText);
      const aliasesHi = (record.identity.aliases.hi || []).map(normalizeText);

      if (aliasesEn.some((a) => a.includes(cleanQ) || cleanQ.includes(a))) return true;
      if (aliasesTe.some((a) => a.includes(cleanQ) || cleanQ.includes(a))) return true;
      if (aliasesHi.some((a) => a.includes(cleanQ) || cleanQ.includes(a))) return true;

      // 3. Multi-token match across identity, aliases, and material
      if (queryTokens.length > 1) {
        const searchableBag = [
          nameEn,
          nameTe,
          nameHi,
          ...aliasesEn,
          ...aliasesTe,
          ...aliasesHi,
          normalizeText(record.identity.category),
          normalizeText(record.material.primaryMaterial),
          ...(record.material.secondaryMaterials || []).map(normalizeText),
        ].join(' ');

        const allTokensPresent = queryTokens.every((token) => searchableBag.includes(token));
        if (allTokensPresent) return true;
      }

      // 4. Category & Material match
      if (normalizeText(record.identity.category).includes(cleanQ)) return true;
      if (normalizeText(record.material.primaryMaterial).includes(cleanQ)) return true;

      return false;
    });
  }

  /**
   * Deep contextual matching for visual recognition outputs.
   * Evaluates:
   * - Item naming & multilingual aliases
   * - Material composition & physical incompatibility
   * - Physical condition changes (e.g. food-soiled paper vs clean dry paper)
   * - Composite / multi-layer packaging
   * - Cross-stream ambiguity (abstains if multiple conflicting streams match)
   */
  public async matchRecognition(recognition: AiRecognitionOutput): Promise<KnowledgeMatchResult> {
    // Safety check: Abstain immediately if input visual confidence was UNKNOWN_ABSTAIN
    if (recognition.confidenceLevel === 'UNKNOWN_ABSTAIN' || recognition.needsClarification) {
      return { matchType: 'NO_MATCH' };
    }

    const detectedItemClean = normalizeText(recognition.detectedItem);
    const materialClean = normalizeText(recognition.material);

    if (!detectedItemClean && !materialClean) {
      return { matchType: 'NO_MATCH' };
    }

    // Direct physical contradiction check between detected item label and observed material
    const itemMaterialFamily = getMaterialFamily(recognition.detectedItem);
    const obsMaterialFamily = getMaterialFamily(recognition.material);

    if (
      itemMaterialFamily !== 'unknown' &&
      obsMaterialFamily !== 'unknown' &&
      itemMaterialFamily !== obsMaterialFamily
    ) {
      return {
        matchType: 'MATERIAL_MISMATCH',
        ambiguityReason: `Physical contradiction: Detected item mentions '${recognition.detectedItem}' (${itemMaterialFamily}) but observed material is '${recognition.material}' (${obsMaterialFamily}).`,
      };
    }

    // Step 1: Query candidates matching the detected item name or aliases
    const nameCandidates = await this.search(detectedItemClean);

    if (nameCandidates.length === 0) {
      // Try searching by specific material if detected item did not match
      const materialCandidates = await this.search(materialClean);
      if (materialCandidates.length === 0) {
        return { matchType: 'NO_MATCH' };
      }
      return this.reconcileCandidates(materialCandidates, recognition);
    }

    return this.reconcileCandidates(nameCandidates, recognition);
  }

  /**
   * Reconciles potential candidates against material, condition, and safety rules.
   */
  private reconcileCandidates(
    candidates: VerifiedKnowledgeRecord[],
    recognition: AiRecognitionOutput
  ): KnowledgeMatchResult {
    const detectedItemClean = normalizeText(recognition.detectedItem);
    const obsMaterialFamily = getMaterialFamily(recognition.material);
    const isCompositeObserved =
      obsMaterialFamily === 'composite' ||
      recognition.material.toLowerCase().includes('composite') ||
      detectedItemClean.includes('tetra') ||
      detectedItemClean.includes('carton') ||
      detectedItemClean.includes('multilayer') ||
      detectedItemClean.includes('multi layer');

    // Step 2: Material compatibility verification
    const materialCompatible = candidates.filter((candidate) => {
      // If composite packaging observed, prefer composite candidates
      if (isCompositeObserved && candidate.material.isCompositeOrMultiLayer) {
        return true;
      }

      const candMaterialFamily = getMaterialFamily(candidate.material.primaryMaterial);

      // If either material family is unknown, do not disqualify on family alone
      if (obsMaterialFamily === 'unknown' || candMaterialFamily === 'unknown') {
        return true;
      }

      // Material family must match (e.g. plastic bottle vs glass bottle)
      return obsMaterialFamily === candMaterialFamily;
    });

    if (materialCompatible.length === 0) {
      // If a candidate had an exact canonical name match with incompatible material, that's a true mismatch
      const exactCandidate = candidates.find(
        (c) =>
          normalizeText(c.identity.canonicalName.en) === detectedItemClean ||
          normalizeText(c.identity.canonicalName.te) === detectedItemClean ||
          normalizeText(c.identity.canonicalName.hi) === detectedItemClean
      );
      if (exactCandidate) {
        return {
          matchType: 'MATERIAL_MISMATCH',
          candidateRecords: candidates,
          ambiguityReason: `Observed material '${recognition.material}' contradicts verified knowledge item '${exactCandidate.identity.canonicalName.en}' material composition (${exactCandidate.material.primaryMaterial}).`,
        };
      }
      return { matchType: 'NO_MATCH' };
    }

    // Step 3: Composite packaging refinement
    let prioritizedCandidates = materialCompatible;
    if (isCompositeObserved) {
      const compositeOnly = materialCompatible.filter((c) => c.material.isCompositeOrMultiLayer);
      if (compositeOnly.length > 0) {
        prioritizedCandidates = compositeOnly;
      }
    }

    // Step 4: Condition check (e.g. food_soiled condition on recyclable material)
    const conditionCompatible = prioritizedCandidates.filter((candidate) => {
      // If the candidate specifies valid conditions, check if observed condition is supported
      if (candidate.material.possibleConditions && candidate.material.possibleConditions.length > 0) {
        return candidate.material.possibleConditions.includes(recognition.condition as WasteCondition);
      }
      return true;
    });

    const viableCandidates = conditionCompatible.length > 0 ? conditionCompatible : prioritizedCandidates;

    // Step 5: Stream Ambiguity Check
    // If candidates point to 2 or more conflicting statutory streams, we MUST abstain!
    const streams = new Set(viableCandidates.map((c) => c.classification.assignedStream));
    if (streams.size > 1) {
      return {
        matchType: 'AMBIGUOUS_MULTIPLE',
        candidateRecords: viableCandidates,
        ambiguityReason: 'Multiple matching items with conflicting statutory streams. Disambiguation required.',
      };
    }

    // Step 6: Exact or High-Confidence Resolution
    // Prioritize candidates with exact canonical name match
    const exactNameMatch = viableCandidates.find((c) => {
      return (
        normalizeText(c.identity.canonicalName.en) === detectedItemClean ||
        normalizeText(c.identity.canonicalName.te) === detectedItemClean ||
        normalizeText(c.identity.canonicalName.hi) === detectedItemClean
      );
    });

    if (exactNameMatch) {
      return {
        matchType: 'EXACT_MATCH',
        matchedRecord: exactNameMatch,
      };
    }

    // High confidence match if only 1 viable candidate
    if (viableCandidates.length === 1) {
      return {
        matchType: 'HIGH_CONFIDENCE',
        matchedRecord: viableCandidates[0],
      };
    }

    // Multiple candidates agreeing on the same stream
    return {
      matchType: 'HIGH_CONFIDENCE',
      matchedRecord: viableCandidates[0],
      candidateRecords: viableCandidates,
    };
  }

  /**
   * Dynamically adds or updates an approved record in memory.
   * Enforces schema validation and publication gating.
   */
  public addApprovedRecord(record: VerifiedKnowledgeRecord): boolean {
    const validation = validateVerifiedKnowledgeRecord(record);
    if (validation.isValid && isPublishableKnowledgeRecord(record)) {
      this.memoryCache.set(record.id, validation.value);
      return true;
    }
    return false;
  }

  /**
   * Evicts a deprecated or rejected record from active memory cache.
   */
  public evictRecord(recordId: string): boolean {
    return this.memoryCache.delete(recordId);
  }

  // Test support utilities
  public clearCacheForTesting(): void {
    this.memoryCache.clear();
    this.isInitialized = false;
    this.initializeBaseline();
    this.lastCacheFetchTimestamp = 0;
  }

  public injectRecordsForTesting(records: VerifiedKnowledgeRecord[]): void {
    for (const record of records) {
      const validation = validateVerifiedKnowledgeRecord(record);
      if (validation.isValid && isPublishableKnowledgeRecord(record)) {
        this.memoryCache.set(record.id, validation.value);
      }
    }
  }
}

export const verifiedKnowledgeService = VerifiedKnowledgeService.getInstance();
