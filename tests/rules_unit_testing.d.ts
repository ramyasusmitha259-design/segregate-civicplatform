/**
 * Ambient module declarations for @firebase/rules-unit-testing.
 * Enables zero-dependency TypeScript type-checking across development and CI/test environments.
 */

declare module '@firebase/rules-unit-testing' {
  import type { Firestore } from 'firebase/firestore';

  export interface RulesTestContext {
    firestore(): Firestore;
  }

  export interface RulesTestEnvironment {
    authenticatedContext(uid: string, tokenOptions?: Record<string, any>): RulesTestContext;
    unauthenticatedContext(): RulesTestContext;
    withSecurityRulesDisabled<T>(fn: (context: RulesTestContext) => Promise<T>): Promise<T>;
    clearFirestore(): Promise<void>;
    cleanup(): Promise<void>;
  }

  export interface TestEnvironmentConfig {
    projectId: string;
    firestore?: {
      rules?: string;
      host?: string;
      port?: number;
    };
  }

  export function initializeTestEnvironment(config: TestEnvironmentConfig): Promise<RulesTestEnvironment>;
  export function assertSucceeds<T>(pr: Promise<T>): Promise<T>;
  export function assertFails<T>(pr: Promise<T>): Promise<any>;
}
