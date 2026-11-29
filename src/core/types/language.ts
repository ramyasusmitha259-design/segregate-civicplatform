/**
 * Indian Languages Registry for Segregate V1.
 * Designed to be easily extensible for additional Indian languages.
 */

export type IndianLanguageCode = 'en' | 'te' | 'hi';

export interface LanguageOption {
  code: IndianLanguageCode;
  label: string;
  nativeLabel: string;
  bcp47: string; // BCP-47 tag for SpeechSynthesis and HTML lang attribute
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    bcp47: 'en-IN',
  },
  {
    code: 'te',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    bcp47: 'te-IN',
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    bcp47: 'hi-IN',
  },
];

export function getLanguageOption(code: string): LanguageOption {
  const match = SUPPORTED_LANGUAGES.find((lang) => lang.code === code || lang.bcp47 === code);
  return match || SUPPORTED_LANGUAGES[0];
}
