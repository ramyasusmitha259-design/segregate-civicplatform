/**
 * Phase 9 Stage 1: Verified Waste Knowledge Data Contracts.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Strongly typed contracts for human-verified, dynamic waste knowledge records
 * that can augment the static V1_WASTE_TAXONOMY_MATRIX without replacing it or
 * bypassing deterministic statutory rules.
 *
 * Core Architectural Invariants:
 * 1. FIVE ORTHOGONAL DIMENSIONS:
 *    - Item identity & multilingual aliases (en, te, hi).
 *    - Material composition & physical properties.
 *    - Statutory waste-stream classification (wet, dry, sanitary, special_care, or null for abstain).
 *    - Preparation & handling instructions (en, te, hi).
 *    - Local collection and disposal availability (strictly separated from statutory rules).
 * 2. PROVENANCE & AUDITABILITY:
 *    - Source of information, regulatory citation, authorized reviewer ID, and timestamps.
 * 3. EXPLICIT REVIEW GATING:
 *    - Only APPROVED records can be published to residents.
 * 4. LOCAL SERVICE INTEGRITY:
 *    - A record cannot claim LOCAL_SERVICE_VERIFIED without verified municipal documentation.
 * 5. PRIVACY & SECURITY FIRST:
 *    - No raw images, base64 payloads, API keys, tokens, or resident PII permitted.
 */

import { WasteStreamId, InformationSource, DisposalAvailabilityStatus } from './waste';
import { ResolutionStatus, SafetyStatus, SourceStatus } from './taxonomy';
import { IndianLanguageCode } from './language';

/**
 * Explicit review statuses for human-curated knowledge records.
 * Only APPROVED records may be published or queried by residents.
 */
export type KnowledgeReviewStatus =
  | 'PENDING_REVIEW'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'DEPRECATED';

/**
 * Authorized roles permitted to review and verify waste knowledge.
 */
export type ReviewerRole =
  | 'PRODUCT_OWNER'
  | 'TAXONOMY_ADMIN'
  | 'SWM_EXPERT'
  | 'SYSTEM_CURATOR';

/**
 * Standard waste item physical conditions.
 */
export type WasteCondition =
  | 'clean'
  | 'dry'
  | 'wet'
  | 'rotted'
  | 'spoiled'
  | 'food_soiled'
  | 'liquid_residue'
  | 'broken'
  | 'crushed'
  | 'intact'
  | 'mixed'
  | 'hazardous_leak'
  | 'corroded'
  | 'empty_dry';

/**
 * Verified facility types under municipal / SWM 2026 infrastructure.
 */
export type VerifiedFacilityType =
  | 'MUNICIPAL_DRY_RESOURCE_CENTER'
  | 'BATTERY_DEPOSIT_KIOSK'
  | 'PHARMACY_TAKEBACK'
  | 'AUTHORIZED_E_WASTE_DISMANTLER'
  | 'COMPOST_FACILITY'
  | 'BIOMETHANATION_PLANT'
  | 'DOORSTEP_SCHEDULED'
  | 'HAZARDOUS_COLLECTION_CAMP'
  | 'EPR_COLLECTION_POINT';

/**
 * Independent verification details for local disposal or recycling infrastructure.
 * This is decoupled from national statutory classification.
 */
export interface LocalServiceVerificationDetails {
  isVerified: boolean;
  jurisdictionId: string;
  providerOrAuthority: string;
  verifiedFacilityType?: VerifiedFacilityType;
  verifiedAt: string; // ISO 8601 string
  verificationEvidence?: string; // Citation, bylaw reference, or license number
  notes?: string;
}

/**
 * Disaggregated Dimension: Source Evidence.
 * Captures external or input evidence supporting the waste knowledge entry.
 */
export interface SourceEvidence {
  source: InformationSource;
  sourceStatus: SourceStatus; // 'AUTHORITATIVE' | 'REQUIRES_VERIFICATION'
  regulatoryCitation?: string; // e.g. 'SWM Rules 2026 - Schedule I'
  regulatorySourceTitle?: string; // e.g. 'Ministry of Environment, Forest and Climate Change'
  sourceUrl?: string;
  originalSuggestionId?: string; // Reference to productSuggestions document ID
  originalFeedbackCategory?: string; // 'missing_item' | 'confusing_instructions' etc.
  submittedByUid?: string; // UID of resident who submitted the suggestion/feedback
  submittedByEmail?: string; // Email of resident who submitted the suggestion/feedback
  aiInferenceDetails?: {
    modelUsed?: string;
    modelConfidence?: number;
    rawObservationNotes?: string;
    generatedAt?: string;
  };
}

/**
 * Disaggregated Dimension: Human Review Decision.
 * Cryptographically / authorization anchored to the authenticated Firebase UID.
 */
export interface HumanReviewDecision {
  reviewerUid: string; // Authenticated Firebase UID (primary internal identifier)
  reviewerEmail?: string; // Human-readable verified owner email (e.g. ramyasusmitha.259@gmail.com)
  reviewerRole: ReviewerRole;
  decision: 'APPROVED' | 'REJECTED' | 'REQUEST_CHANGES' | 'PENDING';
  reviewedAt: string; // ISO 8601 string
  reviewNotes?: string;
  rejectionReason?: string; // Mandatory explanation if decision is REJECTED
}

/**
 * Provenance metadata tracking origin, source evidence, and human review decision.
 * Explicitly separates input evidence from human editorial determination.
 */
export interface KnowledgeProvenance {
  // Separated Dimensions
  sourceEvidence: SourceEvidence;
  reviewDecision: HumanReviewDecision;

  // Flattened accessors for audit convenience & compatibility
  source: InformationSource;
  sourceStatus: SourceStatus; // Explicitly preserved from taxonomy / evidence
  reviewerUid: string; // Authenticated Firebase UID (primary identifier)
  reviewerId: string; // Primary reviewer identifier (reviewerUid or verified email)
  reviewerEmail?: string;
  reviewerRole: ReviewerRole;
  verifiedAt: string; // ISO 8601 string
  regulatoryCitation?: string;
  regulatorySourceTitle?: string;
  sourceUrl?: string;
  originalSuggestionId?: string;
  originalFeedbackCategory?: string;
  submittedByUid?: string;
  submittedByEmail?: string;
  rejectionReason?: string; // Mandatory explanation if status === 'REJECTED'
  version: number; // Positive integer starting at 1
  createdAt: string; // ISO 8601 string
  updatedAt: string; // ISO 8601 string
}

/**
 * Dimension 1: Item Identity & Multilingual Naming (EN, TE, HI)
 */
export interface ItemIdentityDimension {
  id: string; // Slug/identifier, e.g. 'vk_coconut_shell'
  category: string; // e.g. 'kitchen_organic', 'packaging_plastic', 'domestic_hazardous'
  canonicalName: Record<IndianLanguageCode, string>; // Canonical name in EN, TE, HI
  aliases: Record<IndianLanguageCode, string[]>; // Common synonyms and local colloquialisms
  description?: Record<IndianLanguageCode, string>;
}

/**
 * Dimension 2: Material Composition & Physical Characteristics
 */
export interface MaterialCompositionDimension {
  primaryMaterial: string; // e.g. 'lignocellulosic_biomass', 'low_density_polyethylene'
  secondaryMaterials: string[];
  isCompositeOrMultiLayer: boolean;
  possibleConditions: WasteCondition[];
  isCombustibleOrRDFCandidate?: boolean;
}

/**
 * Dimension 3: Statutory Waste-Stream Classification under SWM 2026
 */
export interface StatutoryClassificationDimension {
  assignedStream: WasteStreamId | null; // null represents intentional abstention (UNRESOLVED_ABSTAIN)
  resolutionStatus: ResolutionStatus; // 'RESOLVED' | 'SUPPORTED_WITH_CLARIFICATION' | 'UNRESOLVED_ABSTAIN'
  safetyStatus: SafetyStatus; // 'STANDARD' | 'SAFETY_CHECK_REQUIRED'
  safetyCheckNote?: Record<IndianLanguageCode, string>;
  deterministicRuleId?: string; // Associated deterministic rule ID (e.g. 'rule_battery_swm2026')
  itemSpecificPathway?: string; // Specific pathway (e.g. 'battery_deposit_kiosk_or_takeback')
  ruleCitation?: string; // Regulatory clause (e.g. 'SWM Rules 2026 - Schedule II')
}

/**
 * Dimension 4: Preparation and Handling Instructions (EN, TE, HI)
 */
export interface HandlingInstructionsDimension {
  preparationSteps: Record<IndianLanguageCode, string[]>; // Preparation actions before binning
  disposalGuidance: Record<IndianLanguageCode, string>; // Clear disposal prompt for residents
  interimHandling?: Record<IndianLanguageCode, string>; // Safe holding guidance if pickup is pending
}

/**
 * Dimension 5: Local Collection and Disposal Availability
 * Separates national regulatory support from local doorstep verification.
 */
export interface LocalAvailabilityDimension {
  availabilityStatus: DisposalAvailabilityStatus;
  isLocalServiceVerified: boolean;
  localServiceDetails?: LocalServiceVerificationDetails;
}

/**
 * Canonical Verified Knowledge Record Contract.
 * Integrates all 5 dimensions and provenance metadata.
 */
export interface VerifiedKnowledgeRecord {
  id: string;
  reviewStatus: KnowledgeReviewStatus;

  identity: ItemIdentityDimension;
  material: MaterialCompositionDimension;
  classification: StatutoryClassificationDimension;
  handling: HandlingInstructionsDimension;
  availability: LocalAvailabilityDimension;

  provenance: KnowledgeProvenance;
}

/**
 * Validation error structure for schema checking.
 */
export interface ValidationError {
  field: string;
  code: string;
  message: string;
}

/**
 * Strongly typed validation result.
 */
export type ValidationResult<T> =
  | { isValid: true; value: T; errors: [] }
  | { isValid: false; errors: ValidationError[] };

/**
 * Phase 9 Stage 5D.1: Canonical Immutable Knowledge Revision Schema.
 * Harmonized across types, services, blueprint, and Firestore security rules.
 */
export interface KnowledgeRevision {
  id: string; // Document ID matching version, e.g. 'v1', 'v2'
  revisionId?: string; // Backwards-compatible alias for id
  knowledgeId: string; // Canonical item ID, e.g. 'vk_coconut_shell'
  recordId?: string; // Backwards-compatible alias for knowledgeId
  version: number; // Strictly incrementing integer starting from 1
  decision: 'APPROVED' | 'REJECTED' | 'REQUEST_CHANGES' | 'PENDING' | 'DEPRECATED';
  reviewStatus: KnowledgeReviewStatus;
  reviewerUid: string;
  reviewerEmail?: string;
  reviewerRole: ReviewerRole;
  reviewedAt: string; // ISO 8601 string or timestamp
  timestamp?: string | number; // Backwards-compatible alias for reviewedAt
  reviewNotes?: string;
  rejectionReason?: string;
  changeSummary?: string;
  previousVersion?: number;
  snapshot: VerifiedKnowledgeRecord;
  reviewDecision?: HumanReviewDecision;
}

/**
 * Phase 9 Stage 4: Suggestion promotion payload to convert user feedback into a draft record.
 */
export interface SuggestionPromotionPayload {
  suggestionId: string;
  category: string;
  description: string;
  language: IndianLanguageCode;
  submittedByUid?: string;
  submittedByEmail?: string;
  timestamp?: number;
  draftRecord: {
    id?: string;
    source?: InformationSource;
    category: string;
    canonicalName: Record<IndianLanguageCode, string>;
    aliases: Record<IndianLanguageCode, string[]>;
    description?: Record<IndianLanguageCode, string>;
    primaryMaterial: string;
    secondaryMaterials?: string[];
    isCompositeOrMultiLayer?: boolean;
    possibleConditions?: WasteCondition[];
    assignedStream: WasteStreamId | null;
    resolutionStatus: ResolutionStatus;
    safetyStatus: SafetyStatus;
    safetyCheckNote?: Record<IndianLanguageCode, string>;
    deterministicRuleId?: string;
    itemSpecificPathway?: string;
    preparationSteps: Record<IndianLanguageCode, string[]>;
    disposalGuidance: Record<IndianLanguageCode, string>;
    regulatoryCitation?: string;
    regulatorySourceTitle?: string;
    sourceUrl?: string;
  };
}

/**
 * Phase 9 Stage 4: Review action payload.
 */
export interface ReviewActionPayload {
  action: 'APPROVE' | 'REJECT' | 'DEPRECATE';
  recordId: string;
  reviewDecision: HumanReviewDecision;
  modifiedFields?: Partial<VerifiedKnowledgeRecord>;
}

/**
 * Knowledge Review Error Codes for strict error handling and tests.
 */
export type KnowledgeReviewErrorCode =
  | 'UNAUTHORIZED_REVIEWER'
  | 'SELF_APPROVAL_VIOLATION'
  | 'RECORD_NOT_FOUND'
  | 'INVALID_STATUS_TRANSITION'
  | 'SCHEMA_VALIDATION_FAILED'
  | 'PUBLICATION_GATE_FAILED'
  | 'AI_INFERENCE_WITHOUT_EVIDENCE'
  | 'MISSING_REJECTION_REASON'
  | 'VERSION_CONFLICT';

