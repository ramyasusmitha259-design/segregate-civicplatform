/**
 * Authentication foundation using Firebase Auth.
 * Adheres to popup-based Google login per environment constraints.
 */

import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, isFirebaseReady } from './config';
import { handleFirestoreError, OperationType } from './errors';
import { behaviorService } from '../../core/services/BehaviorService';

export interface AuthState {
  user: FirebaseUser | null;
  loading: boolean;
  isConfigured: boolean;
  error: string | null;
}

const googleProvider = new GoogleAuthProvider();

export async function syncUserProfile(user: FirebaseUser): Promise<void> {
  if (!db || !user) return;
  const userRef = doc(db, 'users', user.uid);

  let docExists = false;
  try {
    const existing = await getDoc(userRef);
    docExists = existing.exists();
  } catch (error) {
    console.error('Error reading user profile:', error);
    try {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    } catch {
      // Allow app to continue gracefully if firestore read fails
    }
    return;
  }

  if (!docExists) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: (user.displayName || 'Anonymous User').trim().slice(0, 100),
        email: (user.email || '').trim().slice(0, 128),
        photoURL: (user.photoURL || '').trim().slice(0, 512),
        preferredLanguage: 'en-US',
        audioAssistanceEnabled: true,
        householdId: 'home-default',
        role: 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error('Error creating user profile in Firestore:', error);
      try {
        handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
      } catch {
        // Handled via standardized telemetry
      }
    }
  }
}

export async function loginWithGoogle(): Promise<FirebaseUser | null> {
  if (!auth || !isFirebaseReady) {
    throw new Error('Firebase Authentication is not configured yet.');
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user) {
      await syncUserProfile(result.user);
    }
    return result.user;
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    // User intentionally closed or superseded the Google Sign-In popup — not an error
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return null;
    }

    if (code === 'auth/popup-blocked') {
      throw new Error('Sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
    }

    if (code === 'auth/network-request-failed') {
      throw new Error('Network error during Google Sign-In. Please check your connection and try again.');
    }

    const message = err instanceof Error ? err.message : 'Failed to sign in with Google';
    console.error('Google Sign-In error:', message);
    throw err;
  }
}

export async function logoutUser(): Promise<void> {
  if (!auth) return;
  await fbSignOut(auth);
}

export function subscribeToAuthState(callback: (user: FirebaseUser | null) => void): () => void {
  if (!auth || !isFirebaseReady) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, async (user) => {
    if (user) {
      syncUserProfile(user).catch(() => {});
      behaviorService.syncGuestActions(user).catch((err) => {
        console.warn('Guest action migration notice:', err);
      });
    }
    callback(user);
  });
}
