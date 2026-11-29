/**
 * Behavior tracking and audit service.
 * Records segregation events to Cloud Firestore (wasteActions collection).
 * Strictly distinguishes claimed user action from verified audit.
 */

import { doc, getDoc, setDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase/config';
import { handleFirestoreError, OperationType } from '../../lib/firebase/errors';
import { BehaviorEvent } from '../types/behavior';

function isValidFirestoreId(id: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

const VALID_STREAMS = ['wet', 'dry', 'sanitary', 'special_care'];
const VALID_CONFIDENCE = ['HIGH', 'MEDIUM', 'LOW', 'UNKNOWN_ABSTAIN'];
const VALID_LANGUAGES = ['en', 'te', 'hi'];

export interface MigrationResult {
  migratedCount: number;
  skippedCount: number;
  failedCount: number;
  malformedCount: number;
  errors: string[];
}

export class BehaviorService {
  private activeMigrationPromise: Promise<MigrationResult> | null = null;
  private activeMigrationUid: string | null = null;
  private _isMigrating = false;

  public get isMigrating(): boolean {
    return this._isMigrating || this.activeMigrationPromise !== null;
  }

  public set isMigrating(val: boolean) {
    this._isMigrating = val;
  }

  // Testing hook for simulating authentication states
  private testAuthUser?: { uid: string } | null;

  public setAuthUserForTesting(user: { uid: string } | null | undefined): void {
    this.testAuthUser = user;
  }

  // Testing hook for simulating Firestore operations
  private firestoreOverrides?: {
    getDoc?: (ref: any) => Promise<{ exists: () => boolean; data: () => any }>;
    setDoc?: (ref: any, data: any) => Promise<void>;
  };

  public setFirestoreOverridesForTesting(overrides?: {
    getDoc?: (ref: any) => Promise<{ exists: () => boolean; data: () => any }>;
    setDoc?: (ref: any, data: any) => Promise<void>;
  } | null): void {
    this.firestoreOverrides = overrides || undefined;
  }

  private getEffectiveCurrentUser(): { uid: string } | null {
    if (this.testAuthUser !== undefined) {
      return this.testAuthUser;
    }
    return auth?.currentUser ? { uid: auth.currentUser.uid } : null;
  }

  /**
   * Logs a real user segregation action to Firestore.
   * If offline or unauthenticated, stores in local storage as unverified interim log.
   */
  async recordAction(
    event: Omit<BehaviorEvent, 'id' | 'timestamp'>
  ): Promise<string> {
    const actionId = `act_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();

    const currentUser = auth?.currentUser;

    if (currentUser && db) {
      const actionRef = doc(db, 'wasteActions', actionId);
      try {
        await setDoc(actionRef, {
          id: actionId,
          userId: currentUser.uid,
          householdId: event.householdId || 'home_default',
          streamId: event.finalStream,
          verified: false, // Action is claimed by user, not yet independently verified
          actionClaimed: event.actionClaimed,
          actionVerified: false, // Strict integrity enforcement
          confidenceLevel: event.confidenceLevel,
          clarificationRequired: event.clarificationRequired,
          userCorrection: event.userCorrection,
          verificationMethod: 'self_claim',
          jurisdictionId: event.jurisdictionId || 'in_national_swm_2016',
          language: event.language,
          itemDescription: `${event.detectedItem} (${event.material})`.slice(0, 200),
          timestamp: serverTimestamp(),
        });
        return actionId;
      } catch (err: unknown) {
        handleFirestoreError(err, OperationType.CREATE, `wasteActions/${actionId}`);
      }
    }

    // Local storage fallback for unauthenticated / offline actions
    try {
      const stored = localStorage.getItem('sortwise_local_actions');
      const list = stored ? JSON.parse(stored) : [];
      list.unshift({
        ...event,
        id: actionId,
        streamId: event.finalStream,
        timestamp: nowIso,
      });
      localStorage.setItem('sortwise_local_actions', JSON.stringify(list.slice(0, 50)));
    } catch {
      // Local storage fallback safe ignore
    }

    return actionId;
  }

  /**
   * Retrieves pending unmigrated guest actions from local storage.
   */
  public getPendingGuestActions(): any[] {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      const raw = localStorage.getItem('sortwise_local_actions');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /**
   * Retrieves quarantined malformed guest actions from local storage.
   */
  public getMalformedGuestActions(): any[] {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      const raw = localStorage.getItem('sortwise_malformed_actions');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /**
   * Validates a raw guest action against the statutory waste-action schema
   * and Firestore security rules constraints.
   */
  public validateGuestAction(
    raw: any,
    authUid: string
  ): { valid: boolean; reason?: string; docData?: Record<string, any> } {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { valid: false, reason: 'Record is not a valid JSON object' };
    }

    const id = raw.id;
    if (!isValidFirestoreId(id)) {
      return { valid: false, reason: `Invalid action ID: "${id}"` };
    }

    const streamId = raw.finalStream || raw.streamId;
    if (!streamId || !VALID_STREAMS.includes(streamId)) {
      return { valid: false, reason: `Invalid or missing streamId: "${streamId}"` };
    }

    const householdId =
      raw.householdId && isValidFirestoreId(raw.householdId)
        ? raw.householdId
        : 'home_default';

    const confidenceLevel =
      raw.confidenceLevel && VALID_CONFIDENCE.includes(raw.confidenceLevel)
        ? raw.confidenceLevel
        : 'HIGH';

    const language =
      raw.language && VALID_LANGUAGES.includes(raw.language)
        ? raw.language
        : 'en';

    const jurisdictionId =
      typeof raw.jurisdictionId === 'string'
        ? raw.jurisdictionId.slice(0, 64)
        : 'in_national_swm_2016';

    const detectedItem = typeof raw.detectedItem === 'string' ? raw.detectedItem : 'Item';
    const material = typeof raw.material === 'string' ? raw.material : 'unspecified';
    const itemDescription =
      typeof raw.itemDescription === 'string' && raw.itemDescription.trim().length > 0
        ? raw.itemDescription.slice(0, 200)
        : `${detectedItem} (${material})`.slice(0, 200);

    let docTimestamp: any = serverTimestamp();
    if (raw.timestamp) {
      const d = new Date(raw.timestamp);
      if (!isNaN(d.getTime())) {
        docTimestamp = Timestamp.fromDate(d);
      }
    }

    // STRICT REGULATORY INTEGRITY:
    // Must strictly match firestore.rules isValidWasteAction:
    // - userId must match authenticated user
    // - verified and actionVerified MUST BE false
    // - verificationMethod MUST BE 'self_claim' or 'none'
    // - NO extra keys outside the allowed keys whitelist!
    const docData: Record<string, any> = {
      id,
      userId: authUid,
      householdId,
      streamId,
      verified: false,
      actionClaimed: typeof raw.actionClaimed === 'boolean' ? raw.actionClaimed : true,
      actionVerified: false,
      verificationMethod: 'self_claim',
      confidenceLevel,
      clarificationRequired: Boolean(raw.clarificationRequired),
      userCorrection: Boolean(raw.userCorrection),
      jurisdictionId,
      language,
      itemDescription,
      timestamp: docTimestamp,
    };

    return { valid: true, docData };
  }

  /**
   * Migrates unauthenticated guest actions from local storage to Cloud Firestore
   * after successful authentication.
   *
   * Guarantees:
   * 1. Concurrency safety: Shares active migration promise among concurrent callers for the same user.
   * 2. Idempotency & Ownership: Verifies existing records in Firestore are owned by user.uid before skipping.
   * 3. Zero data loss: Local records are removed ONLY after Firestore persistence/ownership is confirmed.
   * 4. Schema integrity: Strictly enforces non-verified self-claims and valid IDs.
   * 5. User isolation: Immediately aborts on sign-out or account switch without deleting pending records.
   */
  public async syncGuestActions(user: { uid: string } | null): Promise<MigrationResult> {
    const result: MigrationResult = {
      migratedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      malformedCount: 0,
      errors: [],
    };

    if (!user || !user.uid || typeof user.uid !== 'string') {
      result.errors.push('No valid authenticated user provided for migration.');
      return result;
    }

    // Manual lock check for test compatibility
    if (this._isMigrating) {
      result.errors.push('Migration already in progress.');
      return result;
    }

    // Shared Migration Promise: If a migration is already active for this exact user UID,
    // share and await that same promise so all callers receive the truthful MigrationResult
    // without starting competing runs or receiving false empty results.
    if (this.activeMigrationPromise) {
      if (this.activeMigrationUid === user.uid) {
        return this.activeMigrationPromise;
      } else {
        result.errors.push('Migration already in progress for a different user account.');
        return result;
      }
    }

    // Verify authenticated identity before beginning
    const initialUser = this.getEffectiveCurrentUser();
    if (!initialUser || initialUser.uid !== user.uid) {
      result.errors.push('User is not actively authenticated or UID mismatch.');
      return result;
    }

    this.activeMigrationUid = user.uid;
    this.activeMigrationPromise = this.performGuestSync(user);

    try {
      return await this.activeMigrationPromise;
    } finally {
      this.activeMigrationPromise = null;
      this.activeMigrationUid = null;
    }
  }

  private async performGuestSync(user: { uid: string }): Promise<MigrationResult> {
    const result: MigrationResult = {
      migratedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      malformedCount: 0,
      errors: [],
    };

    if (typeof window === 'undefined' || !window.localStorage) {
      return result;
    }

    let storedRaw: string | null = null;
    try {
      storedRaw = localStorage.getItem('sortwise_local_actions');
    } catch (storageErr: any) {
      result.errors.push(`Failed to read local storage: ${storageErr?.message || storageErr}`);
      return result;
    }

    if (!storedRaw) {
      return result;
    }

    let localActions: any[] = [];
    try {
      const parsed = JSON.parse(storedRaw);
      localActions = Array.isArray(parsed) ? parsed : [];
    } catch (parseErr: any) {
      result.errors.push(`Malformed JSON in sortwise_local_actions: ${parseErr?.message || parseErr}`);
      try {
        localStorage.setItem('sortwise_malformed_actions_raw', storedRaw);
      } catch {}
      return result;
    }

    if (localActions.length === 0) {
      return result;
    }

    // In-memory deduplication by action ID to avoid duplicate roundtrips
    const seenIds = new Set<string>();
    const deduplicated: any[] = [];
    for (const item of localActions) {
      if (item && typeof item === 'object' && item.id) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          deduplicated.push(item);
        }
      } else {
        deduplicated.push(item);
      }
    }

    const confirmedIds: string[] = [];
    const malformedItems: any[] = [];
    const malformedIds: string[] = [];

    const getDocFn = this.firestoreOverrides?.getDoc || getDoc;
    const setDocFn = this.firestoreOverrides?.setDoc || setDoc;

    for (const item of deduplicated) {
      // 1. Check authenticated identity before processing each action
      const activeUser = this.getEffectiveCurrentUser();
      if (!activeUser || activeUser.uid !== user.uid) {
        result.errors.push('Migration aborted: User signed out or changed account during sync.');
        break;
      }

      const validation = this.validateGuestAction(item, user.uid);
      if (!validation.valid || !validation.docData) {
        result.malformedCount++;
        malformedItems.push({
          raw: item,
          error: validation.reason,
          quarantinedAt: new Date().toISOString(),
        });
        if (item?.id) {
          malformedIds.push(item.id);
        }
        result.errors.push(`Malformed action: ${validation.reason}`);
        continue;
      }

      const payload = validation.docData;
      const actionId = payload.id;

      if (!db && !this.firestoreOverrides) {
        result.failedCount++;
        result.errors.push('Firestore database client is not initialized.');
        continue;
      }

      const actionRef = db ? doc(db, 'wasteActions', actionId) : ({ id: actionId } as any);

      // 2. Existing-document ownership verification:
      // Verify document existence and check that userId matches current authenticated user.
      let docExists = false;
      let existingData: any = null;

      try {
        const existingSnap = await getDocFn(actionRef);
        if (existingSnap && existingSnap.exists()) {
          docExists = true;
          existingData = existingSnap.data();
        }
      } catch (readErr: any) {
        // If getDoc failed (permission denied, network offline, inaccessible document),
        // NEVER fall through to setDoc and NEVER treat as proof of ownership!
        result.failedCount++;
        result.errors.push(`Failed to verify existing document ${actionId}: ${readErr?.message || readErr}`);
        continue;
      }

      if (docExists) {
        if (existingData && existingData.userId === user.uid) {
          // Document exists and belongs to this user: safely recognize as already synced
          confirmedIds.push(actionId);
          result.skippedCount++;
          continue;
        } else {
          // Document exists but is owned by another user:
          // Conflict: do NOT overwrite, do NOT mark as confirmed, retain in local storage!
          result.failedCount++;
          result.errors.push(`Action ID conflict: document ${actionId} exists but is owned by another user.`);
          continue;
        }
      }

      // 3. Verify user identity again immediately before write
      const preWriteUser = this.getEffectiveCurrentUser();
      if (!preWriteUser || preWriteUser.uid !== user.uid) {
        result.errors.push(`Write aborted for ${actionId}: User signed out or changed account before write.`);
        break;
      }

      // 4. Safe write to Firestore
      try {
        await setDocFn(actionRef, payload);
        confirmedIds.push(actionId);
        result.migratedCount++;
      } catch (writeErr: any) {
        result.failedCount++;
        result.errors.push(`Failed to migrate action ${actionId}: ${writeErr?.message || String(writeErr)}`);
      }
    }

    // 5. Check authenticated identity before removing records from localStorage
    const finalUser = this.getEffectiveCurrentUser();
    if (!finalUser || finalUser.uid !== user.uid) {
      result.errors.push('Queue update aborted: User signed out or changed account before local storage cleanup.');
      // Do NOT delete pending guest records merely because migration was interrupted!
      return result;
    }

    // Safe update of sortwise_local_actions: remove ONLY confirmed and quarantined IDs
    if (confirmedIds.length > 0 || malformedIds.length > 0) {
      try {
        const latestRaw = localStorage.getItem('sortwise_local_actions');
        const latestList = latestRaw ? JSON.parse(latestRaw) : [];
        if (Array.isArray(latestList)) {
          const confirmedSet = new Set(confirmedIds);
          const malformedSet = new Set(malformedIds);
          const remaining = latestList.filter(
            (rec: any) => rec?.id && !confirmedSet.has(rec.id) && !malformedSet.has(rec.id)
          );
          localStorage.setItem('sortwise_local_actions', JSON.stringify(remaining));
        }
      } catch (updateErr: any) {
        result.errors.push(`Failed to update sortwise_local_actions: ${updateErr?.message || updateErr}`);
      }
    }

    // Preserve malformed items in quarantine for diagnosis
    if (malformedItems.length > 0) {
      try {
        const existingMalformedRaw = localStorage.getItem('sortwise_malformed_actions');
        const existingMalformed = existingMalformedRaw ? JSON.parse(existingMalformedRaw) : [];
        const combined = [
          ...malformedItems,
          ...(Array.isArray(existingMalformed) ? existingMalformed : []),
        ].slice(0, 50);
        localStorage.setItem('sortwise_malformed_actions', JSON.stringify(combined));
      } catch {}
    }

    // Broadcast sync event for reactive UI updates
    if ((result.migratedCount > 0 || result.skippedCount > 0) && typeof window !== 'undefined') {
      try {
        window.dispatchEvent(
          new CustomEvent('sortwise:actions_synced', {
            detail: {
              migratedCount: result.migratedCount,
              skippedCount: result.skippedCount,
              failedCount: result.failedCount,
              confirmedIds,
              userId: user.uid,
            },
          })
        );
      } catch {}
    }

    return result;
  }
}

export const behaviorService = new BehaviorService();
