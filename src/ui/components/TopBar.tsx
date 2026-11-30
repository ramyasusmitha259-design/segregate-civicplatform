import React from 'react';
import { Volume2, VolumeX, ShieldAlert } from 'lucide-react';
import { SUPPORTED_LANGUAGES, type IndianLanguageCode } from '../../core/types/language';
import { voiceManager } from '../voice/VoiceFeedbackManager';

interface TopBarProps {
  audioEnabled: boolean;
  onToggleAudio: () => void;
  householdName?: string;
  isFirebaseConnected: boolean;
  contextLabel?: string;
  language?: IndianLanguageCode;
  onLanguageChange?: (language: IndianLanguageCode) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  audioEnabled,
  onToggleAudio,
  householdName = 'My Household',
  isFirebaseConnected,
  contextLabel,
  language = 'en',
  onLanguageChange,
}) => {
  const handleToggle = () => {
    voiceManager.playCue({ id: 'audio_toggle', name: 'toggle', soundType: 'scan_beep', frequencyHz: audioEnabled ? 400 : 800 });
    onToggleAudio();
    if (!audioEnabled) {
      voiceManager.speak({ text: 'Audio assistance enabled.', languageCode: 'en-US' });
    }
  };

  return (
    <header className="sticky top-0 z-30 w-full bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 h-14 flex items-center justify-between">
      {/* Zone 1: Clean Brand Wordmark */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-base font-bold tracking-tight text-white">
          Segregate
        </span>
      </div>

      {/* Zone 2: Contextual Household or Workspace Indicator */}
      <div className="flex items-center gap-2 text-xs text-slate-400 truncate max-w-[160px] sm:max-w-sm">
        <span className="font-medium text-slate-300 truncate">
          {contextLabel || householdName}
        </span>
      </div>

      {/* Zone 3: Primary Actions (Audio Assistant toggle & offline notice) */}
      <div className="flex items-center gap-2 shrink-0">
        {onLanguageChange && (
          <select
            aria-label="Language"
            value={language}
            onChange={(event) => onLanguageChange(event.target.value as IndianLanguageCode)}
            className="min-h-[44px] max-w-[84px] rounded-xl border border-slate-700 bg-slate-800 px-2 text-xs text-white"
          >
            {SUPPORTED_LANGUAGES.map((option) => (
              <option key={option.code} value={option.code} lang={option.bcp47}>{option.nativeLabel}</option>
            ))}
          </select>
        )}
        {!isFirebaseConnected && (
          <div
            title="Firebase unconfigured: operating in local foundation mode"
            className="flex items-center text-amber-400 text-xs px-2 py-1 rounded bg-amber-950/40 border border-amber-800/40"
          >
            <ShieldAlert size={14} className="mr-1" />
            <span className="hidden sm:inline">Offline Mode</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleToggle}
          aria-label={audioEnabled ? 'Mute voice audio assistance' : 'Enable voice audio assistance'}
          className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-all ${
            audioEnabled
              ? 'text-emerald-400 bg-emerald-950/60 border border-emerald-800/60'
              : 'text-slate-400 bg-slate-800/60 border border-slate-700/50'
          }`}
        >
          {audioEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
      </div>
    </header>
  );
};
