/**
 * Service interface for Gemini-powered waste recognition.
 * Decoupled from the UI to allow model changes without touching application views.
 */

import { WasteClassificationRequest, WasteClassificationResult } from '../types/waste';

export interface IClassifierService {
  /**
   * Evaluates an uploaded or captured image against multimodal waste recognition models.
   */
  classifyImage(request: WasteClassificationRequest): Promise<WasteClassificationResult>;

  /**
   * Healthcheck or readiness state for the classifier backend.
   */
  isServiceAvailable(): Promise<boolean>;
}
