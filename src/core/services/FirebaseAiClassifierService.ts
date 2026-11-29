/**
 * Segregate AI Multimodal Vision Recognition Service.
 * Routes through the server-side /api/classify endpoint using @google/genai and Gemini Developer API.
 * Never exposes API keys in client-side code and bypasses client-side gateway blocks.
 *
 * Strictly acts as an objective visual observer:
 * Extracts object name, material, condition, model-reported confidence, and clarification needs.
 * Never invents disposal centers, facilities, or municipal pickup schedules.
 */

import { auth } from '../../lib/firebase/config';
import { AiRecognitionOutput } from '../types/waste';

export interface ClassifierErrorDetails {
  message: string;
  code?: 'QUOTA_EXHAUSTED' | 'RATE_LIMITED' | 'PAYLOAD_TOO_LARGE' | 'SERVICE_TIMEOUT' | 'SERVICE_UNAVAILABLE' | 'BAD_REQUEST' | string;
  isQuotaExhausted?: boolean;
  limitType?: string;
  retryAfter?: number;
}

export class ClassifierError extends Error {
  code: string;
  isQuotaExhausted: boolean;
  limitType?: string;
  retryAfter?: number;

  constructor(details: ClassifierErrorDetails) {
    super(details.message);
    this.name = 'ClassifierError';
    this.code = details.code || 'UNKNOWN';
    this.isQuotaExhausted = Boolean(details.isQuotaExhausted);
    this.limitType = details.limitType;
    this.retryAfter = details.retryAfter;
    Object.setPrototypeOf(this, ClassifierError.prototype);
  }
}

export class FirebaseAiClassifierService {
  isAvailable(): boolean {
    return true;
  }

  private async blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        const base64 = result.split(',')[1] || '';
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async recognizeImage(imageBlob: Blob, mimeType: string = 'image/jpeg'): Promise<AiRecognitionOutput> {
    if (!imageBlob || imageBlob.size === 0) {
      throw new ClassifierError({
        message: 'Empty image payload: Captured frame contains 0 bytes.',
        code: 'BAD_REQUEST',
      });
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new ClassifierError({
        message: 'Device is offline. Please check your internet connection and retry.',
        code: 'SERVICE_UNAVAILABLE',
      });
    }

    const base64Data = await this.blobToBase64(imageBlob);

    // Retrieve Firebase Auth ID token if available (supports authenticated household identity)
    let idToken: string | undefined;
    try {
      if (auth.currentUser) {
        idToken = await auth.currentUser.getIdToken();
      }
    } catch {
      // Proceed under guest verification policy
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (idToken) {
      headers['Authorization'] = `Bearer ${idToken}`;
    }

    let response: Response;
    try {
      response = await fetch('/api/classify', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: base64Data,
          mimeType,
        }),
      });
    } catch (networkErr: any) {
      throw new ClassifierError({
        message: 'Unable to reach classification server. Please verify your network connection and retry.',
        code: 'SERVICE_UNAVAILABLE',
      });
    }

    if (!response.ok) {
      let errorMessage = 'AI analysis request failed.';
      let errorCode = 'UNKNOWN';
      let isQuota = false;
      let limitType: string | undefined;
      let retryAfter: number | undefined;

      try {
        const errorData = await response.json();
        if (errorData && errorData.error) {
          errorMessage = errorData.error;
        }
        if (errorData?.code) {
          errorCode = errorData.code;
        }
        if (errorData?.isQuotaExhausted || errorCode === 'QUOTA_EXHAUSTED') {
          isQuota = true;
        }
        limitType = errorData?.limitType;
        retryAfter = errorData?.retryAfter;
      } catch {
        // Non-JSON error payload
      }

      if (response.status === 413) {
        throw new ClassifierError({
          message: 'Image size is too large for analysis. Please capture a closer or smaller image.',
          code: 'PAYLOAD_TOO_LARGE',
        });
      }
      if (response.status === 429) {
        throw new ClassifierError({
          message: isQuota
            ? (errorMessage || 'AI vision capacity limit reached. Image recognition is temporarily unavailable.')
            : (errorMessage || 'Scan rate limit reached. Please wait a few seconds before scanning another item.'),
          code: isQuota ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
          isQuotaExhausted: isQuota,
          limitType,
          retryAfter,
        });
      }
      if (response.status === 504) {
        throw new ClassifierError({
          message: errorMessage || 'AI service request timed out. Please check connection and retry.',
          code: 'SERVICE_TIMEOUT',
        });
      }
      if (response.status === 502) {
        throw new ClassifierError({
          message: errorMessage || 'AI analysis service failed to process the image.',
          code: 'SERVICE_UNAVAILABLE',
        });
      }
      if (response.status === 400) {
        throw new ClassifierError({
          message: `Invalid scan submission: ${errorMessage}`,
          code: 'BAD_REQUEST',
        });
      }
      throw new ClassifierError({
        message: errorMessage,
        code: errorCode,
        isQuotaExhausted: isQuota,
        limitType,
        retryAfter,
      });
    }

    try {
      const output: AiRecognitionOutput = await response.json();
      return output;
    } catch (parseError) {
      console.error('Failed to parse AI classification response JSON:', parseError);
      throw new ClassifierError({
        message: 'Failed to interpret structured vision response from AI.',
        code: 'SERVICE_UNAVAILABLE',
      });
    }
  }
}

export const firebaseAiClassifierService = new FirebaseAiClassifierService();

