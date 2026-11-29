/**
 * Multilingual voice and audio cue interaction contracts.
 * Designed to support users with low or no literacy with immediate spoken prompts.
 */

export interface VoicePromptPayload {
  promptId?: string;
  text: string;
  languageCode: string; // e.g. 'en-IN', 'te-IN', 'hi-IN'
  rate?: number;
  pitch?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: Error) => void;
}

export interface AudioFeedbackCue {
  id: string;
  name: string;
  soundType: 'success' | 'warning' | 'alert' | 'scan_beep' | 'camera_shutter';
  frequencyHz?: number;
  durationMs?: number;
}

export interface VoicePlaybackState {
  isSpeaking: boolean;
  activePromptId: string | null;
  languageCode: string;
  isMuted: boolean;
  error: string | null;
  voiceUnavailable?: boolean;
  unsupportedLanguage?: string | null;
}

export interface VoiceRecognitionState {
  isListening: boolean;
  transcript: string;
  confidence: number;
  error?: string;
}
