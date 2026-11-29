/**
 * Classifier Service Integration Boundary.
 * Implements IClassifierService according to existing architecture.
 *
 * Connects the client-side scan pipeline to a real Gemini Multimodal Vision backend.
 * Zero-simulation policy: If no real backend or API key is configured,
 * it returns isServiceAvailable() === false and throws a clear Error
 * rather than emitting fake or simulated classifications.
 */

import { IClassifierService } from './IClassifierService';
import { WasteClassificationRequest, WasteClassificationResult } from '../types/waste';

export class ClassifierService implements IClassifierService {
  private endpointUrl: string;

  constructor(endpointUrl: string = '/api/classify') {
    this.endpointUrl = endpointUrl;
  }

  /**
   * Healthcheck or readiness check for the real classifier backend.
   */
  async isServiceAvailable(): Promise<boolean> {
    try {
      if (typeof window === 'undefined') return false;
      const response = await fetch(this.endpointUrl, {
        method: 'HEAD',
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Evaluates an uploaded or captured image against real multimodal waste recognition models.
   * Throws an honest error if the real backend is not connected.
   */
  async classifyImage(request: WasteClassificationRequest): Promise<WasteClassificationResult> {
    if (!request.imageBlob || request.imageBlob.size === 0) {
      throw new Error('Invalid image: Captured image buffer is empty.');
    }

    const formData = new FormData();
    formData.append('image', request.imageBlob, 'waste_capture.jpg');
    if (request.jurisdictionId) {
      formData.append('jurisdictionId', request.jurisdictionId);
    }
    formData.append('timestamp', String(request.timestamp));

    let response: Response;
    try {
      response = await fetch(this.endpointUrl, {
        method: 'POST',
        body: formData,
      });
    } catch (networkError: unknown) {
      const msg = networkError instanceof Error ? networkError.message : 'Network error';
      throw new Error(
        `Classifier backend unreachable at ${this.endpointUrl}: ${msg}. A real Gemini vision server route (/api/classify) must be provisioned. No simulated results are generated.`
      );
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `Classifier backend returned HTTP ${response.status}: ${errorText || response.statusText}. No simulated results are generated.`
      );
    }

    const result = (await response.json()) as WasteClassificationResult;
    return result;
  }
}

export const classifierService = new ClassifierService();
