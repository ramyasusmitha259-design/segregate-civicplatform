import React, { useState } from 'react';
import { INDIA_V1_STREAMS, getStreamContent } from '../../ui/tokens/streams';
import { WasteStreamId } from '../../core/types/waste';
import { IndianLanguageCode } from '../../core/types/language';
import { StreamIcon } from '../../ui/components/StreamIcon';
import { Volume2, VolumeX, CheckCircle2, XCircle, MapPin, Square, Sparkles } from 'lucide-react';
import { useVoicePlayback } from '../../ui/voice/useVoicePlayback';
import { voiceManager } from '../../ui/voice/VoiceFeedbackManager';
import { JuniorExplorerModal } from '../junior/JuniorExplorerModal';
import { Button } from '../../ui/components/Button';

interface LearnScreenProps {
  language: IndianLanguageCode;
  onLanguageChange?: (lang: IndianLanguageCode) => void;
}

export const LearnScreen: React.FC<LearnScreenProps> = ({ language = 'en', onLanguageChange }) => {
  const [selectedStreamId, setSelectedStreamId] = useState<WasteStreamId>('wet');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [isJuniorExplorerOpen, setIsJuniorExplorerOpen] = useState<boolean>(false);

  const streams = Object.values(INDIA_V1_STREAMS);
  const activeStream = INDIA_V1_STREAMS[selectedStreamId];
  const content = getStreamContent(selectedStreamId, language);

  const promptId = `learn_stream_${selectedStreamId}`;
  const { isSpeaking, activePromptId, isMuted, speak, stopSpeaking } = useVoicePlayback();
  const isCurrentPromptSpeaking = isSpeaking && activePromptId === promptId;

  const handleToggleSpeak = async () => {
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

  return (
    <div className="space-y-5 pb-24">
      {/* Top Header with Spoken Audio Hook */}
      <div className="flex items-center justify-between px-1">
        <div>
          <h1 className="text-lg font-bold text-white">Visual Sorting Guide</h1>
          <p className="text-xs text-slate-400">Solid Waste Management Rules, 2026 (SWM_2026)</p>
        </div>
        <button
          type="button"
          onClick={handleToggleSpeak}
          aria-label={
            isCurrentPromptSpeaking
              ? `Stop audio for ${content.title}`
              : `Listen to guide for ${content.title}`
          }
          className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-all ${
            isCurrentPromptSpeaking
              ? 'bg-emerald-500 text-slate-950 border-emerald-400 animate-pulse'
              : isMuted
              ? 'bg-slate-800/40 text-slate-500 border-slate-700/40'
              : 'bg-slate-800 text-emerald-400 border-slate-700 hover:bg-slate-700'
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
      </div>

      {voiceNotice && (
        <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/50 text-xs text-amber-200 flex items-center justify-between">
          <span>{voiceNotice}</span>
          <button type="button" onClick={() => setVoiceNotice(null)} className="text-amber-400 font-bold px-1">
            ✕
          </button>
        </div>
      )}

      {/* Stream Selector Bar (Segmented Thumb Controls) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {streams.map((stream) => {
          const isSelected = stream.id === selectedStreamId;
          const streamTitle = getStreamContent(stream.id, language).title.split('(')[0].trim();
          return (
            <button
              key={stream.id}
              onClick={() => {
                setSelectedStreamId(stream.id);
                setVoiceNotice(null);
                voiceManager.playCue({ id: 'tab_sw', name: 'tab', soundType: 'scan_beep', frequencyHz: 750, durationMs: 40 });
              }}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-all min-h-[44px] ${
                isSelected
                  ? 'border-white/40 text-white shadow-md'
                  : 'border-slate-800 bg-slate-800/40 text-slate-400 hover:text-slate-200'
              }`}
              style={{
                backgroundColor: isSelected ? stream.defaultColorHex : undefined,
                color: isSelected ? '#ffffff' : undefined,
              }}
            >
              <StreamIcon streamId={stream.id} size={18} />
              <span>{streamTitle}</span>
            </button>
          );
        })}
      </div>

      {/* Active Stream Feature Card */}
      <div
        className="rounded-3xl p-5 border space-y-4 transition-all shadow-lg"
        style={{
          borderColor: activeStream.borderColorHex,
          backgroundColor: '#0f172a',
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-bold shadow-lg"
            style={{ backgroundColor: activeStream.defaultColorHex }}
          >
            <StreamIcon streamId={activeStream.id} size={32} />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">{content.title}</h2>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-xs text-slate-300">{content.subtitle}</span>
            </div>
            <span className="text-[11px] text-slate-400">
              Suggested Container: {activeStream.suggestedContainerName}
            </span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 text-xs text-slate-200 leading-relaxed">
          <div className="font-semibold text-emerald-400 mb-1">Source Segregation Requirement:</div>
          {content.instruction}
        </div>

        {/* Clean, Non-Technical User-Facing Guide */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="bg-emerald-950/30 border border-emerald-800/40 rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
              <CheckCircle2 size={16} />
              <span>Accepted Materials</span>
            </div>
            <ul className="text-xs text-slate-300 space-y-1 pl-1">
              {content.acceptedItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="text-emerald-400 shrink-0">✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-red-950/30 border border-red-800/40 rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-red-400">
              <XCircle size={16} />
              <span>Never Put In This Stream</span>
            </div>
            <ul className="text-xs text-slate-300 space-y-1 pl-1">
              {content.prohibitedItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="text-red-400 shrink-0">✕</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Junior Explorer Practice Entry Card */}
      <div className="bg-gradient-to-r from-amber-950/30 to-indigo-950/30 border border-amber-600/30 rounded-3xl p-4 space-y-3 shadow-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl">🌟</span>
            <div>
              <h3 className="text-xs font-bold text-white">
                {language === 'te'
                  ? 'జూనియర్ ఎక్స్‌ప్లోరర్ ప్రాక్టీస్ క్విజ్'
                  : language === 'hi'
                  ? 'जूनियर एक्सप्लोरर प्रैक्टिस क्विज़'
                  : 'Junior Explorer Practice Quiz'}
              </h3>
              <p className="text-[11px] text-slate-300">
                {language === 'te'
                  ? 'పిల్లల కోసం సులభమైన వ్యర్థాల వేరుచేసే అభ్యాసం'
                  : language === 'hi'
                  ? 'बच्चों के लिए मजेदार व सुरक्षित छंटाई अभ्यास'
                  : 'Practice sorting everyday household items in child-friendly mode'}
              </p>
            </div>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          fullWidth
          onClick={() => setIsJuniorExplorerOpen(true)}
          className="flex items-center justify-center gap-2 text-xs font-semibold border-amber-500/50 text-amber-300 hover:bg-amber-950/40 min-h-[44px]"
        >
          <Sparkles size={14} className="text-amber-400" />
          <span>
            {language === 'te'
              ? 'క్విజ్ ప్రారంభించండి'
              : language === 'hi'
              ? 'क्विज़ शुरू करें'
              : 'Launch Junior Quiz'}
          </span>
        </Button>
      </div>

      {/* Clean User-Facing Statutory Notice */}
      <div className="p-3.5 rounded-2xl bg-slate-800/40 border border-slate-700/50 text-xs text-slate-300 space-y-1">
        <div className="flex items-center gap-2 font-semibold text-emerald-400">
          <MapPin size={16} />
          <span>Statutory Framework: Solid Waste Management Rules, 2026 (SWM_2026)</span>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed pl-6">
          The four waste streams are legally defined at the national level. Container colors shown above are standard municipal recommendations; specific container colors or collection bags may vary by local urban body.
        </p>
      </div>

      {/* Junior Explorer Practice Modal */}
      {isJuniorExplorerOpen && (
        <JuniorExplorerModal
          isOpen={isJuniorExplorerOpen}
          onClose={() => setIsJuniorExplorerOpen(false)}
          language={language}
          onLanguageChange={onLanguageChange}
        />
      )}
    </div>
  );
};
