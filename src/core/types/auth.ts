/**
 * Core authentication and identity types for Segregate.
 * Designed for clean transition to Next.js and Google Antigravity.
 */

export type UserRole = 'member' | 'household_admin' | 'org_manager';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  preferredLanguage: string; // ISO 639-1 code e.g. 'en', 'es', 'hi', 'fr'
  audioAssistanceEnabled: boolean;
  householdId?: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface Household {
  id: string;
  name: string;
  createdBy: string;
  organizationId?: string;
  jurisdictionId?: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  id: string;
  name: string;
  type: 'municipality' | 'school' | 'ngo' | 'residential_society';
  jurisdictionId: string;
  createdAt: string;
}
