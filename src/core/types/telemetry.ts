/**
 * Telemetry and Funnel Event Contracts for Segregate V1.
 * Captures lifecycle, conversion, friction, drop-offs, accessibility, and AI quality.
 * Privacy-first: strictly uses pseudonymous visitor/session tokens, no PII, no raw images.
 */

import { WasteStreamId, ConfidenceLevel } from './waste';
import { IndianLanguageCode } from './language';
import { WasteCollectionContext } from './household';

export type TelemetryEventType =
  // Scanning & Vision Lifecycle
  | 'scan_started'
  | 'scan_succeeded'
  | 'scan_failed'
  | 'scan_retake'
  | 'scan_abstained'
  // Clarification Sub-funnel
  | 'clarification_opened'
  | 'clarification_selected'
  | 'clarification_not_sure'
  | 'clarification_custom_submitted'
  | 'clarification_abandoned'
  // Manual & Catalog Search
  | 'manual_search_opened'
  | 'manual_catalog_selected'
  | 'manual_custom_described'
  // User Actions & Verification Claims
  | 'action_claim_submitted'
  | 'action_correction_submitted'
  | 'user_feedback_submitted'
  // Accessibility & Preferences
  | 'audio_playback_started'
  | 'language_changed'
  | 'audio_toggle_changed'
  | 'sfx_toggle_changed'
  | 'route_navigated'
  // Onboarding & Guidance Funnel
  | 'onboarding_started'
  | 'onboarding_completed'
  | 'onboarding_skipped'
  | 'guest_scan_started_after_onboarding'
  | 'sign_in_prompt_shown'
  | 'sign_in_started'
  | 'household_context_selected'
  | 'household_context_skipped'
  // Junior Explorer Educational Funnel (Aggregate Only, Zero Child PII)
  | 'junior_explorer_started'
  | 'junior_explorer_completed'
  | 'junior_explorer_exited'
  // General Product Improvement Suggestions
  | 'general_suggestion_submitted';

export type FeedbackRating = 'accurate' | 'inaccurate';
export type FeedbackReason = 'wrong_item' | 'wrong_stream' | 'unclear_instructions';

export type SuggestionCategory =
  | 'missing_item'
  | 'confusing_instructions'
  | 'feature_request'
  | 'accessibility'
  | 'other';

export interface UserSuggestionSubmission {
  id?: string;
  category: SuggestionCategory;
  description: string;
  language: IndianLanguageCode;
  timestamp?: number;
  isGuest?: boolean;
  userId?: string;
}

export interface TelemetryPayload {
  id?: string;
  sessionId: string;
  visitorId: string;
  eventType: TelemetryEventType;
  clientTimestamp: number;
  durationMs?: number;
  metadata?: {
    streamId?: WasteStreamId;
    detectedItem?: string;
    material?: string;
    confidenceScore?: number;
    confidenceLevel?: ConfidenceLevel;
    clarificationRequired?: boolean;
    clarificationOptionId?: string;
    isSpecialCareCandidate?: boolean;
    language?: IndianLanguageCode;
    previousLanguage?: IndianLanguageCode;
    route?: string;
    audioPromptId?: string;
    errorReason?: string;
    userCorrection?: boolean;
    rating?: 'accurate' | 'inaccurate' | 'unclear';
    feedbackReason?: FeedbackReason | string;
    feedbackNote?: string;
    searchQueryLength?: number;
    collectionContext?: WasteCollectionContext;
    onboardingStep?: number | string;
    authProvider?: string;
    completedQuestions?: number;
    suggestionCategory?: string;
    suggestionLength?: number;
  };
}

export interface StoredTelemetryEvent extends TelemetryPayload {
  id: string;
  serverTimestamp: number;
  userId?: string;
  isGuest: boolean;
}

export interface FunnelMetricSummary {
  scansStarted: number;
  scansSucceeded: number;
  scansFailed: number;
  scansAbstained: number;
  manualCatalogSelected: number;
  manualCustomDescribed: number;
  totalWorkflowEntries: number; // scansStarted + manualCatalogSelected + manualCustomDescribed
  actionsClaimed: number;
  opticalScanConversionPercent: number; // scansSucceeded / scansStarted * 100
  workflowActionConversionPercent: number; // actionsClaimed / totalWorkflowEntries * 100
  conversionRatePercent: number; // Backward compatibility alias
}

export interface ClarificationFrictionSummary {
  opened: number;
  selected: number;
  notSure: number;
  customSubmitted: number;
  abandoned: number;
  dropOffRatePercent: number;
}

export interface AiQualitySummary {
  avgConfidenceScore: number;
  highConfidenceCount: number;
  mediumConfidenceCount: number;
  lowConfidenceCount: number;
  abstainConfidenceCount: number;
  correctionsObserved: number; // Rules engine policy corrections
  rulesEngineCorrectionsCount?: number;
  positiveFeedbackCount: number;
  negativeFeedbackCount: number;
  modelFailuresObserved: number;
}

export interface FeatureAdoptionSummary {
  voiceReadoutsPlayed: number;
  languageSwitchesCount: number;
  languagesUsed: Record<IndianLanguageCode, number>;
  manualSearchesCount: number;
  catalogItemsSelected: number;
  customItemsDescribed: number;
}

export interface RepeatVisitsSummary {
  uniqueVisitors: number;
  totalSessions: number;
  sessionsPerVisitor: number;
  authenticatedUsersCount: number;
  guestVisitorsCount: number;
}

export interface DurationMetricsSummary {
  medianCaptureToResultMs: number;
  medianClarificationDurationMs: number;
  medianResultToActionClaimMs: number;
}

export interface ActionsClaimedVsVerified {
  totalClaimedActions: number;
  totalCollectorVerifiedActions: number;
  unverifiedRatioPercent: number;
}

export interface AnalyticsDashboardReport {
  generatedAt: string;
  adminEmail: string;
  dateRange: {
    startDate: string;
    endDate: string;
  };
  funnel: FunnelMetricSummary;
  clarification: ClarificationFrictionSummary;
  aiQuality: AiQualitySummary;
  adoption: FeatureAdoptionSummary;
  durations: DurationMetricsSummary;
  repeatUsage: RepeatVisitsSummary;
  actionsAudit: ActionsClaimedVsVerified;
  recentEventsSample: StoredTelemetryEvent[];
}
