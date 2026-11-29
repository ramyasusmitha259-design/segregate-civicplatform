/**
 * Service interface for dynamic municipal and regulatory sorting policy evaluation.
 * Separates AI object/material recognition from statutory waste rules.
 */

import { AiRecognitionOutput, SegregationRecommendation, WasteStreamId } from '../types/waste';
import { RegulatoryRule } from '../types/rules';

export interface IRulesEngine {
  /**
   * Applies deterministic jurisdiction rules to raw AI recognition outputs.
   */
  evaluateRecognition(
    recognition: AiRecognitionOutput,
    jurisdictionId?: string
  ): Promise<SegregationRecommendation>;

  /**
   * Retrieves active regulatory rule for a keyword / material in a jurisdiction.
   */
  getRegulatoryRule(
    materialOrKeyword: string,
    jurisdictionId?: string
  ): Promise<RegulatoryRule | null>;

  /**
   * Returns authoritative streams supported in this jurisdiction.
   */
  getSupportedStreams(jurisdictionId?: string): WasteStreamId[];
}
