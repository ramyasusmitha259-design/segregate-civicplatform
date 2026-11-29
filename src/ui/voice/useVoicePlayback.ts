import { useEffect, useState } from 'react';
import { voiceManager } from './VoiceFeedbackManager';
import { VoicePlaybackState } from '../../core/types/voice';

export function useVoicePlayback(): VoicePlaybackState & {
  speak: (text: string, languageCode: string, promptId?: string) => Promise<void>;
  stopSpeaking: () => void;
  toggleAudio: () => void;
  soundEffectsEnabled: boolean;
  toggleSoundEffects: () => void;
} {
  const [state, setState] = useState<VoicePlaybackState>(() => voiceManager.getPlaybackState());
  const [soundEffectsEnabled, setSoundEffectsEnabledState] = useState<boolean>(() =>
    voiceManager.isSoundEffectsEnabled()
  );

  useEffect(() => {
    const unsubscribe = voiceManager.subscribePlayback((newState) => {
      setState(newState);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  const speak = async (text: string, languageCode: string, promptId?: string) => {
    await voiceManager.speak({
      promptId,
      text,
      languageCode,
    });
  };

  const stopSpeaking = () => {
    voiceManager.stopSpeaking();
  };

  const toggleAudio = () => {
    const next = !state.isMuted;
    voiceManager.setMuted(next);
    localStorage.setItem('sortwise_audio_enabled', String(!next));
  };

  const toggleSoundEffects = () => {
    const next = !soundEffectsEnabled;
    voiceManager.setSoundEffectsEnabled(next);
    setSoundEffectsEnabledState(next);
  };

  return {
    ...state,
    speak,
    stopSpeaking,
    toggleAudio,
    soundEffectsEnabled,
    toggleSoundEffects,
  };
}
