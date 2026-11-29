import React, { useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  Camera,
  Volume2,
  VolumeX,
  Sparkles,
  ArrowRight,
  Square,
  FileWarning,
  Search,
  Eye,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '../../ui/components/Button';
import { StreamCard } from '../../ui/components/StreamCard';
import { INDIA_V1_STREAMS } from '../../ui/tokens/streams';
import { IndianLanguageCode } from '../../core/types/language';
import { AppRoute } from '../../ui/components/BottomNav';
import { useVoicePlayback } from '../../ui/voice/useVoicePlayback';
import { voiceManager } from '../../ui/voice/VoiceFeedbackManager';
import { JuniorExplorerModal } from '../junior/JuniorExplorerModal';
import { CivicIssueReportModal } from '../municipal/issues/CivicIssueReportModal';
import { CivicIssueTrackerModal } from '../municipal/issues/CivicIssueTrackerModal';
import { PublicTransparencyDashboardModal } from '../municipal/intelligence/PublicTransparencyDashboardModal';
import { PrivacyNoticeModal } from '../privacy/PrivacyNoticeModal';

interface HomeScreenProps {
  onNavigate: (route: AppRoute) => void;
  householdName: string;
  language: IndianLanguageCode;
  onLanguageChange?: (lang: IndianLanguageCode) => void;
  user?: FirebaseUser | null;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onNavigate,
  householdName,
  language = 'en',
  onLanguageChange,
  user = null,
}) => {
  const promptId = 'home_overview';
  const { isSpeaking, activePromptId, isMuted, speak, stopSpeaking } = useVoicePlayback();
  const isOverviewSpeaking = isSpeaking && activePromptId === promptId;
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [isJuniorExplorerOpen, setIsJuniorExplorerOpen] = useState<boolean>(false);
  const [isCivicReportOpen, setIsCivicReportOpen] = useState<boolean>(false);
  const [isCivicTrackerOpen, setIsCivicTrackerOpen] = useState<boolean>(false);
  const [trackerCreds, setTrackerCreds] = useState<{ issueId: string; trackingToken: string } | null>(null);
  const [isPublicTransparencyOpen, setIsPublicTransparencyOpen] = useState<boolean>(false);
  const [isPrivacyNoticeOpen, setIsPrivacyNoticeOpen] = useState<boolean>(false);

  const overviewScripts: Record<IndianLanguageCode, { text: string; langTag: string }> = {
    en: {
      text: 'Welcome to Segregate. Under the Solid Waste Management Rules 2026, please segregate waste into four streams: Wet waste for kitchen food scraps, Dry waste for clean recyclables, Sanitary waste wrapped and marked with a red cross, and Special-Care waste for batteries and medicines.',
      langTag: 'en-IN',
    },
    te: {
      text: 'సెగ్రగేట్ కు స్వాగతం. ఘన వ్యర్థాల నిర్వహణ నిబంధనలు 2026 ప్రకారం వ్యర్థాలను నాలుగు రకాలుగా వేరు చేయండి: తడి చెత్త, పొడి చెత్త, ఎరుపు గుర్తు వేసిన శానిటరీ వ్యర్థాలు, మరియు బ్యాటరీలు, మందుల కోసం ప్రత్యేక శ్రద్ధ వ్యర్థాలు.',
      langTag: 'te-IN',
    },
    hi: {
      text: 'सेग्रिगेट में आपका स्वागत है। ठोस अपशिष्ट प्रबंधन नियम 2026 के अनुसार कचरे को चार भागों में अलग करें: गीला कचरा, सूखा कचरा, लाल निशान वाला सैनिटरी कचरा, और बैटरी व दवाइयों के लिए विशेष देखभाल कचरा।',
      langTag: 'hi-IN',
    },
  };

  const handleToggleOverviewAudio = async () => {
    if (isOverviewSpeaking) {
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
    const script = overviewScripts[language] || overviewScripts.en;
    try {
      await speak(script.text, script.langTag, promptId);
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
    <div className="space-y-6 pb-24">
      {/* Primary Action Hero */}
      <section className="bg-gradient-to-b from-emerald-950/40 to-slate-900 border border-emerald-900/40 rounded-3xl p-5 space-y-4 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <span className="text-xs font-semibold text-emerald-400 tracking-wide uppercase">National Rules 2026</span>
            <h1 className="text-xl font-bold text-white mt-1">
              {language === 'te' ? 'చెత్తను గుర్తించి వేరు చేయండి' : language === 'hi' ? 'कचरा पहचानें और अलग करें' : 'Identify & Sort Waste'}
            </h1>
            <p className="text-xs text-slate-300 mt-1 max-w-xs leading-relaxed">
              {language === 'te'
                ? 'సరైన డబ్బా మరియు తయారీ విధానాన్ని కెమెరాతో తెలుసుకోండి.'
                : language === 'hi'
                ? 'कैमरे की मदद से सही डिब्बा और तैयारी के नियम जानें।'
                : 'Check the correct waste stream and preparation steps before disposal.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleToggleOverviewAudio}
            aria-label={isOverviewSpeaking ? 'Stop audio overview' : 'Listen to audio overview'}
            className={`min-h-[44px] min-w-[44px] rounded-2xl border flex items-center justify-center transition-all ${
              isOverviewSpeaking
                ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20 animate-pulse'
                : isMuted
                ? 'bg-slate-800/40 text-slate-500 border-slate-700/40'
                : 'bg-emerald-900/40 text-emerald-300 border-emerald-700/50 hover:bg-emerald-800/50 active:scale-95'
            }`}
          >
            {isOverviewSpeaking ? (
              <Square size={16} className="fill-current" />
            ) : isMuted ? (
              <VolumeX size={18} />
            ) : (
              <Volume2 size={22} />
            )}
          </button>
        </div>

        {voiceNotice && (
          <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/50 text-xs text-amber-200 flex items-center justify-between">
            <span>{voiceNotice}</span>
            <button type="button" onClick={() => setVoiceNotice(null)} className="text-amber-400 text-xs font-bold px-1">
              ✕
            </button>
          </div>
        )}

        <Button
          variant="primary"
          size="lg"
          fullWidth
          onClick={() => onNavigate('scan')}
          className="font-bold flex items-center justify-center gap-2 text-base min-h-[54px] active:scale-[0.98] shadow-lg"
        >
          <Camera size={22} />
          <span>{language === 'te' ? 'చెత్తను స్కాన్ చేయండి' : language === 'hi' ? 'कचरा स्कैन करें' : 'Scan Waste'}</span>
          <ArrowRight size={18} className="ml-1 opacity-70" />
        </Button>
      </section>

      {/* Four National Streams */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div>
            <h2 className="text-sm font-semibold text-slate-200">
              {language === 'te' ? 'నాలుగు జాతీయ విభాగాలు' : language === 'hi' ? 'चार राष्ट्रीय कचरा श्रेणियां' : 'Four National Waste Streams'}
            </h2>
            <p className="text-[11px] text-slate-400">
              {language === 'te'
                ? 'రంగులు స్థానిక మునిసిపాలిటీని బట్టి మారవచ్చు'
                : language === 'hi'
                ? 'डिब्बों के रंग नगरपालिका के अनुसार बदल सकते हैं'
                : 'Container colors may vary by municipality'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('learn')}
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium py-1 px-2 shrink-0"
          >
            {language === 'te' ? 'గైడ్ చూడండి' : language === 'hi' ? 'गाइड देखें' : 'View guide'}
          </button>
        </div>

        <div className="space-y-2.5">
          {Object.values(INDIA_V1_STREAMS).map((stream) => (
            <StreamCard
              key={stream.id}
              stream={stream}
              language={language}
              onSelect={() => onNavigate('learn')}
            />
          ))}
        </div>
      </section>

      {/* Household Baseline Info */}
      <section className="bg-slate-800/40 border border-slate-700/40 rounded-2xl p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-700/60 flex items-center justify-center text-slate-300">
            <Sparkles size={20} />
          </div>
          <div>
            <div className="text-xs text-slate-400">Active Household Unit</div>
            <div className="text-sm font-semibold text-white">{householdName}</div>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => onNavigate('profile')}>
          Settings
        </Button>
      </section>

      {/* Junior Explorer Child-Friendly Practice Mode */}
      <section className="bg-gradient-to-r from-amber-950/30 to-indigo-950/30 border border-amber-600/30 rounded-3xl p-5 space-y-3 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-2xl shrink-0">
            🌟
          </div>
          <div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase tracking-wider">
              Child-Friendly Learning
            </span>
            <h2 className="text-sm font-bold text-white mt-1">
              {language === 'te'
                ? 'జూనియర్ ఎక్స్‌ప్లోరర్: అభ్యాస విధానం'
                : language === 'hi'
                ? 'जूनियर एक्सप्लोरर: अभ्यास मोड'
                : 'Junior Explorer: Practice Mode'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
              {language === 'te'
                ? 'నిత్య జీవితంలో ఉపయోగించే వస్తువులను సరదాగా విభజించడం నేర్చుకోండి.'
                : language === 'hi'
                ? 'रोजमर्रा की घरेलू वस्तुओं को छांटने का सरल और मजेदार अभ्यास।'
                : 'Learn how to identify and sort everyday household waste in a fun quiz.'}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="primary"
          size="sm"
          fullWidth
          onClick={() => setIsJuniorExplorerOpen(true)}
          className="font-bold flex items-center justify-center gap-2 text-xs min-h-[46px] bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 hover:from-amber-400 hover:to-amber-500 border-none shadow-md"
        >
          <Sparkles size={16} />
          <span>
            {language === 'te'
              ? 'అభ్యాసాన్ని ప్రారంభించండి'
              : language === 'hi'
              ? 'अभ्यास शुरू करें'
              : 'Start Junior Practice'}
          </span>
        </Button>
      </section>

      {/* Civic Reporting & Public Transparency (Citizen-Safe Services) */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            {language === 'te'
              ? 'పౌర వ్యర్థ సేవలు & పారదర్శకత'
              : language === 'hi'
              ? 'नागरिक अपशिष्ट सेवाएं और पारदर्शिता'
              : 'Civic Waste Services & Transparency'}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
            {language === 'te'
              ? 'వ్యర్థ సమస్యలను నివేదించండి, స్థితిని ట్రాక్ చేయండి లేదా బహిరంగ సమాచారాన్ని చూడండి.'
              : language === 'hi'
              ? 'कचरा समस्या दर्ज करें, स्थिति ट्रैक करें, या सार्वजनिक पारदर्शिता देखें।'
              : 'Report waste collection issues anonymously, track status with a private token, or view public city summaries.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setIsCivicReportOpen(true)}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-800/80 border border-slate-700/70 hover:border-emerald-600/60 text-left transition-colors"
          >
            <FileWarning size={18} className="text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {language === 'hi' ? 'समस्या दर्ज करें' : language === 'te' ? 'సమస్య నివేదించండి' : 'Report Issue'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">Anonymous option</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setTrackerCreds(null);
              setIsCivicTrackerOpen(true);
            }}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-800/80 border border-slate-700/70 hover:border-emerald-600/60 text-left transition-colors"
          >
            <Search size={18} className="text-sky-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {language === 'hi' ? 'रिपोर्ट ट्रैक करें' : language === 'te' ? 'స్థితి ట్రాక్ చేయండి' : 'Track Report'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">ID + Access Key</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setIsPublicTransparencyOpen(true)}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-800/80 border border-slate-700/70 hover:border-emerald-600/60 text-left transition-colors"
          >
            <Eye size={18} className="text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {language === 'hi' ? 'सार्वजनिक डैशबोर्ड' : language === 'te' ? 'బహిరంగ డేటా' : 'Transparency'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">Public summaries</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setIsPrivacyNoticeOpen(true)}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-800/80 border border-slate-700/70 hover:border-emerald-600/60 text-left transition-colors"
          >
            <ShieldCheck size={18} className="text-slate-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {language === 'hi' ? 'गोपनीयता नीति' : language === 'te' ? 'గోప్యతా నోటీసు' : 'Privacy Notice'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">Data handling</div>
            </div>
          </button>
        </div>
      </section>

      {/* Junior Explorer Practice Modal */}
      {isJuniorExplorerOpen && (
        <JuniorExplorerModal
          isOpen={isJuniorExplorerOpen}
          onClose={() => setIsJuniorExplorerOpen(false)}
          language={language}
          onLanguageChange={onLanguageChange}
        />
      )}

      {/* Citizen Civic Waste Issue Reporting Modal */}
      {isCivicReportOpen && (
        <CivicIssueReportModal
          user={user}
          onClose={() => setIsCivicReportOpen(false)}
          onOpenTracker={(issueId: string, trackingToken: string) => {
            setIsCivicReportOpen(false);
            setTrackerCreds({ issueId, trackingToken });
            setIsCivicTrackerOpen(true);
          }}
        />
      )}

      {/* Citizen Civic Waste Issue Tracking Modal */}
      {isCivicTrackerOpen && (
        <CivicIssueTrackerModal
          initialIssueId={trackerCreds?.issueId}
          initialTrackingToken={trackerCreds?.trackingToken}
          onClose={() => {
            setIsCivicTrackerOpen(false);
            setTrackerCreds(null);
          }}
          onOpenReportModal={() => {
            setIsCivicTrackerOpen(false);
            setIsCivicReportOpen(true);
          }}
        />
      )}

      {/* Citizen-Safe Public Transparency Dashboard */}
      {isPublicTransparencyOpen && (
        <PublicTransparencyDashboardModal
          onClose={() => setIsPublicTransparencyOpen(false)}
          onOpenReportModal={() => {
            setIsPublicTransparencyOpen(false);
            setIsCivicReportOpen(true);
          }}
          onOpenTrackerModal={() => {
            setIsPublicTransparencyOpen(false);
            setTrackerCreds(null);
            setIsCivicTrackerOpen(true);
          }}
        />
      )}

      {/* Privacy Notice Modal */}
      {isPrivacyNoticeOpen && (
        <PrivacyNoticeModal
          onClose={() => setIsPrivacyNoticeOpen(false)}
          language={language}
          onLanguageChange={onLanguageChange}
        />
      )}
    </div>
  );
};
