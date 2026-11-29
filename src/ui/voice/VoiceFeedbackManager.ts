/**
 * Voice feedback and auditory cue engine.
 * Supports spoken voice prompts for users with low or no literacy in English, Telugu, and Hindi,
 * handles browser autoplay restrictions, voice loading, mute/unmute, and reactive playback state.
 */

import { AudioFeedbackCue, VoicePlaybackState, VoicePromptPayload, VoiceRecognitionState } from '../../core/types/voice';
import { IVoiceService } from '../../core/services/IVoiceService';

export class VoiceFeedbackManager implements IVoiceService {
  private audioContext: AudioContext | null = null;
  private isAudioAvailable: boolean = false;
  private muted: boolean = false;
  private sfxEnabled: boolean = true;
  private availableVoices: SpeechSynthesisVoice[] = [];
  private playbackListeners: Set<(state: VoicePlaybackState) => void> = new Set();
  private externalTtsProvider: ((text: string, lang: string) => Promise<void>) | null = null;

  private currentState: VoicePlaybackState = {
    isSpeaking: false,
    activePromptId: null,
    languageCode: 'en-IN',
    isMuted: false,
    error: null,
    voiceUnavailable: false,
    unsupportedLanguage: null,
  };

  constructor() {
    if (typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.audioContext = new AudioCtx();
        this.isAudioAvailable = true;
      }

      // Load stored mute state
      const savedMute = localStorage.getItem('sortwise_audio_enabled');
      if (savedMute !== null) {
        this.muted = savedMute === 'false';
        this.currentState.isMuted = this.muted;
      }

      // Load stored sound effects state
      const savedSfx = localStorage.getItem('sortwise_sfx_enabled');
      if (savedSfx !== null) {
        this.sfxEnabled = savedSfx !== 'false';
      }

      // Initialize speech synthesis voices
      if ('speechSynthesis' in window) {
        this.loadVoices();
        window.speechSynthesis.onvoiceschanged = () => {
          this.loadVoices();
        };
      }
    }
  }

  private loadVoices() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.availableVoices = window.speechSynthesis.getVoices() || [];
    }
  }

  private notifyListeners() {
    this.playbackListeners.forEach((listener) => {
      try {
        listener({ ...this.currentState });
      } catch (err) {
        console.warn('Playback listener error:', err);
      }
    });
  }

  async initAudio(): Promise<void> {
    if (this.audioContext && this.audioContext.state === 'suspended') {
      try {
        await this.audioContext.resume();
      } catch (e) {
        console.warn('Failed to resume AudioContext:', e);
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    }
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && ('speechSynthesis' in window || this.isAudioAvailable);
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.currentState.isMuted = muted;
    if (muted) {
      this.stopSpeaking();
    }
    this.notifyListeners();
  }

  isSoundEffectsEnabled(): boolean {
    return this.sfxEnabled;
  }

  setSoundEffectsEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    if (typeof window !== 'undefined') {
      localStorage.setItem('sortwise_sfx_enabled', String(enabled));
    }
  }

  getPlaybackState(): VoicePlaybackState {
    return { ...this.currentState };
  }

  subscribePlayback(listener: (state: VoicePlaybackState) => void): () => void {
    this.playbackListeners.add(listener);
    listener({ ...this.currentState });
    return () => {
      this.playbackListeners.delete(listener);
    };
  }

  setExternalTtsProvider(provider: ((text: string, lang: string) => Promise<void>) | null): void {
    this.externalTtsProvider = provider;
  }

  hasVoiceForLanguage(langCode: string): boolean {
    if (this.availableVoices.length === 0) {
      this.loadVoices();
    }
    const prefix = langCode.toLowerCase().split('-')[0];
    return this.availableVoices.some((v) => {
      const vLang = v.lang.toLowerCase().replace('_', '-');
      const vName = v.name.toLowerCase();
      if (prefix === 'te') {
        return vLang.startsWith('te') || vName.includes('telugu');
      }
      if (prefix === 'hi') {
        return vLang.startsWith('hi') || vName.includes('hindi');
      }
      if (prefix === 'en') {
        return vLang.startsWith('en') || vName.includes('english');
      }
      return vLang.startsWith(prefix);
    });
  }

  private getBestVoiceForLanguage(langCode: string): SpeechSynthesisVoice | null {
    if (this.availableVoices.length === 0) {
      this.loadVoices();
    }

    const cleanCode = langCode.toLowerCase();
    const prefix = cleanCode.split('-')[0]; // 'te', 'hi', 'en'

    // 1. Exact match e.g. 'te-IN'
    const exact = this.availableVoices.find((v) => v.lang.toLowerCase().replace('_', '-') === cleanCode);
    if (exact) return exact;

    // 2. Prefix match e.g. starts with 'te' or 'hi'
    const prefixMatch = this.availableVoices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(prefix));
    if (prefixMatch) return prefixMatch;

    // 3. Name check (e.g. "Google हिन्दी", "Telugu")
    const nameMatch = this.availableVoices.find(
      (v) =>
        (prefix === 'te' && v.name.toLowerCase().includes('telugu')) ||
        (prefix === 'hi' && v.name.toLowerCase().includes('hindi')) ||
        (prefix === 'en' && v.name.toLowerCase().includes('english'))
    );
    if (nameMatch) return nameMatch;

    // DO NOT assign an English voice to Telugu or Hindi text!
    // Cross-alphabet assignment causes synthesis failure or silence in SpeechSynthesis engines.
    if (prefix !== 'en') {
      return null;
    }

    // Default voice fallback ONLY for English
    const defaultVoice = this.availableVoices.find((v) => v.default);
    return defaultVoice || this.availableVoices[0] || null;
  }

  async speak(payload: VoicePromptPayload): Promise<void> {
    if (this.muted) {
      this.playCue({ id: 'muted_tap', name: 'muted', soundType: 'alert', frequencyHz: 300, durationMs: 100 });
      return;
    }

    // Initialize audio context in case autoplay policy suspended it
    await this.initAudio();

    // 1. If an external TTS provider is registered, use it
    if (this.externalTtsProvider) {
      this.currentState = {
        isSpeaking: true,
        activePromptId: payload.promptId || null,
        languageCode: payload.languageCode,
        isMuted: this.muted,
        error: null,
        voiceUnavailable: false,
        unsupportedLanguage: null,
      };
      this.notifyListeners();
      try {
        await this.externalTtsProvider(payload.text, payload.languageCode);
        this.currentState = { ...this.currentState, isSpeaking: false, activePromptId: null };
        this.notifyListeners();
        payload.onEnd?.();
        return;
      } catch (externalErr: unknown) {
        console.warn('External TTS provider failed:', externalErr);
      }
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.playCue({ id: 'fallback_cue', name: 'fallback', soundType: 'scan_beep', frequencyHz: 600 });
      return;
    }

    // 2. Check if the browser has an authentic voice for this language
    const chosenVoice = this.getBestVoiceForLanguage(payload.languageCode);
    const prefix = payload.languageCode.split('-')[0].toLowerCase();

    // If language is not English and no native voice exists on this device:
    if (!chosenVoice && prefix !== 'en') {
      const langName = prefix === 'te' ? 'Telugu' : prefix === 'hi' ? 'Hindi' : payload.languageCode;
      console.warn(`No native voicepack found on this browser/device for ${langName} (${payload.languageCode}).`);

      this.currentState = {
        ...this.currentState,
        isSpeaking: false,
        activePromptId: null,
        error: `Device voice not found for ${langName}. Device OS language pack or cloud TTS required.`,
        voiceUnavailable: true,
        unsupportedLanguage: payload.languageCode,
      };
      this.notifyListeners();

      // Play soft diagnostic notification tone so user receives tactile feedback
      this.playCue({ id: 'voice_unavailable_cue', name: 'unavailable', soundType: 'alert', frequencyHz: 440, durationMs: 200 });
      payload.onError?.(new Error(`Voice unavailable for ${payload.languageCode}`));
      return;
    }

    // Cancel any active speech
    window.speechSynthesis.cancel();

    // Update state to speaking
    this.currentState = {
      isSpeaking: true,
      activePromptId: payload.promptId || null,
      languageCode: payload.languageCode,
      isMuted: this.muted,
      error: null,
      voiceUnavailable: false,
      unsupportedLanguage: null,
    };
    this.notifyListeners();

    try {
      const utterance = new SpeechSynthesisUtterance(payload.text);
      utterance.lang = payload.languageCode;
      utterance.rate = payload.rate || 0.92;
      utterance.pitch = payload.pitch || 1.0;

      if (chosenVoice) {
        utterance.voice = chosenVoice;
      }

      utterance.onstart = () => {
        payload.onStart?.();
      };

      utterance.onend = () => {
        this.currentState = {
          ...this.currentState,
          isSpeaking: false,
          activePromptId: null,
        };
        this.notifyListeners();
        payload.onEnd?.();
      };

      utterance.onerror = (e) => {
        if (e.error === 'canceled' || e.error === 'interrupted') {
          this.currentState = {
            ...this.currentState,
            isSpeaking: false,
            activePromptId: null,
          };
          this.notifyListeners();
          return;
        }

        console.warn('SpeechSynthesis error:', e.error);
        this.currentState = {
          ...this.currentState,
          isSpeaking: false,
          activePromptId: null,
          error: e.error || 'Audio playback error',
        };
        this.notifyListeners();

        this.playCue({ id: 'speech_fallback', name: 'speech_fallback', soundType: 'scan_beep', frequencyHz: 550 });
        payload.onError?.(new Error(e.error || 'Speech error'));
      };

      window.speechSynthesis.speak(utterance);
    } catch (err: unknown) {
      console.warn('Failed to initiate speech:', err);
      this.currentState = {
        ...this.currentState,
        isSpeaking: false,
        activePromptId: null,
        error: err instanceof Error ? err.message : 'Speech initiation failed',
      };
      this.notifyListeners();
      this.playCue({ id: 'err_tone', name: 'err', soundType: 'alert' });
    }
  }

  stopSpeaking(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.currentState.isSpeaking) {
      this.currentState = {
        ...this.currentState,
        isSpeaking: false,
        activePromptId: null,
      };
      this.notifyListeners();
    }
  }

  playCue(cue: AudioFeedbackCue): void {
    if (!this.sfxEnabled) return;
    if (this.muted && cue.id !== 'muted_tap') return;
    if (!this.audioContext) return;

    try {
      if (this.audioContext.state === 'suspended') {
        this.audioContext.resume();
      }

      const osc = this.audioContext.createOscillator();
      const gain = this.audioContext.createGain();

      osc.connect(gain);
      gain.connect(this.audioContext.destination);

      const now = this.audioContext.currentTime;

      switch (cue.soundType) {
        case 'success':
          // Subtle, neutral single confirmation tone without game-like rising fanfare
          osc.type = 'sine';
          osc.frequency.setValueAtTime(520, now);
          gain.gain.setValueAtTime(0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
          osc.start(now);
          osc.stop(now + 0.08);
          break;

        case 'scan_beep':
          // Neutral subtle blip for tactile camera/button feedback
          osc.type = 'sine';
          osc.frequency.setValueAtTime(440, now);
          gain.gain.setValueAtTime(0.03, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
          osc.start(now);
          osc.stop(now + 0.04);
          break;

        case 'alert':
          // Neutral flat notice tone without game-like falling pitch
          osc.type = 'sine';
          osc.frequency.setValueAtTime(380, now);
          gain.gain.setValueAtTime(0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
          osc.start(now);
          osc.stop(now + 0.08);
          break;

        case 'camera_shutter':
          // Soft shutter click
          osc.type = 'sine';
          osc.frequency.setValueAtTime(800, now);
          gain.gain.setValueAtTime(0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
          osc.start(now);
          osc.stop(now + 0.04);
          break;

        default:
          osc.type = 'sine';
          osc.frequency.setValueAtTime(cue.frequencyHz || 440, now);
          gain.gain.setValueAtTime(0.03, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + (cue.durationMs ? cue.durationMs / 1000 : 0.08));
          osc.start(now);
          osc.stop(now + (cue.durationMs ? cue.durationMs / 1000 : 0.08));
          break;
      }
    } catch (e) {
      console.warn('Audio tone play failure:', e);
    }
  }

  async startListening(onResult: (state: VoiceRecognitionState) => void): Promise<void> {
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      onResult({
        isListening: false,
        transcript: '',
        confidence: 0,
        error: 'Voice recognition is not supported in this browser.',
      });
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        onResult({ isListening: true, transcript: '', confidence: 0 });
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        const confidence = event.results[0][0].confidence;
        onResult({ isListening: false, transcript, confidence });
      };

      recognition.onerror = (event: any) => {
        onResult({ isListening: false, transcript: '', confidence: 0, error: event.error });
      };

      recognition.start();
    } catch (err: unknown) {
      onResult({
        isListening: false,
        transcript: '',
        confidence: 0,
        error: err instanceof Error ? err.message : 'Unknown recognition error',
      });
    }
  }

  stopListening(): void {
    // Handled via recognition lifecycle
  }
}

export const voiceManager = new VoiceFeedbackManager();
