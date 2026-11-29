/**
 * Service interface for behavior tracking and personalized nudges.
 */

import { PersonalizedNudge, UserHabitStats, WasteActionRecord } from '../types/behavior';

export interface INudgeService {
  /**
   * Records a user's verified or reported waste sorting action.
   */
  logAction(action: Omit<WasteActionRecord, 'id' | 'timestamp'>): Promise<WasteActionRecord>;

  /**
   * Retrieves verified historical statistics for the user or household.
   */
  getHabitStats(userId: string, householdId?: string): Promise<UserHabitStats>;

  /**
   * Generates or fetches active behavior change nudges based on recent sorting consistency.
   */
  getActiveNudges(userId: string): Promise<PersonalizedNudge[]>;

  /**
   * Acknowledges or dismisses a nudge.
   */
  dismissNudge(nudgeId: string): Promise<void>;
}
