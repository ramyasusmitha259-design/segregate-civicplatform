/**
 * V1 Waste Taxonomy Data Contracts.
 * Authoritative baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Provides typed, multi-dimensional orthogonal schema for household waste taxonomy:
 * - resolutionStatus (RESOLVED | SUPPORTED_WITH_CLARIFICATION | UNRESOLVED_ABSTAIN)
 * - sourceStatus (AUTHORITATIVE | REQUIRES_VERIFICATION)
 * - safetyStatus (STANDARD | SAFETY_CHECK_REQUIRED)
 * - availabilityStatus (RULE_SUPPORTED | LOCAL_SERVICE_VERIFIED | UNVERIFIED)
 */

import { WasteStreamId, DisposalAvailabilityStatus } from './waste';

export type TaxonomyGroup = 'wet' | 'dry' | 'sanitary' | 'special_care' | 'edge_case';

export type ResolutionStatus =
  | 'RESOLVED'
  | 'SUPPORTED_WITH_CLARIFICATION'
  | 'UNRESOLVED_ABSTAIN';

export type SourceStatus =
  | 'AUTHORITATIVE'
  | 'REQUIRES_VERIFICATION';

export type SafetyStatus =
  | 'STANDARD'
  | 'SAFETY_CHECK_REQUIRED';

export interface TaxonomyEntry {
  id: string;
  itemCategory: string;
  majorGroup: TaxonomyGroup;
  primaryMaterial: string;
  possibleConditions: string[];
  candidateStream: WasteStreamId | null; // null if UNRESOLVED_ABSTAIN
  deterministicRuleId?: string;
  itemSpecificPathway?: string;
  preparationRequirements: string[];
  // Orthogonal status dimensions
  resolutionStatus: ResolutionStatus;
  sourceStatus: SourceStatus;
  safetyStatus: SafetyStatus;
  availabilityStatus: DisposalAvailabilityStatus;
  // Source metadata
  regulatorySource: string;
  ruleCitation: string;
  clarificationTrigger?: string;
  safetyCheckNote?: string;
  notes?: string;
}

export interface TaxonomyCoverageMetrics {
  totalAuditedEntries: number;
  totalDeterministicRules: number;

  // Resolution Dimension (Sums to totalAuditedEntries)
  resolvedCount: number;
  supportedWithClarificationCount: number;
  unresolvedAbstainCount: number;

  // Source Integrity Dimension (Sums to totalAuditedEntries)
  authoritativeCount: number;
  requiresVerificationCount: number;

  // Safety Dimension (Sums to totalAuditedEntries)
  standardSafetyCount: number;
  safetyCheckRequiredCount: number;

  // Availability Dimension (Sums to totalAuditedEntries)
  ruleSupportedCount: number;
  localServiceVerifiedCount: number;
  unverifiedCount: number;
}
