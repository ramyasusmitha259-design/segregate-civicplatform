/**
 * Waste segregation rules engine contracts.
 * Authoritative framework: Solid Waste Management Rules, 2026 (SWM_2026).
 * Enforces verified hierarchical jurisdictions and complete source attribution.
 */

import { WasteStreamId, InformationSource, DisposalAvailabilityStatus } from './waste';
import { IndianLanguageCode } from './language';

export type RuleVerificationStatus = 'VERIFIED' | 'PROVISIONAL' | 'COMMUNITY_REPORTED';

export interface RegulatoryRule {
  id: string;
  ruleVersion: 'SWM_2026';
  jurisdictionId: string;
  wasteTypeKeyword: string;
  stream: WasteStreamId;
  preparationInstructions: Record<IndianLanguageCode, string[]>;
  disposalInstruction: Record<IndianLanguageCode, string>;
  itemSpecificPathway?: string;
  source: InformationSource;
  issuingAuthority: string;
  sourceTitle: string;
  sourceUrl: string;
  effectiveFrom: string; // '2026-04-01'
  effectiveUntil?: string;
  lastVerifiedAt: string;
  verificationStatus: RuleVerificationStatus;
  defaultAvailability: DisposalAvailabilityStatus;
  interimGuidance?: Record<IndianLanguageCode, string>;
}

export interface JurisdictionHierarchy {
  country: 'IN';
  state?: string;
  city?: string;
  localAuthority?: string;
  isLocalAuthorityVerified: boolean;
  activeFramework: 'SWM_2026';
}
