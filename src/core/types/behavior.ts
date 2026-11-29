/**
 * Behavior tracking, streaks, and audit contracts.
 * Strictly separates claimed actions from verified actions.
 */

import { WasteStreamId, ConfidenceLevel } from './waste';
import { IndianLanguageCode } from './language';

export type VerificationMethod = 'self_claim' | 'household_peer' | 'collector_audit' | 'none';

export interface BehaviorEvent {
  id: string;
  userId: string;
  householdId: string;
  detectedItem: string;
  material: string;
  predictedStream: WasteStreamId;
  finalStream: WasteStreamId;
  confidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  clarificationRequired: boolean;
  userCorrection: boolean;
  actionClaimed: boolean; // User clicked "I sorted this"
  actionVerified: boolean; // Only true when trusted audit/collector verification occurs
  verificationMethod: VerificationMethod;
  jurisdictionId: string;
  language: IndianLanguageCode;
  timestamp: string;
}

export interface WasteActionRecord {
  id: string;
  userId: string;
  householdId: string;
  streamId: WasteStreamId;
  itemDescription?: string;
  imageUrl?: string;
  verified: boolean;
  timestamp: string;
}

export type NudgeTone = 'celebratory' | 'gentle_reminder' | 'curiosity' | 'collective_household';

export interface PersonalizedNudge {
  id: string;
  userId: string;
  householdId?: string;
  tone: NudgeTone;
  headlineKey: string;
  bodyKey: string;
  audioPromptKey?: string;
  iconName: string;
  acknowledged: boolean;
  createdAt: string;
}

export interface UserHabitStats {
  totalActionsClaimed: number;
  totalActionsVerified: number;
  currentStreakDays: number;
  lastActionDate?: string;
  breakdownByStream: Record<WasteStreamId, number>;
}
