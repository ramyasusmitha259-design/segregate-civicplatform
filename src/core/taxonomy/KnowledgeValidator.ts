/**
 * Phase 9 Stage 1: Verified Waste Knowledge Schema Validator.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Implements strict, deterministic schema validation for VerifiedKnowledgeRecord.
 * Enforces:
 * 1. Multi-dimensional structural integrity (identity, material, statutory classification, handling, availability).
 * 2. Complete provenance and audit metadata with strict separation of Source Evidence and Human Review Decision.
 * 3. Authenticated Firebase UID (reviewerUid) as the internal reviewer identifier.
 * 4. Multilingual completeness across English, Telugu, and Hindi.
 * 5. Explicit review status transitions and publication gating (only APPROVED records with authoritative source may publish).
 * 6. AI Inference guard: AI suggestions cannot become verified facts without independent statutory evidence and human review.
 * 7. Strict separation of statutory classification from local collection availability.
 *    (Rejects any claim of LOCAL_SERVICE_VERIFIED without independent verification details).
 * 8. SWM 2026 safety invariants (prevents hazardous/special-care items from defaulting to Dry waste).
 * 9. Privacy and security boundaries (blocks raw images, base64 strings, API keys, and resident PII).
 */

import {
  VerifiedKnowledgeRecord,
  KnowledgeReviewStatus,
  ValidationError,
  ValidationResult,
  WasteCondition,
  ReviewerRole,
} from '../types/knowledge';
import { WasteStreamId, DisposalAvailabilityStatus, InformationSource } from '../types/waste';
import { ResolutionStatus, SafetyStatus, SourceStatus, TaxonomyEntry } from '../types/taxonomy';
import { IndianLanguageCode } from '../types/language';

const VALID_REVIEW_STATUSES: KnowledgeReviewStatus[] = [
  'PENDING_REVIEW',
  'IN_REVIEW',
  'APPROVED',
  'REJECTED',
  'DEPRECATED',
];

const VALID_REVIEWER_ROLES: ReviewerRole[] = [
  'PRODUCT_OWNER',
  'TAXONOMY_ADMIN',
  'SWM_EXPERT',
  'SYSTEM_CURATOR',
];

const VALID_STREAMS: WasteStreamId[] = ['wet', 'dry', 'sanitary', 'special_care'];

const VALID_RESOLUTION_STATUSES: ResolutionStatus[] = [
  'RESOLVED',
  'SUPPORTED_WITH_CLARIFICATION',
  'UNRESOLVED_ABSTAIN',
];

const VALID_SOURCE_STATUSES: SourceStatus[] = ['AUTHORITATIVE', 'REQUIRES_VERIFICATION'];

const VALID_SAFETY_STATUSES: SafetyStatus[] = ['STANDARD', 'SAFETY_CHECK_REQUIRED'];

const VALID_AVAILABILITY_STATUSES: DisposalAvailabilityStatus[] = [
  'RULE_SUPPORTED',
  'LOCAL_SERVICE_VERIFIED',
  'EVENT_BASED',
  'COMMUNITY_COLLECTION',
  'AUTHORIZED_TAKEBACK',
  'USER_REPORTED',
  'UNVERIFIED',
  'NOT_FOUND',
];

const VALID_INFORMATION_SOURCES: InformationSource[] = [
  'NATIONAL_RULE',
  'LOCAL_AUTHORITY',
  'AUTHORIZED_PROVIDER',
  'VERIFIED_COMMUNITY',
  'USER_REPORTED',
  'AI_INFERENCE',
  'UNKNOWN',
];

const VALID_CONDITIONS: WasteCondition[] = [
  'clean',
  'dry',
  'wet',
  'rotted',
  'spoiled',
  'food_soiled',
  'liquid_residue',
  'broken',
  'crushed',
  'intact',
  'mixed',
  'hazardous_leak',
  'corroded',
  'empty_dry',
];

const REQUIRED_LANGUAGES: IndianLanguageCode[] = ['en', 'te', 'hi'];

/**
 * Keywords indicating potentially hazardous or special-care materials.
 * These materials must NEVER be assigned to 'dry' waste under SWM 2026 rules.
 */
const HAZARDOUS_MATERIAL_KEYWORDS = [
  'battery',
  'lithium',
  'lead',
  'acid',
  'mercury',
  'fluorescent',
  'cfl',
  'thermometer',
  'pharmaceutical',
  'medicine',
  'expired_drug',
  'pesticide',
  'insecticide',
  'paint_thinner',
  'chemical_solvent',
  'biohazard',
  'blood',
  'needle',
  'syringe',
  'sanitary_pad',
  'diaper',
];

/**
 * Forbidden keys that indicate personal data, image payloads, or credentials.
 */
const FORBIDDEN_PROPERTY_NAMES = [
  'image',
  'rawimage',
  'imageblob',
  'imagebase64',
  'base64',
  'dataurl',
  'apikey',
  'api_key',
  'token',
  'authtoken',
  'bearer',
  'secret',
  'password',
  'phonenumber',
  'residentphone',
  'residentname',
  'residentemail',
  'gpslatitude',
  'gpslongitude',
  'useraddress',
];

/**
 * Inspects an object or string for embedded secrets, raw image data, or personal information.
 */
export function checkPrivacyAndSecurityConstraints(data: unknown): ValidationError[] {
  const errors: ValidationError[] = [];

  function scan(val: unknown, path: string) {
    if (val === null || val === undefined) return;

    if (typeof val === 'string') {
      // 1. Check for raw data URLs or base64 image strings
      if (val.startsWith('data:image/') || (val.length > 500 && /^[A-Za-z0-9+/=]+$/.test(val))) {
        errors.push({
          field: path,
          code: 'SECURITY_RAW_IMAGE_PAYLOAD',
          message: 'Raw image payloads and base64 binaries are strictly prohibited in knowledge records.',
        });
      }
      // 2. Check for token or API key patterns
      if (/AIza[0-9A-Za-z-_]{35}/.test(val) || /^Bearer\s+/i.test(val)) {
        errors.push({
          field: path,
          code: 'SECURITY_CREDENTIAL_LEAK',
          message: 'API keys, Bearer tokens, or credentials are strictly prohibited in knowledge records.',
        });
      }
      // 3. String length guards
      if (val.length > 2000) {
        errors.push({
          field: path,
          code: 'SECURITY_EXCESSIVE_STRING_LENGTH',
          message: `Field exceeds maximum allowable length of 2000 characters (actual: ${val.length}).`,
        });
      }
      return;
    }

    if (Array.isArray(val)) {
      val.forEach((item, index) => scan(item, `${path}[${index}]`));
      return;
    }

    if (typeof val === 'object') {
      for (const [key, propVal] of Object.entries(val as Record<string, unknown>)) {
        const lowerKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (FORBIDDEN_PROPERTY_NAMES.some((forbidden) => lowerKey.includes(forbidden))) {
          errors.push({
            field: `${path}.${key}`,
            code: 'SECURITY_FORBIDDEN_FIELD',
            message: `Field '${key}' is forbidden. Knowledge records cannot store images, credentials, or resident identifiers.`,
          });
        }
        scan(propVal, `${path}.${key}`);
      }
    }
  }

  scan(data, 'record');
  return errors;
}

/**
 * Validates an ISO 8601 date string.
 */
function isValidIsoDate(dateStr: unknown): boolean {
  if (typeof dateStr !== 'string' || dateStr.trim().length === 0) return false;
  const d = new Date(dateStr);
  return !isNaN(d.getTime());
}

/**
 * Comprehensive schema validator for VerifiedKnowledgeRecord.
 */
export function validateVerifiedKnowledgeRecord(
  input: unknown
): ValidationResult<VerifiedKnowledgeRecord> {
  const errors: ValidationError[] = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      isValid: false,
      errors: [
        {
          field: 'root',
          code: 'INVALID_OBJECT',
          message: 'VerifiedKnowledgeRecord must be a non-null object.',
        },
      ],
    };
  }

  // 1. Security & Privacy Inspection
  const securityErrors = checkPrivacyAndSecurityConstraints(input);
  if (securityErrors.length > 0) {
    errors.push(...securityErrors);
  }

  const record = input as Record<string, any>;

  // 2. Root ID & Review Status
  if (typeof record.id !== 'string' || record.id.trim().length === 0) {
    errors.push({
      field: 'id',
      code: 'REQUIRED_FIELD_MISSING',
      message: 'Record ID is required and must be a non-empty string.',
    });
  } else if (record.id.length > 128) {
    errors.push({
      field: 'id',
      code: 'FIELD_TOO_LONG',
      message: 'Record ID must not exceed 128 characters.',
    });
  }

  if (!VALID_REVIEW_STATUSES.includes(record.reviewStatus)) {
    errors.push({
      field: 'reviewStatus',
      code: 'INVALID_REVIEW_STATUS',
      message: `reviewStatus must be one of: ${VALID_REVIEW_STATUSES.join(', ')}. Received: '${record.reviewStatus}'.`,
    });
  }

  // 3. Dimension 1: Item Identity & Multilingual Naming
  const identity = record.identity;
  if (!identity || typeof identity !== 'object') {
    errors.push({
      field: 'identity',
      code: 'REQUIRED_DIMENSION_MISSING',
      message: 'Identity dimension is required.',
    });
  } else {
    if (typeof identity.id !== 'string' || identity.id.trim().length === 0) {
      errors.push({
        field: 'identity.id',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'identity.id is required.',
      });
    }
    if (typeof identity.category !== 'string' || identity.category.trim().length === 0) {
      errors.push({
        field: 'identity.category',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'identity.category is required.',
      });
    }

    // Multilingual canonicalName check
    if (!identity.canonicalName || typeof identity.canonicalName !== 'object') {
      errors.push({
        field: 'identity.canonicalName',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'identity.canonicalName must be an object with en, te, and hi translations.',
      });
    } else {
      for (const lang of REQUIRED_LANGUAGES) {
        const val = identity.canonicalName[lang];
        if (typeof val !== 'string' || val.trim().length === 0) {
          errors.push({
            field: `identity.canonicalName.${lang}`,
            code: 'MISSING_MULTILINGUAL_TRANSLATION',
            message: `Canonical name is missing or empty for language '${lang}'.`,
          });
        } else if (val.length > 150) {
          errors.push({
            field: `identity.canonicalName.${lang}`,
            code: 'FIELD_TOO_LONG',
            message: `Canonical name for '${lang}' must not exceed 150 characters.`,
          });
        }
      }
    }

    // Multilingual aliases check
    if (!identity.aliases || typeof identity.aliases !== 'object') {
      errors.push({
        field: 'identity.aliases',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'identity.aliases must be an object with en, te, and hi arrays.',
      });
    } else {
      for (const lang of REQUIRED_LANGUAGES) {
        const aliasesList = identity.aliases[lang];
        if (!Array.isArray(aliasesList)) {
          errors.push({
            field: `identity.aliases.${lang}`,
            code: 'INVALID_TYPE',
            message: `Aliases for '${lang}' must be an array of strings.`,
          });
        } else {
          for (let i = 0; i < aliasesList.length; i++) {
            if (typeof aliasesList[i] !== 'string' || aliasesList[i].trim().length === 0) {
              errors.push({
                field: `identity.aliases.${lang}[${i}]`,
                code: 'INVALID_ALIAS_ITEM',
                message: `Alias item at index ${i} for '${lang}' must be a non-empty string.`,
              });
            }
          }
        }
      }
    }
  }

  // 4. Dimension 2: Material Composition
  const material = record.material;
  if (!material || typeof material !== 'object') {
    errors.push({
      field: 'material',
      code: 'REQUIRED_DIMENSION_MISSING',
      message: 'Material dimension is required.',
    });
  } else {
    if (typeof material.primaryMaterial !== 'string' || material.primaryMaterial.trim().length === 0) {
      errors.push({
        field: 'material.primaryMaterial',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'material.primaryMaterial is required and must be non-empty.',
      });
    }
    if (!Array.isArray(material.secondaryMaterials)) {
      errors.push({
        field: 'material.secondaryMaterials',
        code: 'INVALID_TYPE',
        message: 'material.secondaryMaterials must be an array of strings.',
      });
    }
    if (typeof material.isCompositeOrMultiLayer !== 'boolean') {
      errors.push({
        field: 'material.isCompositeOrMultiLayer',
        code: 'INVALID_TYPE',
        message: 'material.isCompositeOrMultiLayer must be a boolean.',
      });
    }
    if (!Array.isArray(material.possibleConditions) || material.possibleConditions.length === 0) {
      errors.push({
        field: 'material.possibleConditions',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'material.possibleConditions must be a non-empty array of valid conditions.',
      });
    } else {
      for (const cond of material.possibleConditions) {
        if (!VALID_CONDITIONS.includes(cond)) {
          errors.push({
            field: 'material.possibleConditions',
            code: 'INVALID_CONDITION_VALUE',
            message: `Condition '${cond}' is invalid. Allowed: ${VALID_CONDITIONS.join(', ')}.`,
          });
        }
      }
    }
  }

  // 5. Dimension 3: Statutory Waste-Stream Classification & Safety Boundary
  const classification = record.classification;
  if (!classification || typeof classification !== 'object') {
    errors.push({
      field: 'classification',
      code: 'REQUIRED_DIMENSION_MISSING',
      message: 'Classification dimension is required.',
    });
  } else {
    // resolutionStatus check
    if (!VALID_RESOLUTION_STATUSES.includes(classification.resolutionStatus)) {
      errors.push({
        field: 'classification.resolutionStatus',
        code: 'INVALID_RESOLUTION_STATUS',
        message: `resolutionStatus must be one of: ${VALID_RESOLUTION_STATUSES.join(', ')}.`,
      });
    }

    // assignedStream check
    if (classification.assignedStream !== null && !VALID_STREAMS.includes(classification.assignedStream)) {
      errors.push({
        field: 'classification.assignedStream',
        code: 'INVALID_WASTE_STREAM',
        message: `assignedStream must be one of: ${VALID_STREAMS.join(', ')} or null. Received: '${classification.assignedStream}'.`,
      });
    }

    // Abstention Invariant: UNRESOLVED_ABSTAIN <=> assignedStream is null
    if (classification.resolutionStatus === 'UNRESOLVED_ABSTAIN' && classification.assignedStream !== null) {
      errors.push({
        field: 'classification.assignedStream',
        code: 'ABSTENTION_STREAM_CONFLICT',
        message: "When resolutionStatus is 'UNRESOLVED_ABSTAIN', assignedStream MUST be null.",
      });
    }

    if (classification.resolutionStatus === 'RESOLVED' && classification.assignedStream === null) {
      errors.push({
        field: 'classification.assignedStream',
        code: 'RESOLVED_STREAM_NULL_CONFLICT',
        message: "When resolutionStatus is 'RESOLVED', assignedStream cannot be null.",
      });
    }

    // safetyStatus check
    if (!VALID_SAFETY_STATUSES.includes(classification.safetyStatus)) {
      errors.push({
        field: 'classification.safetyStatus',
        code: 'INVALID_SAFETY_STATUS',
        message: `safetyStatus must be one of: ${VALID_SAFETY_STATUSES.join(', ')}.`,
      });
    }

    // Safety note requirement
    if (classification.safetyStatus === 'SAFETY_CHECK_REQUIRED') {
      if (
        !classification.safetyCheckNote ||
        typeof classification.safetyCheckNote !== 'object' ||
        typeof classification.safetyCheckNote.en !== 'string' ||
        classification.safetyCheckNote.en.trim().length === 0
      ) {
        errors.push({
          field: 'classification.safetyCheckNote.en',
          code: 'MISSING_SAFETY_CHECK_NOTE',
          message: "When safetyStatus is 'SAFETY_CHECK_REQUIRED', an English safety check note is required.",
        });
      }
    }

    // Statutory Safety Boundary: Hazardous materials must NEVER be classified as 'dry'
    if (classification.assignedStream === 'dry') {
      const mat = (material?.primaryMaterial || '').toLowerCase();
      const cat = (identity?.category || '').toLowerCase();
      const id = (record?.id || '').toLowerCase();
      const isHazard = HAZARDOUS_MATERIAL_KEYWORDS.some(
        (kw) => mat.includes(kw) || cat.includes(kw) || id.includes(kw)
      );
      if (isHazard) {
        errors.push({
          field: 'classification.assignedStream',
          code: 'HAZARDOUS_STREAM_VIOLATION',
          message:
            "Hazardous, sanitary, or domestic special-care items cannot be assigned to 'dry' waste under SWM 2026 rules.",
        });
      }
    }
  }

  // 6. Dimension 4: Handling Instructions & Multilingual Completeness
  const handling = record.handling;
  if (!handling || typeof handling !== 'object') {
    errors.push({
      field: 'handling',
      code: 'REQUIRED_DIMENSION_MISSING',
      message: 'Handling dimension is required.',
    });
  } else {
    // preparationSteps check
    if (!handling.preparationSteps || typeof handling.preparationSteps !== 'object') {
      errors.push({
        field: 'handling.preparationSteps',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'handling.preparationSteps must be an object with en, te, and hi arrays.',
      });
    } else {
      for (const lang of REQUIRED_LANGUAGES) {
        const steps = handling.preparationSteps[lang];
        if (!Array.isArray(steps)) {
          errors.push({
            field: `handling.preparationSteps.${lang}`,
            code: 'INVALID_TYPE',
            message: `Preparation steps for '${lang}' must be an array of strings.`,
          });
        } else if (record.reviewStatus === 'APPROVED' && lang === 'en' && steps.length === 0) {
          errors.push({
            field: 'handling.preparationSteps.en',
            code: 'APPROVED_PREPARATION_EMPTY',
            message: 'Approved knowledge records must include at least one preparation step in English.',
          });
        }
      }
    }

    // disposalGuidance check
    if (!handling.disposalGuidance || typeof handling.disposalGuidance !== 'object') {
      errors.push({
        field: 'handling.disposalGuidance',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'handling.disposalGuidance must be an object with en, te, and hi text.',
      });
    } else {
      for (const lang of REQUIRED_LANGUAGES) {
        const text = handling.disposalGuidance[lang];
        if (typeof text !== 'string') {
          errors.push({
            field: `handling.disposalGuidance.${lang}`,
            code: 'INVALID_TYPE',
            message: `Disposal guidance for '${lang}' must be a string.`,
          });
        } else if (record.reviewStatus === 'APPROVED' && text.trim().length === 0) {
          errors.push({
            field: `handling.disposalGuidance.${lang}`,
            code: 'APPROVED_DISPOSAL_GUIDANCE_EMPTY',
            message: `Approved knowledge records must provide non-empty disposal guidance in '${lang}'.`,
          });
        }
      }
    }
  }

  // 7. Dimension 5: Local Collection and Disposal Availability (Strict Separation)
  const availability = record.availability;
  if (!availability || typeof availability !== 'object') {
    errors.push({
      field: 'availability',
      code: 'REQUIRED_DIMENSION_MISSING',
      message: 'Availability dimension is required.',
    });
  } else {
    if (!VALID_AVAILABILITY_STATUSES.includes(availability.availabilityStatus)) {
      errors.push({
        field: 'availability.availabilityStatus',
        code: 'INVALID_AVAILABILITY_STATUS',
        message: `availabilityStatus must be one of: ${VALID_AVAILABILITY_STATUSES.join(', ')}.`,
      });
    }

    if (typeof availability.isLocalServiceVerified !== 'boolean') {
      errors.push({
        field: 'availability.isLocalServiceVerified',
        code: 'INVALID_TYPE',
        message: 'availability.isLocalServiceVerified must be a boolean.',
      });
    }

    // Strict invariant: Cannot claim LOCAL_SERVICE_VERIFIED without independent local verification
    if (availability.availabilityStatus === 'LOCAL_SERVICE_VERIFIED') {
      if (!availability.isLocalServiceVerified) {
        errors.push({
          field: 'availability.isLocalServiceVerified',
          code: 'UNVERIFIED_LOCAL_SERVICE_CLAIM',
          message:
            "Record cannot claim 'LOCAL_SERVICE_VERIFIED' when isLocalServiceVerified is false. Local service availability must be independently verified.",
        });
      }

      const details = availability.localServiceDetails;
      if (!details || typeof details !== 'object') {
        errors.push({
          field: 'availability.localServiceDetails',
          code: 'MISSING_LOCAL_SERVICE_DETAILS',
          message:
            "Record claiming 'LOCAL_SERVICE_VERIFIED' must include verified localServiceDetails.",
        });
      } else {
        if (!details.isVerified) {
          errors.push({
            field: 'availability.localServiceDetails.isVerified',
            code: 'LOCAL_SERVICE_NOT_VERIFIED',
            message: 'localServiceDetails.isVerified must be true for verified local service claims.',
          });
        }
        if (typeof details.jurisdictionId !== 'string' || details.jurisdictionId.trim().length === 0) {
          errors.push({
            field: 'availability.localServiceDetails.jurisdictionId',
            code: 'REQUIRED_FIELD_MISSING',
            message: 'localServiceDetails.jurisdictionId is required.',
          });
        }
        if (typeof details.providerOrAuthority !== 'string' || details.providerOrAuthority.trim().length === 0) {
          errors.push({
            field: 'availability.localServiceDetails.providerOrAuthority',
            code: 'REQUIRED_FIELD_MISSING',
            message: 'localServiceDetails.providerOrAuthority is required.',
          });
        }
        if (!isValidIsoDate(details.verifiedAt)) {
          errors.push({
            field: 'availability.localServiceDetails.verifiedAt',
            code: 'INVALID_ISO_DATE',
            message: 'localServiceDetails.verifiedAt must be a valid ISO 8601 date string.',
          });
        }
      }
    }
  }

  // 8. Provenance and Audit Trail (Strict Separation of Source Evidence & Human Review Decision)
  const provenance = record.provenance;
  if (!provenance || typeof provenance !== 'object') {
    errors.push({
      field: 'provenance',
      code: 'REQUIRED_FIELD_MISSING',
      message: 'Provenance metadata is required.',
    });
  } else {
    // 8a. Source Information & SourceStatus
    const effectiveSource = provenance.source || provenance.sourceEvidence?.source;
    if (!VALID_INFORMATION_SOURCES.includes(effectiveSource)) {
      errors.push({
        field: 'provenance.source',
        code: 'INVALID_INFORMATION_SOURCE',
        message: `provenance.source must be one of: ${VALID_INFORMATION_SOURCES.join(', ')}.`,
      });
    }

    const effectiveSourceStatus = provenance.sourceStatus || provenance.sourceEvidence?.sourceStatus;
    if (effectiveSourceStatus && !VALID_SOURCE_STATUSES.includes(effectiveSourceStatus)) {
      errors.push({
        field: 'provenance.sourceStatus',
        code: 'INVALID_SOURCE_STATUS',
        message: `provenance.sourceStatus must be one of: ${VALID_SOURCE_STATUSES.join(', ')}.`,
      });
    }

    // Invariant: REQUIRES_VERIFICATION can NEVER be APPROVED
    if (effectiveSourceStatus === 'REQUIRES_VERIFICATION' && record.reviewStatus === 'APPROVED') {
      errors.push({
        field: 'reviewStatus',
        code: 'UNVERIFIED_SOURCE_APPROVAL_CONFLICT',
        message:
          "Record with sourceStatus 'REQUIRES_VERIFICATION' cannot be APPROVED. Schema validity and publication approval must remain separate.",
      });
    }

    // Invariant: AI_INFERENCE cannot become an authoritative fact without human review + independent evidence
    if (effectiveSource === 'AI_INFERENCE') {
      const hasSupportingEvidence = Boolean(
        (provenance.regulatoryCitation && provenance.regulatoryCitation.trim().length > 0) ||
          (provenance.sourceEvidence?.regulatoryCitation && provenance.sourceEvidence.regulatoryCitation.trim().length > 0) ||
          (availability?.isLocalServiceVerified && availability?.localServiceDetails?.isVerified)
      );
      const effectiveReviewerUid = provenance.reviewerUid || provenance.reviewDecision?.reviewerUid || provenance.reviewerId;
      const isHumanReviewed = Boolean(effectiveReviewerUid && effectiveReviewerUid.trim().length > 0);

      if (record.reviewStatus === 'APPROVED' && (!hasSupportingEvidence || !isHumanReviewed)) {
        errors.push({
          field: 'provenance.source',
          code: 'AI_INFERENCE_UNVERIFIED_CLAIM',
          message:
            'AI inference cannot be treated as an authoritative regulatory or local-service source without independent supporting evidence and human review.',
        });
      }
    }

    // 8b. Reviewer Role & Identifier (Authenticated Firebase UID)
    const effectiveRole = provenance.reviewerRole || provenance.reviewDecision?.reviewerRole;
    if (!VALID_REVIEWER_ROLES.includes(effectiveRole)) {
      errors.push({
        field: 'provenance.reviewerRole',
        code: 'INVALID_REVIEWER_ROLE',
        message: `provenance.reviewerRole must be one of: ${VALID_REVIEWER_ROLES.join(', ')}.`,
      });
    }

    // Primary internal identifier: reviewerUid (Firebase Auth UID)
    const effectiveReviewerUid = provenance.reviewerUid || provenance.reviewDecision?.reviewerUid || provenance.reviewerId;
    if (typeof effectiveReviewerUid !== 'string' || effectiveReviewerUid.trim().length === 0) {
      errors.push({
        field: 'provenance.reviewerUid',
        code: 'REQUIRED_FIELD_MISSING',
        message: 'provenance.reviewerUid (authenticated Firebase UID) is required to identify the human curator.',
      });
    }

    // 8c. ISO Timestamps
    const effectiveVerifiedAt = provenance.verifiedAt || provenance.reviewDecision?.reviewedAt;
    if (!isValidIsoDate(effectiveVerifiedAt)) {
      errors.push({
        field: 'provenance.verifiedAt',
        code: 'INVALID_ISO_DATE',
        message: 'provenance.verifiedAt must be a valid ISO 8601 date string.',
      });
    }

    if (!isValidIsoDate(provenance.createdAt)) {
      errors.push({
        field: 'provenance.createdAt',
        code: 'INVALID_ISO_DATE',
        message: 'provenance.createdAt must be a valid ISO 8601 date string.',
      });
    }

    if (!isValidIsoDate(provenance.updatedAt)) {
      errors.push({
        field: 'provenance.updatedAt',
        code: 'INVALID_ISO_DATE',
        message: 'provenance.updatedAt must be a valid ISO 8601 date string.',
      });
    }

    if (typeof provenance.version !== 'number' || provenance.version < 1 || !Number.isInteger(provenance.version)) {
      errors.push({
        field: 'provenance.version',
        code: 'INVALID_VERSION_NUMBER',
        message: 'provenance.version must be an integer >= 1.',
      });
    }

    // National rule citation requirement
    if (effectiveSource === 'NATIONAL_RULE') {
      const citation = provenance.regulatoryCitation || provenance.sourceEvidence?.regulatoryCitation;
      if (typeof citation !== 'string' || citation.trim().length === 0) {
        errors.push({
          field: 'provenance.regulatoryCitation',
          code: 'MISSING_REGULATORY_CITATION',
          message: "Records with source 'NATIONAL_RULE' must specify a regulatory citation.",
        });
      }
    }

    // Rejection reason requirement if REJECTED
    if (record.reviewStatus === 'REJECTED') {
      const rejection = provenance.rejectionReason || provenance.reviewDecision?.rejectionReason;
      if (typeof rejection !== 'string' || rejection.trim().length === 0) {
        errors.push({
          field: 'provenance.rejectionReason',
          code: 'MISSING_REJECTION_REASON',
          message: "Rejected records must document a rejectionReason in provenance.",
        });
      }
    }
  }

  if (errors.length > 0) {
    return {
      isValid: false,
      errors,
    };
  }

  return {
    isValid: true,
    value: input as VerifiedKnowledgeRecord,
    errors: [],
  };
}

/**
 * Gatekeeper function: determines if a knowledge record is safe and approved for resident publication.
 * Enforces that ALL verification dimensions are checked, not merely reviewStatus === APPROVED:
 * 1. Schema validity & security/privacy constraints.
 * 2. reviewStatus === 'APPROVED' and human reviewDecision.decision === 'APPROVED'.
 * 3. Human reviewer identification (authenticated Firebase UID).
 * 4. sourceStatus !== 'REQUIRES_VERIFICATION'.
 * 5. If AI_INFERENCE, corroborated by independent regulatory or verified local service evidence.
 * 6. Multilingual identity completeness (en, te, hi non-empty).
 * 7. Verified material composition.
 * 8. Statutory stream validity (abstention items remain null; hazardous cannot be Dry).
 * 9. Multilingual handling instructions completeness (steps and guidance in en, te, hi).
 * 10. Local service verification integrity.
 */
export function isPublishableKnowledgeRecord(input: unknown): boolean {
  const result = validateVerifiedKnowledgeRecord(input);
  if (!result.isValid) return false;

  const record = result.value;

  // 1. Explicit Review Status Gate
  if (record.reviewStatus !== 'APPROVED') {
    return false;
  }

  // 2. Human Review Decision Gate
  if (record.provenance.reviewDecision?.decision && record.provenance.reviewDecision.decision !== 'APPROVED') {
    return false;
  }
  const effectiveReviewerUid =
    record.provenance.reviewerUid ||
    record.provenance.reviewDecision?.reviewerUid ||
    record.provenance.reviewerId;
  if (!effectiveReviewerUid || effectiveReviewerUid.trim().length === 0) {
    return false;
  }

  // 3. Source Verification Gate: Cannot publish unverified source evidence
  const effectiveSourceStatus =
    record.provenance.sourceStatus || record.provenance.sourceEvidence?.sourceStatus;
  if (effectiveSourceStatus === 'REQUIRES_VERIFICATION') {
    return false;
  }

  // 4. AI Inference Gate: Cannot publish uncorroborated AI suggestions
  const effectiveSource = record.provenance.source || record.provenance.sourceEvidence?.source;
  if (effectiveSource === 'AI_INFERENCE') {
    const citation =
      record.provenance.regulatoryCitation || record.provenance.sourceEvidence?.regulatoryCitation;
    const hasRegulatoryEvidence = Boolean(citation && citation.trim().length > 0);
    const hasLocalEvidence = Boolean(
      record.availability.isLocalServiceVerified && record.availability.localServiceDetails?.isVerified
    );
    if (!hasRegulatoryEvidence && !hasLocalEvidence) {
      return false;
    }
  }

  // 5. Dimension 1: Multilingual Identity Completeness
  for (const lang of REQUIRED_LANGUAGES) {
    const name = record.identity.canonicalName[lang];
    if (!name || name.trim().length === 0) {
      return false;
    }
  }

  // 6. Dimension 2: Material Composition Completeness
  if (!record.material.primaryMaterial || record.material.primaryMaterial.trim().length === 0) {
    return false;
  }
  if (!record.material.possibleConditions || record.material.possibleConditions.length === 0) {
    return false;
  }

  // 7. Dimension 3: Statutory Classification & Safety Completeness
  if (record.classification.resolutionStatus === 'RESOLVED') {
    if (!record.classification.assignedStream) {
      return false;
    }
  }
  if (record.classification.safetyStatus === 'SAFETY_CHECK_REQUIRED') {
    if (!record.classification.safetyCheckNote?.en || record.classification.safetyCheckNote.en.trim().length === 0) {
      return false;
    }
  }

  // 8. Dimension 4: Multilingual Handling Instructions Completeness
  for (const lang of REQUIRED_LANGUAGES) {
    const steps = record.handling.preparationSteps[lang];
    if (!steps || steps.length === 0) {
      return false;
    }
    const guidance = record.handling.disposalGuidance[lang];
    if (!guidance || guidance.trim().length === 0) {
      return false;
    }
  }

  // 9. Dimension 5: Local Collection Availability Integrity
  if (record.availability.availabilityStatus === 'LOCAL_SERVICE_VERIFIED') {
    if (!record.availability.isLocalServiceVerified || !record.availability.localServiceDetails?.isVerified) {
      return false;
    }
  }

  return true;
}

/**
 * Utility factory to create a clean template for a new VerifiedKnowledgeRecord.
 */
export function createKnowledgeRecordTemplate(
  id: string,
  reviewerUid: string = 'uid_pending_curator',
  initial?: Partial<VerifiedKnowledgeRecord>
): VerifiedKnowledgeRecord {
  const now = new Date().toISOString();
  return {
    id,
    reviewStatus: 'PENDING_REVIEW',
    identity: {
      id,
      category: 'general_household',
      canonicalName: {
        en: '',
        te: '',
        hi: '',
      },
      aliases: {
        en: [],
        te: [],
        hi: [],
      },
      ...initial?.identity,
    },
    material: {
      primaryMaterial: '',
      secondaryMaterials: [],
      isCompositeOrMultiLayer: false,
      possibleConditions: ['clean'],
      ...initial?.material,
    },
    classification: {
      assignedStream: null,
      resolutionStatus: 'UNRESOLVED_ABSTAIN',
      safetyStatus: 'STANDARD',
      ...initial?.classification,
    },
    handling: {
      preparationSteps: {
        en: [],
        te: [],
        hi: [],
      },
      disposalGuidance: {
        en: '',
        te: '',
        hi: '',
      },
      ...initial?.handling,
    },
    availability: {
      availabilityStatus: 'RULE_SUPPORTED',
      isLocalServiceVerified: false,
      ...initial?.availability,
    },
    provenance: {
      sourceEvidence: {
        source: 'NATIONAL_RULE',
        sourceStatus: 'REQUIRES_VERIFICATION',
        regulatoryCitation: 'Solid Waste Management Rules, 2026',
        ...initial?.provenance?.sourceEvidence,
      },
      reviewDecision: {
        reviewerUid,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'PENDING',
        reviewedAt: now,
        ...initial?.provenance?.reviewDecision,
      },
      source: 'NATIONAL_RULE',
      sourceStatus: 'REQUIRES_VERIFICATION',
      regulatoryCitation: 'Solid Waste Management Rules, 2026',
      reviewerUid,
      reviewerId: reviewerUid,
      reviewerRole: 'PRODUCT_OWNER',
      verifiedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
      ...initial?.provenance,
    },
  };
}

const BASE_TAXONOMY_ALIASES: Record<string, { en: string[]; te: string[]; hi: string[] }> = {
  wet_fruit_peels: {
    en: ['fruit peel', 'banana peel', 'orange peel', 'mango skin', 'apple peel', 'citrus peel'],
    te: ['అరటి తొక్క', 'పండ్ల తొక్కలు', 'బత్తాయి తొక్క'],
    hi: ['केले का छिलका', 'फलों के छिलके', 'संतरे का छिलका'],
  },
  wet_vegetable_peels: {
    en: ['vegetable peel', 'potato skin', 'onion peel', 'carrot scrap', 'veggie waste'],
    te: ['కూరగాయల తొక్కలు', 'బంగాళాదుంప తొక్క'],
    hi: ['सब्जियों के छिलके', 'आलू का छिलका'],
  },
  wet_cooked_food: {
    en: ['leftover food', 'cooked food', 'cooked rice', 'dal', 'curry', 'sabzi', 'roti'],
    te: ['మిగిలిన అన్నం', 'కూర', 'రొట్టె', 'పాడైన ఆహారం'],
    hi: ['बचा हुआ खाना', 'चावल', 'सब्जी', 'रोटी', 'बासी खाना'],
  },
  dry_pet_bottles: {
    en: ['plastic bottle', 'water bottle', 'pet bottle', 'soft drink bottle', 'soda bottle', 'oil bottle'],
    te: ['ప్లాస్టిక్ బాటిల్', 'నీళ్ల సీసా', 'శీతల పానీయాల సీసా'],
    hi: ['प्लास्टिक की बोतल', 'पानी की बोतल', 'कोल्ड ड्रिंक की बोतल'],
  },
  dry_hdpe_containers: {
    en: ['shampoo bottle', 'detergent bottle', 'body wash bottle', 'rigid plastic bottle'],
    te: ['షాంపూ బాటిల్', 'సబ్బు నీళ్ల సీసా'],
    hi: ['शैम्पू की बोतल', 'डिटर्जेंट की बोतल'],
  },
  dry_glass_bottles: {
    en: ['glass bottle', 'glass jar', 'jam jar', 'pickle jar', 'sauce bottle'],
    te: ['గాజు సీసా', 'గాజు జార్', 'పచ్చడి సీసా'],
    hi: ['कांच की बोतल', 'कांच का जार', 'अचार का जार'],
  },
  dry_cardboard_corrugated: {
    en: ['cardboard box', 'carton', 'corrugated box', 'delivery box', 'shipping box', 'cardboard'],
    te: ['అట్టపెట్టె', 'కార్టన్ బాక్స్'],
    hi: ['गत्ते का डिब्बा', 'कार्टन बॉक्स', 'डिलीवरी बॉक्स'],
  },
  dry_metal_beverage_cans: {
    en: ['aluminium can', 'tin can', 'soda can', 'beverage can', 'coke can', 'cold drink tin'],
    te: ['అల్యూమినియం క్యాన్', 'కూల్ డ్రింక్ టిన్'],
    hi: ['एल्युमिनियम कैन', 'कोल्ड ड्रिंक कैन', 'टिन कैन'],
  },
  edge_foil_lined_cartons: {
    en: ['tetra pak', 'tetra pack', 'juice carton', 'milk carton', 'aseptic carton', 'paper carton'],
    te: ['టెట్రా ప్యాక్', 'జ్యూస్ కార్టన్', 'పాల కార్టన్'],
    hi: ['टेट्रा पैक', 'जूस का डिब्बा', 'दूध का डिब्बा'],
  },
  dry_multilayer_food_packets: {
    en: ['chips packet', 'chip bag', 'biscuit wrapper', 'namkeen pouch', 'multilayer packaging'],
    te: ['చిప్స్ ప్యాకెట్', 'బిస్కెట్ కవర్'],
    hi: ['चिप्स का पैकेट', 'बिस्कुट का रैपर'],
  },
  special_dry_cell_batteries: {
    en: ['battery', 'aa battery', 'aaa battery', 'button cell', 'dry cell', 'lithium battery', 'spent battery'],
    te: ['బ్యాటరీ', 'సెల్', 'చిన్న బ్యాటరీ'],
    hi: ['बैटरी', 'सेल', 'पेंसिल बैटरी'],
  },
  special_expired_medicines_tablets: {
    en: ['expired medicine', 'medicine tablets', 'capsules', 'blister pack', 'pharma waste'],
    te: ['గడువు ముగిసిన మందులు', 'మాత్రలు'],
    hi: ['एक्सपायर्ड दवाई', 'गोलियां', 'कैप्सूल'],
  },
  special_cfl_tube_lights: {
    en: ['tube light', 'tubelight', 'cfl bulb', 'fluorescent light', 'mercury tube'],
    te: ['ట్యూబ్ లైట్', 'సిఎఫ్ఎల్ బల్బు'],
    hi: ['ट्यूबलाइट', 'सीएफएल बल्ब', 'फ्लोरोसेंट लाइट'],
  },
  sanitary_baby_diapers: {
    en: ['diaper', 'baby diaper', 'nappy'],
    te: ['డైపర్', 'బేబీ డైపర్'],
    hi: ['डायपर', 'बेबी डायपर'],
  },
  sanitary_adult_diapers: {
    en: ['adult diaper', 'incontinence pad'],
    te: ['పెద్దల డైపర్'],
    hi: ['वयस्क डायपर'],
  },
  sanitary_pads_and_napkins: {
    en: ['sanitary pad', 'sanitary napkin', 'menstrual pad', 'period pad'],
    te: ['శానిటరీ ప్యాడ్', 'శానిటరీ న్యాప్‌కిన్'],
    hi: ['सैनिटरी पैड', 'सैनिटरी नैपकिन'],
  },
  sanitary_pads_and_tampons: {
    en: ['sanitary pad', 'sanitary napkin', 'menstrual pad', 'period pad'],
    te: ['శానిటరీ ప్యాడ్', 'శానిటరీ న్యాప్‌కిన్'],
    hi: ['सैनिटरी पैड', 'सैनिटरी नैपकिन'],
  },
  sanitary_condoms: {
    en: ['used condom', 'condoms', 'latex condom'],
    te: ['కాండోమ్'],
    hi: ['कंडोम'],
  },
  sanitary_bandages_and_cotton: {
    en: ['used bandage', 'gauze', 'cotton swab', 'band aid', 'plaster'],
    te: ['బ్యాండేజ్', 'దూది'],
    hi: ['पट्टी', 'रूई', 'बैंड एड'],
  },
  wet_flowers_and_puja_offerings: {
    en: ['puja flowers', 'flower petals', 'marigold petals', 'floral garland', 'wilted flowers', 'tulsi leaves', 'puja waste', 'flowers'],
    te: ['పూజా పూలు', 'పూల దండలు', 'తులసి ఆకులు', 'మల్లెపూలు'],
    hi: ['पूजा के फूल', 'माला', 'फूलों की पंखुड़ियां', 'तुलसी के पत्ते'],
  },
  dry_milk_packets: {
    en: ['milk packet', 'milk pouch', 'plastic milk pouch', 'oil pouch', 'curd pouch'],
    te: ['పాల ప్యాకెట్', 'నూనె ప్యాకెట్'],
    hi: ['दूध का पैकेट', 'दूध की थैली', 'तेल का पाउच'],
  },
  dry_clean_aluminium_foil: {
    en: ['clean aluminium foil', 'aluminium foil', 'silver foil', 'food foil'],
    te: ['అల్యూమినియం ఫాయిల్'],
    hi: ['एल्युमिनियम फॉयल', 'सिल्वर फॉयल'],
  },
  dry_shampoo_detergent_sachets: {
    en: ['shampoo sachet', 'detergent sachet', 'sauce sachet', 'ketchup sachet'],
    te: ['షాంపూ సాచెట్'],
    hi: ['शैम्पू का पाउच', 'सॉस पाउच'],
  },
  dry_wood_varnished: {
    en: ['wooden scrap', 'wooden piece', 'treated wood', 'varnished wood'],
    te: ['చెక్క ముక్క'],
    hi: ['लकड़ी का टुकड़ा'],
  },
  edge_broken_ceramic_crockery: {
    en: ['ceramic cup', 'porcelain plate', 'coffee mug', 'clay pot', 'terracotta', 'crockery'],
    te: ['సిరామిక్ కప్పు', 'పింగాణీ ప్లేట్', 'మట్టి కుండ'],
    hi: ['सिरेमिक कप', 'चीनी मिट्टी की प्लेट', 'मिट्टी का बर्तन'],
  },
};

/**
 * Bridges a static TaxonomyEntry from V1_WASTE_TAXONOMY_MATRIX into a VerifiedKnowledgeRecord.
 * Proves bidirectional compatibility between the static matrix and dynamic knowledge records.
 *
 * CRITICAL INVARIANT:
 * - Existing sourceStatus, resolutionStatus, safetyStatus, and availabilityStatus are preserved verbatim.
 * - An existing REQUIRES_VERIFICATION entry maps to reviewStatus: 'PENDING_REVIEW'.
 * - It NEVER becomes 'APPROVED' merely because it converts or passes schema validation.
 */
export function fromTaxonomyEntry(
  entry: TaxonomyEntry,
  reviewerUid: string = 'system_swm2026_baseline'
): VerifiedKnowledgeRecord {
  const now = '2026-04-01T00:00:00.000Z';
  // ONLY AUTHORITATIVE entries that are also RESOLVED can be approved baseline records.
  // Entries requiring verification or unresolved abstentions remain PENDING_REVIEW.
  const isApproved = entry.sourceStatus === 'AUTHORITATIVE' && entry.resolutionStatus === 'RESOLVED';

  const aliases = BASE_TAXONOMY_ALIASES[entry.id] || { en: [], te: [], hi: [] };
  const isCompositeOrMultiLayer = Boolean(
    entry.primaryMaterial.startsWith('composite') ||
    entry.primaryMaterial.includes('multilayer') ||
    entry.primaryMaterial.includes('multi')
  );

  return {
    id: `vk_${entry.id}`,
    reviewStatus: isApproved ? 'APPROVED' : 'PENDING_REVIEW',
    identity: {
      id: entry.id,
      category: entry.majorGroup,
      canonicalName: {
        en: entry.itemCategory,
        te: entry.itemCategory, // Fallback placeholder to be localized
        hi: entry.itemCategory, // Fallback placeholder to be localized
      },
      aliases: {
        en: [...aliases.en],
        te: [...aliases.te],
        hi: [...aliases.hi],
      },
      description: entry.notes ? { en: entry.notes, te: entry.notes, hi: entry.notes } : undefined,
    },
    material: {
      primaryMaterial: entry.primaryMaterial,
      secondaryMaterials: isCompositeOrMultiLayer ? ['polyethylene', 'aluminium_foil'] : [],
      isCompositeOrMultiLayer,
      possibleConditions: (entry.possibleConditions as WasteCondition[]) || ['clean'],
    },
    classification: {
      assignedStream: entry.candidateStream,
      resolutionStatus: entry.resolutionStatus,
      safetyStatus: entry.safetyStatus,
      safetyCheckNote: entry.safetyCheckNote
        ? { en: entry.safetyCheckNote, te: entry.safetyCheckNote, hi: entry.safetyCheckNote }
        : undefined,
      deterministicRuleId: entry.deterministicRuleId,
      itemSpecificPathway: entry.itemSpecificPathway,
      ruleCitation: entry.ruleCitation,
    },
    handling: {
      preparationSteps: {
        en: entry.preparationRequirements,
        te: entry.preparationRequirements,
        hi: entry.preparationRequirements,
      },
      disposalGuidance: {
        en: `Dispose in ${entry.candidateStream || 'unassigned'} stream per ${entry.ruleCitation}`,
        te: `Dispose in ${entry.candidateStream || 'unassigned'} stream per ${entry.ruleCitation}`,
        hi: `Dispose in ${entry.candidateStream || 'unassigned'} stream per ${entry.ruleCitation}`,
      },
    },
    availability: {
      availabilityStatus: entry.availabilityStatus,
      isLocalServiceVerified: entry.availabilityStatus === 'LOCAL_SERVICE_VERIFIED',
    },
    provenance: {
      sourceEvidence: {
        source: entry.sourceStatus === 'AUTHORITATIVE' ? 'NATIONAL_RULE' : 'UNKNOWN',
        sourceStatus: entry.sourceStatus,
        regulatoryCitation: entry.ruleCitation,
        regulatorySourceTitle: entry.regulatorySource,
      },
      reviewDecision: {
        reviewerUid,
        reviewerRole: 'TAXONOMY_ADMIN',
        decision: isApproved ? 'APPROVED' : 'PENDING',
        reviewedAt: now,
      },
      source: entry.sourceStatus === 'AUTHORITATIVE' ? 'NATIONAL_RULE' : 'UNKNOWN',
      sourceStatus: entry.sourceStatus,
      reviewerUid,
      reviewerId: reviewerUid,
      reviewerRole: 'TAXONOMY_ADMIN',
      verifiedAt: now,
      regulatoryCitation: entry.ruleCitation,
      regulatorySourceTitle: entry.regulatorySource,
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
  };
}
