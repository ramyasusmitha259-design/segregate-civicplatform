/**
 * Waste classification and visual stream contracts.
 * Authoritative framework: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Core Principles:
 * 1. Waste Stream is the authoritative statutory classification.
 * 2. Container colors are local presentation conventions, NOT universal federal mandates.
 * 3. UNKNOWN IS A VALID RESULT: It is strictly preferable to abstain than to emit an incorrect stream.
 * 4. Regulatory rule support (RULE_SUPPORTED) is strictly separated from local collection availability (LOCAL_SERVICE_VERIFIED / UNVERIFIED).
 */

import { IndianLanguageCode } from './language';

export type WasteStreamId = 'wet' | 'dry' | 'sanitary' | 'special_care';

export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN_ABSTAIN';

export type RecommendationStatus = 'RESOLVED' | 'UNRESOLVED_ABSTAIN';

export type InformationSource =
  | 'NATIONAL_RULE'
  | 'LOCAL_AUTHORITY'
  | 'AUTHORIZED_PROVIDER'
  | 'VERIFIED_COMMUNITY'
  | 'USER_REPORTED'
  | 'AI_INFERENCE'
  | 'UNKNOWN';

export type DisposalAvailabilityStatus =
  | 'RULE_SUPPORTED'          // National framework mandates stream, but specific doorstep pickup at this household is unverified
  | 'LOCAL_SERVICE_VERIFIED'   // Authoritative municipal body or local provider has verified scheduled service
  | 'EVENT_BASED'              // Periodic collection drive / camp
  | 'COMMUNITY_COLLECTION'     // Residential welfare association / apartment collection point
  | 'AUTHORIZED_TAKEBACK'      // Producer / retailer take-back scheme (EPR)
  | 'USER_REPORTED'            // Community or user reported infrastructure
  | 'UNVERIFIED'               // Disposal infrastructure is unverified/unknown
  | 'NOT_FOUND';               // Explicitly checked and no verified option found

export interface LocalizedStreamContent {
  title: string;
  subtitle: string;
  instruction: string;
  acceptedItems: string[];
  prohibitedItems: string[];
  spokenPrompt: string;
}

/**
 * Presentation attributes (container colors, icons) may vary by municipal body.
 * Colors are common municipal conventions, not universal federal laws.
 */
export interface VisualStreamPresentation {
  id: WasteStreamId;
  defaultColorHex: string;
  bgLightHex: string;
  borderColorHex: string;
  symbolCode: string;
  suggestedContainerName: string;
  isColorMandatedByLaw: boolean; // Always false for national baseline; true only if local bylaw mandates
  translations: Record<IndianLanguageCode, LocalizedStreamContent>;
}

export type DeviceLifecycleState =
  | 'reusable_working'
  | 'repairable'
  | 'non_functional_ewaste'
  | 'hazardous_battery_damaged'
  | 'emergency_hazard'
  | 'not_applicable';

export type BatteryConditionState =
  | 'intact'
  | 'swollen'
  | 'punctured_damaged'
  | 'overheating_hot'
  | 'smoking_fire'
  | 'not_applicable';

export type HazardSeverityLevel = 'NONE' | 'CAUTION' | 'CRITICAL_FIRE_HAZARD' | 'EMERGENCY_DANGER';

export interface ClarificationOption {
  id: string;
  label: Record<IndianLanguageCode, string>;
  material: string;
  candidateStream: WasteStreamId;
  spokenAudio?: Record<IndianLanguageCode, string>;
  condition?: 'clean' | 'food_soiled' | 'wet' | 'broken' | 'intact' | 'mixed';
  deviceLifecycle?: DeviceLifecycleState;
  batteryCondition?: BatteryConditionState;
}

/**
 * Objective visual recognition output from multimodal AI.
 * Distinguishes model-reported confidence from statistically calibrated confidence.
 */
export interface AiRecognitionOutput {
  detectedItem: string;
  material: string;
  condition: 'clean' | 'food_soiled' | 'wet' | 'broken' | 'intact' | 'mixed';
  candidateStreams: WasteStreamId[];
  modelReportedConfidence: number; // Raw 0.0 - 1.0 from model; not yet ground-truth calibrated
  confidenceLevel: ConfidenceLevel;
  calibrationMethod: 'model_self_reported' | 'benchmark_calibrated';
  uncertaintyNotes?: string;
  needsClarification: boolean;
  clarificationQuestion?: Record<IndianLanguageCode, string>;
  clarificationOptions?: ClarificationOption[];
  isSpecialCareHazardCandidate: boolean; // AI safety signal; triggers conservative inspection, not direct legal stream assignment
  deviceLifecycle?: DeviceLifecycleState;
  batteryCondition?: BatteryConditionState;
}

/**
 * Actionable regulatory segregation recommendation from the Rules Engine.
 * If unresolved or ambiguous, status is 'UNRESOLVED_ABSTAIN' and assignedStream is null.
 */
export interface SegregationRecommendation {
  status: RecommendationStatus;
  detectedItem: string;
  material: string;
  assignedStream: WasteStreamId | null; // NULL if unresolved or abstained; NEVER defaults to dry
  confidenceLevel: ConfidenceLevel;
  explanationWhy: Record<IndianLanguageCode, string>;
  preparationSteps: Record<IndianLanguageCode, string[]>;
  disposalAction: Record<IndianLanguageCode, string>;
  itemSpecificPathway?: string; // Specific item disposal destination (e.g. battery takeback vs pharmacy return)
  informationSource: InformationSource;
  ruleVersion: 'SWM_2026';
  effectiveFrom: string;
  issuingAuthority: string;
  sourceTitle: string;
  sourceUrl: string;
  availabilityStatus: DisposalAvailabilityStatus;
  availabilityNotes: Record<IndianLanguageCode, string>;
  interimHandlingGuidance?: Record<IndianLanguageCode, string>;
  jurisdictionId: string;
  lastVerifiedAt: string;
  deviceLifecycle?: DeviceLifecycleState;
  batteryCondition?: BatteryConditionState;
  hazardSeverity?: HazardSeverityLevel;
  isEmergencyHazard?: boolean;
  circularEconomyAdvice?: Record<IndianLanguageCode, string>;
  dataSecurityGuidance?: Record<IndianLanguageCode, string>;
}

export interface WasteClassificationRequest {
  imageBlob: Blob;
  mimeType: string;
  jurisdictionId?: string;
  timestamp: number;
}

export interface WasteClassificationResult {
  id: string;
  detectedStream: WasteStreamId;
  identifiedItemName: string;
  confidence: number;
  handlingInstructions: string[];
  audioFeedbackScript: string;
  timestamp: string;
}
