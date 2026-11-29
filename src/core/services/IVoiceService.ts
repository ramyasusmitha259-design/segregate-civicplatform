/**
 * Service interface for voice interactions, audio cues, and text-to-speech.
 * Ensures accessibility for users with limited literacy.
 */

import { AudioFeedbackCue, VoicePlaybackState, VoicePromptPayload, VoiceRecognitionState } from '../types/voice';

export interface IVoiceService {
  /**
   * Speaks prompt text aloud in the designated language.
   * Handles browser autoplay policies, voice selection, and state tracking.
   */
  speak(payload: VoicePromptPayload): Promise<void>;

  /**
   * Immediately halts any active speech output.
   */
  stopSpeaking(): void;

  /**
   * Plays an audible tactile tone or notification sound (Web Audio API).
   */
  playCue(cue: AudioFeedbackCue): void;

  /**
   * Initializes audio contexts following user gestures to satisfy autoplay restrictions.
   */
  initAudio(): Promise<void>;

  /**
   * Checks whether the client environment has an installed voice for the language code.
   */
  hasVoiceForLanguage(languageCode: string): boolean;

  /**
   * Pluggable integration point for external TTS providers (e.g. Cloud TTS / Gemini TTS).
   * Allows external providers to be added without changing UI components.
   */
  setExternalTtsProvider(provider: ((text: string, lang: string) => Promise<void>) | null): void;

  /**
   * Query or update mute status for spoken text.
   */
  isMuted(): boolean;
  setMuted(muted: boolean): void;

  /**
   * Query or update sound effects (audible UI cues) independently of speech.
   */
  isSoundEffectsEnabled(): boolean;
  setSoundEffectsEnabled(enabled: boolean): void;

  /**
   * Current reactive playback state (playing, active prompt ID, error).
   */
  getPlaybackState(): VoicePlaybackState;

  /**
   * Subscribes to playback state transitions (speech start, finish, error).
   */
  subscribePlayback(listener: (state: VoicePlaybackState) => void): () => void;

  /**
   * Starts listening for voice commands or questions.
   */
  startListening(onResult: (state: VoiceRecognitionState) => void): Promise<void>;

  /**
   * Stops voice recognition listening.
   */
  stopListening(): void;

  /**
   * Returns whether speech synthesis and recognition are supported in the client agent.
   */
  isSupported(): boolean;
}
