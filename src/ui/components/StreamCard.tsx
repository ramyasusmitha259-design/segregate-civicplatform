import React, { useState } from 'react';
import { VisualStreamPresentation } from '../../core/types/waste';
import { IndianLanguageCode } from '../../core/types/language';
import { getStreamContent } from '../tokens/streams';
import { StreamIcon } from './StreamIcon';
import { Volume2, VolumeX, Square } from 'lucide-react';
import { useVoicePlayback } from '../voice/useVoicePlayback';
import { voiceManager } from '../voice/VoiceFeedbackManager';

interface StreamCardProps {
  stream: VisualStreamPresentation;
  language: IndianLanguageCode;
  onSelect?: () => void;
  showAudioPrompt?: boolean;
}

export const StreamCard: React.FC<StreamCardProps> = ({
  stream,
  language = 'en',
  onSelect,
  showAudioPrompt = true,
}) => {
  const content = getStreamContent(stream.id, language);
  const promptId = `stream_${stream.id}`;
  const { isSpeaking, activePromptId, isMuted, speak, stopSpeaking } = useVoicePlayback();
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const isCurrentPromptSpeaking = isSpeaking && activePromptId === promptId;

  const handleAudioClick = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (isCurrentPromptSpeaking) {
      stopSpeaking();
      return;
    }

    setVoiceNotice(null);
    if (language === 'te' && !voiceManager.hasVoiceForLanguage('te')) {
      setVoiceNotice('ఈ పరికరంలో వాయిస్ ప్రస్తుతం అందుబాటులో లేదు.');
      voiceManager.playCue({ id: 'btn_click', name: 'click', soundType: 'alert', frequencyHz: 440 });
      return;
    }

    voiceManager.playCue({ id: 'btn_click', name: 'click', soundType: 'scan_beep', frequencyHz: 800, durationMs: 40 });

    const speechLangMap: Record<IndianLanguageCode, string> = {
      en: 'en-IN',
      te: 'te-IN',
      hi: 'hi-IN',
    };

    try {
      await speak(content.spokenPrompt, speechLangMap[language] || 'en-IN', promptId);
    } catch {
      const fallbackMsgs: Record<IndianLanguageCode, string> = {
        en: 'Voice is not available on this device yet.',
        te: 'ఈ పరికరంలో వాయిస్ ప్రస్తుతం అందుబాటులో లేదు.',
        hi: 'इस डिवाइस पर आवाज़ अभी उपलब्ध नहीं है।',
      };
      setVoiceNotice(fallbackMsgs[language]);
    }
  };

  const handleCardClick = () => {
    voiceManager.playCue({ id: 'stream_sel', name: 'select', soundType: 'scan_beep', frequencyHz: 700, durationMs: 60 });
    onSelect?.();
  };

  return (
    <div
      onClick={handleCardClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleCardClick();
        }
      }}
      className={`relative flex flex-col p-3.5 rounded-2xl bg-slate-800/80 border transition-all active:scale-[0.99] cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
        isCurrentPromptSpeaking ? 'border-emerald-400/80 bg-slate-800 ring-1 ring-emerald-500/30' : 'border-slate-700/60 hover:border-slate-600'
      }`}
    >
      <div className="flex items-center justify-between w-full">
        {/* Visual Color Indicator & Shape */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className="w-13 h-13 rounded-xl flex items-center justify-center text-white shrink-0 shadow-md transition-transform group-hover:scale-105"
            style={{ backgroundColor: stream.defaultColorHex }}
          >
            <StreamIcon streamId={stream.id} size={28} />
          </div>

          <div className="min-w-0 pr-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-100 truncate">{content.title}</h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">{content.subtitle}</p>
          </div>
        </div>

        {/* Accessible Spoken Audio Prompt Trigger */}
        {showAudioPrompt && (
          <button
            type="button"
            onClick={handleAudioClick}
            aria-label={
              isCurrentPromptSpeaking
                ? `Stop audio for ${content.title}`
                : `Listen to instructions for ${content.title} in selected language`
            }
            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border active:scale-95 transition-all shrink-0 ml-2 ${
              isCurrentPromptSpeaking
                ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20 animate-pulse'
                : isMuted
                ? 'text-slate-500 bg-slate-800/40 border-slate-700/40'
                : 'text-slate-300 hover:text-emerald-400 bg-slate-700/50 hover:bg-slate-700 border-slate-600/40'
            }`}
          >
            {isCurrentPromptSpeaking ? (
              <Square size={16} className="fill-current" />
            ) : isMuted ? (
              <VolumeX size={18} />
            ) : (
              <Volume2 size={20} />
            )}
          </button>
        )}
      </div>

      {voiceNotice && (
        <div className="mt-2 p-2 rounded-lg bg-amber-950/40 border border-amber-800/50 text-[11px] text-amber-200 flex items-center justify-between">
          <span>{voiceNotice}</span>
          <button type="button" onClick={(e) => { e.stopPropagation(); setVoiceNotice(null); }} className="text-amber-400 font-bold px-1">
            ✕
          </button>
        </div>
      )}
    </div>
  );
};
