/**
 * Centralized Platform Owner Configuration.
 * Single source of truth across server.ts, municipal services, and UI modules.
 */

export const DEFAULT_PLATFORM_OWNER_EMAIL = 'ramyasusmitha.259@gmail.com';

export function getAuthorizedPlatformOwnerEmail(): string {
  // Server-side Node.js env override (if configured)
  if (typeof process !== 'undefined' && process.env && process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL.trim()) {
    return process.env.ADMIN_EMAIL.trim().toLowerCase();
  }

  // Client-side Vite env override (if configured)
  try {
    const viteEmail = (import.meta as any)?.env?.VITE_ADMIN_EMAIL;
    if (typeof viteEmail === 'string' && viteEmail.trim()) {
      return viteEmail.trim().toLowerCase();
    }
  } catch {
    // Ignore when import.meta.env is unavailable
  }

  return DEFAULT_PLATFORM_OWNER_EMAIL;
}

export const AUTHORIZED_PLATFORM_OWNER_EMAIL = getAuthorizedPlatformOwnerEmail();

export function isPlatformOwnerEmail(email?: string | null): boolean {
  if (!email || typeof email !== 'string') return false;
  return email.trim().toLowerCase() === getAuthorizedPlatformOwnerEmail();
}
