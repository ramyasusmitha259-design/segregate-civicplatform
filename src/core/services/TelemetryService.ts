/**
 * Client-Side Telemetry Service for Segregate V1.
 * Records user workflow events, durations, drop-offs, accessibility, and feedback.
 * Operates with total failure isolation: if telemetry fails, app scanning is never interrupted.
 */

import { TelemetryEventType, TelemetryPayload } from '../types/telemetry';
import { auth } from '../../lib/firebase/config';

class TelemetryService {
  private sessionId: string;
  private visitorId: string;
  private queue: TelemetryPayload[] = [];
  private flushTimer: any = null;

  constructor() {
    this.sessionId = this.getOrCreateSessionId();
    this.visitorId = this.getOrCreateVisitorId();
    this.initPageExitHandler();
  }

  private initPageExitHandler(): void {
    if (typeof window === 'undefined') return;
    try {
      const handleExit = () => {
        if (this.queue.length > 0) {
          this.flush(true);
        }
      };
      window.addEventListener('pagehide', handleExit);
      window.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' && this.queue.length > 0) {
          this.flush(true);
        }
      });
    } catch {
      // Non-blocking
    }
  }

  private getOrCreateVisitorId(): string {
    if (typeof window === 'undefined') return 'anon_server';
    try {
      let vid = localStorage.getItem('segregate_visitor_id');
      if (!vid) {
        vid = `vis_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        localStorage.setItem('segregate_visitor_id', vid);
      }
      return vid;
    } catch {
      return `vis_${Date.now()}`;
    }
  }

  private getOrCreateSessionId(): string {
    if (typeof window === 'undefined') return 'sess_server';
    try {
      let sid = sessionStorage.getItem('segregate_session_id');
      if (!sid) {
        sid = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        sessionStorage.setItem('segregate_session_id', sid);
      }
      return sid;
    } catch {
      return `sess_${Date.now()}`;
    }
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  public getVisitorId(): string {
    return this.visitorId;
  }

  /**
   * Track an event. Guarantees no thrown exceptions interrupt UI flows.
   */
  public track(
    eventType: TelemetryEventType,
    metadata?: TelemetryPayload['metadata'],
    durationMs?: number
  ): void {
    try {
      const now = Date.now();
      const eventId = `tel_${now}_${Math.random().toString(36).substring(2, 7)}`;
      const payload: TelemetryPayload = {
        id: eventId,
        sessionId: this.sessionId,
        visitorId: this.visitorId,
        eventType,
        clientTimestamp: now,
        durationMs,
        metadata,
      };

      this.queue.push(payload);

      // Debounced flush
      if (!this.flushTimer) {
        this.flushTimer = setTimeout(() => {
          this.flush();
        }, 1200);
      }
    } catch {
      // Telemetry failure MUST NEVER impact core user features
    }
  }

  /**
   * Send queued events to /api/telemetry.
   * Supports keepalive on page exit to avoid losing in-flight events on rapid navigation.
   * Returns true if successfully delivered (or empty), false if delivery failed.
   */
  public async flush(isPageExit: boolean = false): Promise<boolean> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    if (this.queue.length === 0) return true;

    const batch = [...this.queue];
    this.queue = [];

    try {
      let idToken: string | undefined;
      let currentUserUid: string | undefined;
      if (auth?.currentUser) {
        try {
          idToken = await auth.currentUser.getIdToken();
          currentUserUid = auth.currentUser.uid;
        } catch {
          // Send as guest visitor
        }
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
      }

      // 1. Post to Express /api/telemetry for real-time in-process metrics
      const fetchOptions: RequestInit = {
        method: 'POST',
        headers,
        body: JSON.stringify({ events: batch }),
      };
      if (isPageExit) {
        fetchOptions.keepalive = true;
      }
      const res = await fetch('/api/telemetry', fetchOptions);

      // 2. Persist to Firestore /telemetryEvents collection for durable multi-instance cross-restart durability
      try {
        const { doc, setDoc } = await import('firebase/firestore');
        const { db } = await import('../../lib/firebase/config');
        if (db) {
          const writePromises = batch.map((evt) => {
            const eventId = evt.id || `tel_${evt.clientTimestamp}_${Math.random().toString(36).substring(2, 7)}`;
            const docData: Record<string, any> = {
              id: eventId,
              sessionId: String(evt.sessionId || 'unknown_session').slice(0, 64),
              visitorId: String(evt.visitorId || 'unknown_visitor').slice(0, 64),
              eventType: String(evt.eventType).slice(0, 64),
              clientTimestamp: evt.clientTimestamp,
              isGuest: !currentUserUid,
            };
            if (typeof evt.durationMs === 'number') {
              docData.durationMs = evt.durationMs;
            }
            if (currentUserUid) {
              docData.userId = currentUserUid;
            }
            if (evt.metadata && typeof evt.metadata === 'object') {
              const cleanMeta: Record<string, any> = {};
              const allowedKeys = [
                'streamId', 'detectedItem', 'material', 'confidenceScore', 'confidenceLevel',
                'clarificationRequired', 'clarificationOptionId', 'isSpecialCareCandidate',
                'language', 'previousLanguage', 'route', 'audioPromptId', 'errorReason',
                'userCorrection', 'rating', 'feedbackReason', 'feedbackNote',
                'searchQueryLength', 'collectionContext', 'onboardingStep', 'authProvider',
                'completedQuestions', 'suggestionCategory', 'suggestionLength',
              ];
              for (const k of allowedKeys) {
                if (k in evt.metadata && (evt.metadata as any)[k] !== undefined) {
                  cleanMeta[k] = (evt.metadata as any)[k];
                }
              }
              if (Object.keys(cleanMeta).length > 0) {
                docData.metadata = cleanMeta;
              }
            }
            return setDoc(doc(db, 'telemetryEvents', eventId), docData);
          });
          await Promise.allSettled(writePromises);
        }
      } catch (firestoreErr) {
        // Telemetry cloud persistence failure is non-blocking to prevent UI disruption
        console.debug('[Telemetry Sync] Non-blocking cloud sync notice:', firestoreErr);
      }

      if (!res.ok) {
        // Restore batch to queue so it can be retried safely
        this.queue.unshift(...batch);
        return false;
      }
      return true;
    } catch {
      // Restore batch to queue so it can be retried safely
      this.queue.unshift(...batch);
      return false;
    }
  }
}

export const telemetryService = new TelemetryService();
