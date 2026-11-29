/**
 * Secure environment configuration reader.
 * Validates availability of required keys without exposing private credentials.
 */

export interface AppEnvironment {
  isDev: boolean;
  appUrl: string;
  firebase: {
    isConfigured: boolean;
    apiKey?: string;
    authDomain?: string;
    projectId?: string;
    storageBucket?: string;
    messagingSenderId?: string;
    appId?: string;
    databaseId?: string;
  };
  gemini: {
    isKeyAvailable: boolean;
  };
}

export function getEnvironmentConfig(): AppEnvironment {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};

  const apiKey = env.VITE_FIREBASE_API_KEY || '';
  const projectId = env.VITE_FIREBASE_PROJECT_ID || '';
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN || (projectId ? `${projectId}.firebaseapp.com` : '');
  const storageBucket = env.VITE_FIREBASE_STORAGE_BUCKET || (projectId ? `${projectId}.appspot.com` : '');
  const appId = env.VITE_FIREBASE_APP_ID || '';
  const messagingSenderId = env.VITE_FIREBASE_MESSAGING_SENDER_ID || '';
  const databaseId = env.VITE_FIREBASE_DATABASE_ID || '(default)';

  const isFirebaseConfigured = Boolean(apiKey && projectId);

  return {
    isDev: env.DEV === 'true' || env.MODE === 'development',
    appUrl: env.APP_URL || (typeof window !== 'undefined' ? window.location.origin : ''),
    firebase: {
      isConfigured: isFirebaseConfigured,
      apiKey: apiKey || undefined,
      authDomain: authDomain || undefined,
      projectId: projectId || undefined,
      storageBucket: storageBucket || undefined,
      messagingSenderId: messagingSenderId || undefined,
      appId: appId || undefined,
      databaseId: databaseId || '(default)',
    },
    gemini: {
      isKeyAvailable: Boolean(env.GEMINI_API_KEY),
    },
  };
}
