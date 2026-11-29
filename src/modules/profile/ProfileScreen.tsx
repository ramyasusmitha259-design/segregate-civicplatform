import React, { useState, useEffect } from 'react';
import { User, Users, Globe, Volume2, LogIn, LogOut, ShieldCheck, AlertCircle, Building2, BarChart3, CheckCircle2, Shield, Sparkles, BookOpen, RotateCcw, MessageSquarePlus, Layers, ClipboardCheck, FileText, Search, TrendingUp, Eye } from 'lucide-react';
import { Button } from '../../ui/components/Button';
import { loginWithGoogle, logoutUser } from '../../lib/firebase/auth';
import { User as FirebaseUser } from 'firebase/auth';
import { voiceManager } from '../../ui/voice/VoiceFeedbackManager';
import { SUPPORTED_LANGUAGES, IndianLanguageCode } from '../../core/types/language';
import { AdminAnalyticsModal } from '../admin/AdminAnalyticsModal';
import { AdminKnowledgeReviewModal } from '../admin/AdminKnowledgeReviewModal';
import { MunicipalDataRegistryModal } from '../municipal/MunicipalDataRegistryModal';
import { MunicipalAdminModal } from '../municipal/MunicipalAdminModal';
import { WardOperationsDashboard } from '../municipal/operations/WardOperationsDashboard';
import { CivicIssueReportModal } from '../municipal/issues/CivicIssueReportModal';
import { CivicIssueTrackerModal } from '../municipal/issues/CivicIssueTrackerModal';
import { DewasIssuesManagementDashboard } from '../municipal/issues/DewasIssuesManagementDashboard';
import { DewasIntelligenceDashboard } from '../municipal/intelligence/DewasIntelligenceDashboard';
import { PublicTransparencyDashboardModal } from '../municipal/intelligence/PublicTransparencyDashboardModal';
import { EstablishmentWorkspaceModal } from '../workspaces/EstablishmentWorkspaceModal';
import { PrivacyNoticeModal } from '../privacy/PrivacyNoticeModal';
import { ProductSuggestionModal } from '../suggestions/ProductSuggestionModal';
import { behaviorService } from '../../core/services/BehaviorService';
import { WasteCollectionContext, COLLECTION_CONTEXT_OPTIONS } from '../../core/types/household';
import { isPlatformOwnerEmail } from '../../core/config/platformOwner';
import { municipalApiClient, MunicipalAccessProfile } from '../../core/services/MunicipalApiClient';
import { MunicipalPermissionKey, MUNICIPAL_ROLE_LABELS } from '../../core/types/municipal';

interface ProfileScreenProps {
  user: FirebaseUser | null;
  isFirebaseConfigured: boolean;
  householdName: string;
  onUpdateHouseholdName: (name: string) => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  soundEffectsEnabled?: boolean;
  onToggleSoundEffects?: () => void;
  selectedLanguage: IndianLanguageCode;
  onSelectLanguage: (lang: IndianLanguageCode) => void;
  onOpenOnboarding?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  user,
  isFirebaseConfigured,
  householdName = 'My Household',
  onUpdateHouseholdName,
  audioEnabled,
  onToggleAudio,
  soundEffectsEnabled = true,
  onToggleSoundEffects,
  selectedLanguage,
  onSelectLanguage,
  onOpenOnboarding,
}) => {
  const [isEditingHousehold, setIsEditingHousehold] = useState(false);
  const [householdInput, setHouseholdInput] = useState(householdName);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [testVoicePlaying, setTestVoicePlaying] = useState(false);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isKnowledgeReviewModalOpen, setIsKnowledgeReviewModalOpen] = useState(false);
  const [isMunicipalRegistryModalOpen, setIsMunicipalRegistryModalOpen] = useState(false);
  const [isMunicipalAdminModalOpen, setIsMunicipalAdminModalOpen] = useState(false);
  const [isWardOperationsOpen, setIsWardOperationsOpen] = useState(false);
  const [isCivicReportOpen, setIsCivicReportOpen] = useState(false);
  const [isCivicTrackerOpen, setIsCivicTrackerOpen] = useState(false);
  const [trackerInitialCreds, setTrackerInitialCreds] = useState<{ issueId: string; trackingToken: string } | null>(null);
  const [isMunicipalIssuesOpen, setIsMunicipalIssuesOpen] = useState(false);
  const [isMunicipalIntelligenceOpen, setIsMunicipalIntelligenceOpen] = useState(false);
  const [isPublicTransparencyOpen, setIsPublicTransparencyOpen] = useState(false);
  const [isEstablishmentModalOpen, setIsEstablishmentModalOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [isSuggestionModalOpen, setIsSuggestionModalOpen] = useState(false);
  const [collectionContext, setCollectionContext] = useState<WasteCollectionContext | null>(() => {
    return (localStorage.getItem('sortwise_collection_context') as WasteCollectionContext) || null;
  });
  const [isEditingContext, setIsEditingContext] = useState(false);
  const [municipalAccess, setMunicipalAccess] = useState<MunicipalAccessProfile | null>(null);

  const isOwnerAdmin = isPlatformOwnerEmail(user?.email);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setMunicipalAccess(null);
      return;
    }
    municipalApiClient
      .getMyMunicipalAccess(user)
      .then((profile) => {
        if (!cancelled) setMunicipalAccess(profile);
      })
      .catch(() => {
        if (!cancelled) setMunicipalAccess(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const hasVerifiedMunicipalPerm = (perm: MunicipalPermissionKey): boolean => {
    if (municipalAccess) {
      return municipalAccess.permissions.includes(perm);
    }
    return isOwnerAdmin;
  };

  const canAccessMunicipalPilot = Boolean(
    isOwnerAdmin || (municipalAccess && municipalAccess.isMunicipalStaff)
  );

  const handleLogin = async () => {
    setAuthError(null);
    setSyncNotice(null);
    setIsLoggingIn(true);
    try {
      const loggedInUser = await loginWithGoogle();
      if (!loggedInUser) {
        return;
      }

      try {
        const syncResult = await behaviorService.syncGuestActions(loggedInUser);
          if (syncResult.migratedCount > 0) {
            const count = syncResult.migratedCount;
            setSyncNotice(
              selectedLanguage === 'te'
                ? `${count} మునుపటి అతిథి పనులు మీ కుటుంబ ఖాతాకు సమకాలీకరించబడ్డాయి.`
                : selectedLanguage === 'hi'
                ? `${count} पिछले अतिथि कार्य आपके परिवार खाते में सिंक कर दिए गए हैं।`
                : `${count} guest sorting action${count > 1 ? 's' : ''} successfully synced to your household account.`
            );
          } else if (syncResult.skippedCount > 0 && syncResult.failedCount === 0) {
            const count = syncResult.skippedCount;
            setSyncNotice(
              selectedLanguage === 'te'
                ? `${count} పనులు ఇప్పటికే మీ కుటుంబ ఖాతాలో సమకాలీకరించబడి ఉన్నాయి.`
                : selectedLanguage === 'hi'
                ? `${count} कार्य पहले से ही आपके परिवार खाते में सुरक्षित रूप से सिंक हैं।`
                : `${count} sorting action${count > 1 ? 's were' : ' was'} already safely synced to your account.`
            );
          } else if (syncResult.failedCount > 0) {
            setSyncNotice(
              selectedLanguage === 'te'
                ? `కొన్ని అతిథి పనులను సింక్ చేయడంలో సమస్య ఏర్పడింది. అవి భద్రపరచబడ్డాయి.`
                : selectedLanguage === 'hi'
                ? `कुछ कार्यों को सिंक करने में समस्या आई। वे पुनः प्रयास के लिए सहेजे गए हैं।`
                : `Some actions could not be synced and were preserved in local storage for retry.`
            );
          }
      } catch (syncErr: any) {
        console.warn('Guest action migration notice:', syncErr);
      }

      if (audioEnabled && !voiceManager.isMuted()) {
        const confirmLangMap: Record<IndianLanguageCode, { text: string; langTag: string }> = {
          en: { text: 'Signed in successfully.', langTag: 'en-IN' },
          te: { text: 'సైన్ ఇన్ పూర్తయింది.', langTag: 'te-IN' },
          hi: { text: 'सफलतापूर्वक साइन इन हो गए हैं।', langTag: 'hi-IN' },
        };
        const confirmation = confirmLangMap[selectedLanguage] || confirmLangMap.en;
        voiceManager.speak({ text: confirmation.text, languageCode: confirmation.langTag });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setAuthError(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
      if (audioEnabled && !voiceManager.isMuted()) {
        const logoutLangMap: Record<IndianLanguageCode, { text: string; langTag: string }> = {
          en: { text: 'Signed out.', langTag: 'en-IN' },
          te: { text: 'సైన్ అవుట్ అయ్యారు.', langTag: 'te-IN' },
          hi: { text: 'साइन आउट हो गए हैं।', langTag: 'hi-IN' },
        };
        const logoutMsg = logoutLangMap[selectedLanguage] || logoutLangMap.en;
        voiceManager.speak({ text: logoutMsg.text, languageCode: logoutMsg.langTag });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveHousehold = (e: React.FormEvent) => {
    e.preventDefault();
    if (householdInput.trim()) {
      onUpdateHouseholdName(householdInput.trim());
      setIsEditingHousehold(false);
      voiceManager.playCue({ id: 'save', name: 'save', soundType: 'success' });
    }
  };

  const handleTestVoice = async () => {
    if (testVoicePlaying) {
      voiceManager.stopSpeaking();
      setTestVoicePlaying(false);
      return;
    }

    if (selectedLanguage === 'te' && !voiceManager.hasVoiceForLanguage('te')) {
      setVoiceNotice('ఈ పరికరంలో వాయిస్ ప్రస్తుతం అందుబాటులో లేదు.');
      voiceManager.playCue({ id: 'voice_unavail', name: 'unavail', soundType: 'alert', frequencyHz: 440 });
      return;
    }

    const testPhrases: Record<IndianLanguageCode, { text: string; langTag: string }> = {
      en: { text: 'Voice guidance is active for waste sorting.', langTag: 'en-IN' },
      te: { text: 'వ్యర్థాల వేర్పాటు వాయిస్ గైడెన్స్ పనిచేస్తోంది.', langTag: 'te-IN' },
      hi: { text: 'कचरा छंटाई के लिए आवाज़ सहायता सक्रिय है।', langTag: 'hi-IN' },
    };

    const phrase = testPhrases[selectedLanguage] || testPhrases.en;
    setTestVoicePlaying(true);
    await voiceManager.speak({
      text: phrase.text,
      languageCode: phrase.langTag,
      onEnd: () => setTestVoicePlaying(false),
      onError: () => setTestVoicePlaying(false),
    });
  };

  const handleLanguageChange = (langCode: IndianLanguageCode, bcp47: string) => {
    onSelectLanguage(langCode);
    setVoiceNotice(null);

    // If Telugu voice is not installed on device, do not silently fallback to English
    if (langCode === 'te' && !voiceManager.hasVoiceForLanguage('te')) {
      setVoiceNotice('ఈ పరికరంలో వాయిస్ ప్రస్తుతం అందుబాటులో లేదు.');
      voiceManager.playCue({ id: 'voice_unavail', name: 'unavail', soundType: 'alert', frequencyHz: 440 });
      return;
    }

    if (audioEnabled && !voiceManager.isMuted()) {
      const welcomeMessages: Record<IndianLanguageCode, string> = {
        en: 'Language set to English.',
        te: 'భాష తెలుగుగా మార్చబడింది.',
        hi: 'भाषा हिन्दी चुनी गई है।',
      };

      voiceManager.speak({
        text: welcomeMessages[langCode] || welcomeMessages.en,
        languageCode: bcp47,
      });
    }
  };

  return (
    <div className="space-y-5 pb-24">
      {/* Top Header */}
      <div className="px-1">
        <h1 className="text-lg font-bold text-white">Profile & Preferences</h1>
        <p className="text-xs text-slate-400">Account, household settings and accessibility preferences</p>
      </div>

      {/* Account / Authentication Card */}
      <div className="bg-slate-800/80 border border-slate-700/70 rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'User profile'}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-2xl object-cover ring-2 ring-emerald-500/40"
            />
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-slate-700 flex items-center justify-center text-slate-300">
              <User size={24} />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-white truncate">
              {user?.displayName || 'Household Member'}
            </div>
            <div className="text-xs text-slate-400 truncate">
              {user?.email || 'Operating in offline local mode'}
            </div>
          </div>
        </div>

        {authError && (
          <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/50 text-xs text-red-300 flex items-start gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {syncNotice && (
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/50 text-xs text-emerald-200 flex items-start gap-2">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-400" />
            <div className="flex-1 flex items-center justify-between">
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="text-emerald-400 hover:text-emerald-200 text-xs font-bold px-1"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {user ? (
          <Button
            variant="outline"
            size="md"
            fullWidth
            onClick={handleLogout}
            className="flex items-center justify-center gap-2 text-slate-300 hover:text-white"
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </Button>
        ) : (
          <Button
            variant="primary"
            size="md"
            fullWidth
            onClick={handleLogin}
            isLoading={isLoggingIn}
            className="flex items-center justify-center gap-2 font-bold"
          >
            <LogIn size={18} />
            <span>Sign In with Google</span>
          </Button>
        )}
      </div>

      {/* Household Settings */}
      <div className="bg-slate-800/50 border border-slate-700/60 rounded-3xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-slate-700/60 flex items-center justify-center text-emerald-400">
              <Users size={18} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Household Account</h2>
              <p className="text-xs text-slate-400">Your household sorting settings</p>
            </div>
          </div>
          {!isEditingHousehold && (
            <button
              type="button"
              onClick={() => setIsEditingHousehold(true)}
              className="text-xs text-emerald-400 font-medium py-1 px-2.5 rounded-lg hover:bg-slate-700/60"
            >
              Rename
            </button>
          )}
        </div>

        {isEditingHousehold ? (
          <form onSubmit={handleSaveHousehold} className="space-y-2 pt-1">
            <input
              type="text"
              value={householdInput}
              onChange={(e) => setHouseholdInput(e.target.value)}
              maxLength={100}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              placeholder="Household Name"
              autoFocus
            />
            <div className="flex items-center gap-2">
              <Button type="submit" variant="primary" size="sm">
                Save
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setHouseholdInput(householdName);
                  setIsEditingHousehold(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-200 font-medium">{householdName}</span>
            <span className="text-slate-400">Active</span>
          </div>
        )}

        <div className="pt-2 border-t border-slate-700/40 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-1.5">
            <Building2 size={14} className="text-slate-500" />
            <span>Household type:</span>
          </div>
          <span className="text-slate-400">Independent household</span>
        </div>
      </div>

      {/* Audio & Accessibility Preferences */}
      <div className="bg-slate-800/50 border border-slate-700/60 rounded-3xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <Volume2 size={18} className="text-emerald-400" />
          <span>Audio and accessibility preferences</span>
        </h2>

        {/* Spoken Voice Guidance Toggle */}
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-200">Listen to waste guidance</div>
            <div className="text-[11px] text-slate-400">Spoken guidance is optional and available to anyone while sorting or multitasking.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={audioEnabled}
            aria-label="Toggle spoken waste guidance"
            onClick={onToggleAudio}
            className={`w-12 h-7 rounded-full p-1 transition-colors relative min-h-[44px] flex items-center ${
              audioEnabled ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white block shadow-sm pointer-events-none" />
          </button>
        </div>

        {/* Sound Effects Toggle (Optional Cues) */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-700/40">
          <div>
            <div className="text-xs font-medium text-slate-200">Sound effects</div>
            <div className="text-[11px] text-slate-400">Subtle confirmation tones for camera and actions.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={soundEffectsEnabled}
            aria-label="Toggle sound effects"
            onClick={onToggleSoundEffects}
            className={`w-12 h-7 rounded-full p-1 transition-colors relative min-h-[44px] flex items-center ${
              soundEffectsEnabled ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white block shadow-sm pointer-events-none" />
          </button>
        </div>

        {/* Test Voice Guidance Button */}
        <div className="pt-2 border-t border-slate-700/40 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-200">Sample guidance readout</div>
            <div className="text-[11px] text-slate-400">Check device speech in selected language</div>
          </div>
          <button
            type="button"
            onClick={handleTestVoice}
            className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-emerald-600/50 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/40 active:scale-95 transition-all"
          >
            {testVoicePlaying ? 'Stop Test' : 'Test voice guidance'}
          </button>
        </div>

        {/* Indian Languages Selection (V1: English, Telugu, Hindi) */}
        <div className="space-y-1.5 pt-2 border-t border-slate-700/40">
          <label className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
            <Globe size={14} className="text-slate-400" />
            <span>Language</span>
          </label>
          <div className="grid grid-cols-3 gap-2 pt-1">
            {SUPPORTED_LANGUAGES.map((lang) => {
              const isSelected = selectedLanguage === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleLanguageChange(lang.code, lang.bcp47)}
                  className={`min-h-[48px] px-2.5 py-2 rounded-xl text-xs font-medium border text-center transition-all ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-950/50 text-emerald-300 font-semibold shadow-sm'
                      : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="truncate font-semibold">{lang.nativeLabel}</div>
                  <div className="text-[10px] opacity-75">{lang.label}</div>
                </button>
              );
            })}
          </div>

          {/* Localized Voice Notice for User */}
          {voiceNotice && (
            <div className="mt-2 p-3 rounded-xl bg-amber-950/40 border border-amber-800/50 text-xs text-amber-200 flex items-center justify-between">
              <span>{voiceNotice}</span>
              <button
                type="button"
                onClick={() => setVoiceNotice(null)}
                className="text-amber-400 text-xs ml-2 font-bold px-1"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      </div>

        {/* Cloud Sync Status */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-300">
              <ShieldCheck size={16} className={isFirebaseConfigured ? 'text-emerald-400' : 'text-amber-400'} />
              <span>Cloud Database: {isFirebaseConfigured ? 'Connected' : 'Standalone Foundation'}</span>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Cloud Firestore is active for verified logs and household sync under Solid Waste Management Rules, 2026.
          </p>
        </div>

        {/* Building Waste Collection Context Section */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 size={18} className="text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-xs font-bold text-white">
                  {selectedLanguage === 'te'
                    ? 'భవన వ్యర్థాల సేకరణ విధానం'
                    : selectedLanguage === 'hi'
                    ? 'भवन में कचरा संग्रहण व्यवस्था'
                    : 'Building Collection Arrangement'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {selectedLanguage === 'te'
                    ? 'ఆచరణాత్మక చిట్కాలను పొందడానికి మీ భవన సేకరణ పద్ధతి.'
                    : selectedLanguage === 'hi'
                    ? 'व्यावहारिक सुझावों के लिए आपके भवन में कचरा संग्रहण व्यवस्था।'
                    : 'How waste is collected at your building to adapt practical tips.'}
                </p>
              </div>
            </div>
          </div>

          {/* Current Selection Display */}
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 text-xs space-y-1.5">
            {collectionContext ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-emerald-300">
                    {COLLECTION_CONTEXT_OPTIONS.find((o) => o.id === collectionContext)?.label[selectedLanguage] ||
                      COLLECTION_CONTEXT_OPTIONS.find((o) => o.id === collectionContext)?.label.en ||
                      collectionContext}
                  </span>
                  <span className="text-[10px] text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-800/60 font-semibold">
                    Configured
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {COLLECTION_CONTEXT_OPTIONS.find((o) => o.id === collectionContext)?.description[selectedLanguage] ||
                    COLLECTION_CONTEXT_OPTIONS.find((o) => o.id === collectionContext)?.description.en}
                </p>
              </>
            ) : (
              <div className="text-slate-400 text-[11px]">
                {selectedLanguage === 'te'
                  ? 'కాన్ఫిగర్ చేయబడలేదు (ప్రామాణిక జాతీయ నిబంధనలు వర్తిస్తాయి).'
                  : selectedLanguage === 'hi'
                  ? 'कॉन्फ़िगर नहीं किया गया (मानक राष्ट्रीय नियम लागू)।'
                  : 'Not specified (standard national SWM 2026 guidelines applied).'}
              </div>
            )}
          </div>

          {/* Edit / Change Options */}
          {isEditingContext ? (
            <div className="space-y-2 pt-1">
              <div className="space-y-1.5">
                {COLLECTION_CONTEXT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      localStorage.setItem('sortwise_collection_context', opt.id);
                      setCollectionContext(opt.id);
                      setIsEditingContext(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border text-xs transition-all ${
                      collectionContext === opt.id
                        ? 'bg-emerald-950/70 border-emerald-500 text-white font-medium'
                        : 'bg-slate-950/40 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold">{opt.label[selectedLanguage] || opt.label.en}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {opt.description[selectedLanguage] || opt.description.en}
                    </div>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1">
                {collectionContext && (
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem('sortwise_collection_context');
                      setCollectionContext(null);
                      setIsEditingContext(false);
                    }}
                    className="text-xs text-rose-400 hover:text-rose-300 underline font-medium"
                  >
                    {selectedLanguage === 'te'
                      ? 'తీసివేయండి'
                      : selectedLanguage === 'hi'
                      ? 'हटाएं'
                      : 'Remove Arrangement'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditingContext(false)}
                  className="text-xs text-slate-400 hover:text-white ml-auto px-3 py-1 rounded-lg border border-slate-700"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                fullWidth
                onClick={() => setIsEditingContext(true)}
                className="text-xs font-semibold"
              >
                <span>
                  {collectionContext
                    ? selectedLanguage === 'te'
                      ? 'సేకరణ విధానం మార్చండి'
                      : selectedLanguage === 'hi'
                      ? 'व्यवस्था बदलें'
                      : 'Change Collection Arrangement'
                    : selectedLanguage === 'te'
                    ? 'సేకరణ విధానాన్ని ఎంచుకోండి'
                    : selectedLanguage === 'hi'
                    ? 'व्यवस्था चुनें'
                    : 'Choose Collection Arrangement'}
                </span>
              </Button>
              {collectionContext && (
                <button
                  type="button"
                  onClick={() => {
                    localStorage.removeItem('sortwise_collection_context');
                    setCollectionContext(null);
                  }}
                  title="Remove Arrangement"
                  className="px-3 rounded-xl border border-slate-700 bg-slate-800/80 text-slate-400 hover:text-rose-400 text-xs font-medium"
                >
                  Clear
                </button>
              )}
            </div>
          )}

          <p className="text-[10px] text-slate-500 leading-relaxed">
            {selectedLanguage === 'te'
              ? 'ఈ సమాచారం మీ బ్రౌజర్ స్థానిక నిల్వలో మాత్రమే ఉంటుంది. మీ స్థానం లేదా చిరునామా ట్రాక్ చేయబడదు.'
              : selectedLanguage === 'hi'
              ? 'यह जानकारी केवल आपके ब्राउज़र में सहेजी जाती है। आपका स्थान या पता कभी साझा नहीं किया जाता।'
              : 'Stored locally in browser storage. Never infers your location, building identity, or municipality.'}
          </p>
        </div>

        {/* First-Time Onboarding & Core Principles Revisit Section */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen size={18} className="text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-xs font-bold text-white">
                  {selectedLanguage === 'te'
                    ? 'యాప్ పరిచయం & ముఖ్య సూత్రాలు'
                    : selectedLanguage === 'hi'
                    ? 'ऐप परिचय और मुख्य सिद्धांत'
                    : 'First-Time Onboarding & App Guide'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {selectedLanguage === 'te'
                    ? '5 ముఖ్య సూత్రాలు, స్కాన్ పద్ధతులు మరియు భద్రతా పరిమితులను మళ్లీ చూడండి.'
                    : selectedLanguage === 'hi'
                    ? '5 मुख्य सिद्धांत, स्कैनिंग मूल बातें और सुरक्षा सीमाओं की समीक्षा करें।'
                    : 'Review the 5 core principles, scanning basics, and safe abstention limits.'}
                </p>
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            fullWidth
            onClick={() => onOpenOnboarding?.()}
            className="flex items-center justify-center gap-2 text-xs font-semibold"
          >
            <Sparkles size={14} className="text-emerald-400" />
            <span>
              {selectedLanguage === 'te'
                ? 'పరిచయ మార్గదర్శినిని మళ్లీ చూడండి'
                : selectedLanguage === 'hi'
                ? 'परिचय गाइड पुनः देखें'
                : 'Revisit Onboarding Guide'}
            </span>
          </Button>
        </div>

        {/* Suggest an Improvement / General Product Suggestions Section */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquarePlus size={18} className="text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-xs font-bold text-white">
                  {selectedLanguage === 'te'
                    ? 'మెరుగుదల సూచనను పంపండి'
                    : selectedLanguage === 'hi'
                    ? 'सुझाव या सुधार भेजें'
                    : 'Suggest an Improvement'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {selectedLanguage === 'te'
                    ? 'తప్పిపోయిన వస్తువులు, అస్పష్టమైన సూచనలు లేదా కొత్త ఫీచర్ల గురించి మీ ఆలోచనలు.'
                    : selectedLanguage === 'hi'
                    ? 'छूटी हुई वस्तुओं, अस्पष्ट निर्देशों या नए फीचर सुझावों को साझा करें।'
                    : 'Report missing items, unclear instructions, or suggest new features.'}
                </p>
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            fullWidth
            onClick={() => setIsSuggestionModalOpen(true)}
            className="flex items-center justify-center gap-2 text-xs font-semibold"
          >
            <MessageSquarePlus size={14} className="text-emerald-400" />
            <span>
              {selectedLanguage === 'te'
                ? 'సూచనను నమోదు చేయండి'
                : selectedLanguage === 'hi'
                ? 'सुझाव दर्ज करें'
                : 'Submit a Suggestion'}
            </span>
          </Button>
        </div>

        {/* Civic Waste Issue Reporting & Tracking Section (Citizen Pilot Feature) */}
        <div className="rounded-2xl bg-slate-900 border border-emerald-900/50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-emerald-400 shrink-0" />
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-xs font-bold text-white">
                    {selectedLanguage === 'te'
                      ? 'పౌర వ్యర్థాల సమస్య నివేదిక & ట్రాకింగ్'
                      : selectedLanguage === 'hi'
                      ? 'नागरिक कचरा समस्या रिपोर्ट और ट्रैकिंग'
                      : 'Civic Waste Issue Reporting & Tracking'}
                  </h3>
                  <span className="text-[9px] font-semibold bg-amber-950/80 text-amber-300 border border-amber-800/60 px-1.5 py-0.5 rounded">
                    Civic Pilot Demo
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {selectedLanguage === 'te'
                    ? 'తప్పిపోయిన సేకరణ, చెత్త కుప్పలు లేదా వేర్పాటు సమస్యలను నివేదించి స్థితిని ట్రాక్ చేయండి.'
                    : selectedLanguage === 'hi'
                    ? 'छूटे हुए संग्रहण, अवैध डंपिंग या छंटाई समस्याओं की रिपोर्ट करें और स्थिति ट्रैक करें।'
                    : 'Report missed waste collection, illegal dumping, or SWM gaps and track resolution status anonymously.'}
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              fullWidth
              onClick={() => setIsCivicReportOpen(true)}
              className="flex items-center justify-center gap-1.5 text-xs font-bold"
            >
              <FileText size={14} />
              <span>
                {selectedLanguage === 'te'
                  ? 'వ్యర్థాల సమస్యను నివేదించండి'
                  : selectedLanguage === 'hi'
                  ? 'कचरा समस्या रिपोर्ट करें'
                  : 'Report a Civic Waste Issue'}
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              fullWidth
              onClick={() => {
                setTrackerInitialCreds(null);
                setIsCivicTrackerOpen(true);
              }}
              className="flex items-center justify-center gap-1.5 text-xs font-semibold border-cyan-800/60 text-cyan-300 hover:bg-cyan-950/40"
            >
              <Search size={14} className="text-cyan-400" />
              <span>
                {selectedLanguage === 'te'
                  ? 'నివేదించిన సమస్యను ట్రాక్ చేయండి'
                  : selectedLanguage === 'hi'
                  ? 'रिपोर्ट की स्थिति ट्रैक करें'
                  : 'Track Reported Issue'}
              </span>
            </Button>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            fullWidth
            onClick={() => setIsPublicTransparencyOpen(true)}
            className="flex items-center justify-center gap-1.5 text-xs font-semibold border-emerald-800/60 text-emerald-300 hover:bg-emerald-950/40"
          >
            <Eye size={14} className="text-emerald-400" />
            <span>
              {selectedLanguage === 'te'
                ? 'పబ్లిక్ వ్యర్థ పారదర్శకత డ్యాష్‌బోర్డ్'
                : selectedLanguage === 'hi'
                ? 'सार्वजनिक कचरा पारदर्शिता डैशबोर्ड'
                : 'View Public Waste Transparency Dashboard'}
            </span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            fullWidth
            onClick={() => setIsEstablishmentModalOpen(true)}
            className="flex items-center justify-center gap-1.5 text-xs font-semibold border-indigo-800/60 text-indigo-300 hover:bg-indigo-950/40"
          >
            <Building2 size={14} className="text-indigo-400" />
            <span>
              {selectedLanguage === 'te'
                ? 'వ్యాపారాలు & బల్క్ వ్యర్థాల పోర్టల్'
                : selectedLanguage === 'hi'
                ? 'व्यापार व थोक कचरा पोर्टल (SWM 2026)'
                : 'Business & Bulk Waste Generator Portal'}
            </span>
          </Button>
        </div>

        {/* Privacy & Camera Data Transparency Section */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield size={18} className="text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-xs font-bold text-white">
                  {selectedLanguage === 'te'
                    ? 'గోప్యత & కెమెరా డేటా పారదర్శకత'
                    : selectedLanguage === 'hi'
                    ? 'गोपनीयता और कैमरा डेटा पारदर्शिता'
                    : 'Privacy & Camera Data Transparency'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {selectedLanguage === 'te'
                    ? 'చిత్రాలు, టెలిమెట్రీ మరియు వ్యర్థాల రికార్డులు ఎలా ప్రాసెస్ చేయబడతాయో తెలుసుకోండి.'
                    : selectedLanguage === 'hi'
                    ? 'छवियां, टेलीमेट्री और छंटाई रिकॉर्ड कैसे संसाधित होते हैं, जानें।'
                    : 'How images, telemetry, and sorting records are processed under SWM 2026.'}
                </p>
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            fullWidth
            onClick={() => setIsPrivacyModalOpen(true)}
            className="flex items-center justify-center gap-2 text-xs font-semibold"
          >
            <Shield size={14} className="text-emerald-400" />
            <span>
              {selectedLanguage === 'te'
                ? 'గోప్యతా & కెమెరా నోటీసు చూడండి'
                : selectedLanguage === 'hi'
                ? 'गोपनीयता और कैमरा सूचना देखें'
                : 'View Privacy & Camera Notice'}
            </span>
          </Button>
        </div>

        {/* Product Owner & Verified Municipal Staff Access Panel */}
        {(isOwnerAdmin || canAccessMunicipalPilot) && (
          <div className="rounded-2xl bg-emerald-950/30 border border-emerald-800/50 p-4 space-y-4">
            {/* A. Product Analytics (Platform Owner Exclusive) */}
            {isOwnerAdmin && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BarChart3 size={18} className="text-emerald-400" />
                    <div>
                      <h3 className="text-xs font-bold text-white">A. Product Owner Analytics</h3>
                      <p className="text-[11px] text-slate-400">App engagement, workflow funnels, AI quality & suggestions</p>
                    </div>
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  fullWidth
                  onClick={() => setIsAdminModalOpen(true)}
                  className="flex items-center justify-center gap-2 font-bold"
                >
                  <BarChart3 size={16} />
                  <span>Open Owner Analytics Dashboard</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  fullWidth
                  onClick={() => setIsKnowledgeReviewModalOpen(true)}
                  className="flex items-center justify-center gap-2 font-bold border-emerald-700/60 text-emerald-300 hover:bg-emerald-950/40"
                >
                  <ShieldCheck size={16} className="text-emerald-400" />
                  <span>Open Knowledge Review & Suggestion Promotion Dashboard</span>
                </Button>
              </div>
            )}

            {/* B. Municipal Intelligence & Dewas Pilot (Role-Scoped via Server Permissions) */}
            {canAccessMunicipalPilot && (
              <div className={`${isOwnerAdmin ? 'pt-3 border-t border-emerald-800/40' : ''} space-y-2.5`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp size={18} className="text-teal-400" />
                    <div>
                      <h3 className="text-xs font-bold text-white">B. Municipal Intelligence & Dewas Pilot</h3>
                      <p className="text-[11px] text-slate-400">Ward intelligence, field inspections, civic issues & official registries</p>
                    </div>
                  </div>
                  {municipalAccess && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-teal-950 text-teal-300 border border-teal-700/60 shrink-0">
                      {MUNICIPAL_ROLE_LABELS[municipalAccess.role]?.label || municipalAccess.role}
                    </span>
                  )}
                </div>
                {hasVerifiedMunicipalPerm('MUNICIPAL_INTELLIGENCE_VIEW') && (
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    onClick={() => setIsMunicipalIntelligenceOpen(true)}
                    className="flex items-center justify-center gap-2 font-bold bg-teal-600 hover:bg-teal-500 text-white"
                  >
                    <TrendingUp size={16} />
                    <span>Open Dewas Municipal Waste Intelligence Dashboard (Pilot)</span>
                  </Button>
                )}
                {(hasVerifiedMunicipalPerm('MUNICIPAL_DATASETS_MANAGE') || hasVerifiedMunicipalPerm('MUNICIPAL_REPORTS_REVIEW')) && (
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    onClick={() => setIsMunicipalRegistryModalOpen(true)}
                    className="flex items-center justify-center gap-2 font-bold border-emerald-700/60 text-emerald-300 hover:bg-emerald-950/40"
                  >
                    <Building2 size={16} className="text-emerald-400" />
                    <span>Open Dewas Municipal Data Registry (Pilot)</span>
                  </Button>
                )}
                {(hasVerifiedMunicipalPerm('WARD_MASTER_MANAGE') || hasVerifiedMunicipalPerm('WARD_ASSIGNED_ACCESS_ONLY')) && (
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    onClick={() => setIsMunicipalAdminModalOpen(true)}
                    className="flex items-center justify-center gap-2 font-bold border-teal-700/60 text-teal-300 hover:bg-teal-950/40"
                  >
                    <Layers size={16} className="text-teal-400" />
                    <span>Open Dewas Municipal Administration & Ward Master (Pilot)</span>
                  </Button>
                )}
                {(hasVerifiedMunicipalPerm('WARD_OPERATIONS_VIEW') || hasVerifiedMunicipalPerm('FIELD_INSPECTION_RECORD')) && (
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    onClick={() => setIsWardOperationsOpen(true)}
                    className="flex items-center justify-center gap-2 font-bold border-cyan-700/60 text-cyan-300 hover:bg-cyan-950/40"
                  >
                    <ClipboardCheck size={16} className="text-cyan-400" />
                    <span>Open Dewas Ward Operations & Field Inspections (Pilot)</span>
                  </Button>
                )}
                {hasVerifiedMunicipalPerm('WARD_ISSUES_REVIEW') && (
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    onClick={() => setIsMunicipalIssuesOpen(true)}
                    className="flex items-center justify-center gap-2 font-bold border-indigo-700/60 text-indigo-300 hover:bg-indigo-950/40"
                  >
                    <FileText size={16} className="text-indigo-400" />
                    <span>Open Dewas Civic Waste Issues Management (Pilot)</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Admin Analytics Modal */}
        {isAdminModalOpen && (
          <AdminAnalyticsModal
            user={user}
            onClose={() => setIsAdminModalOpen(false)}
            onOpenMunicipalIntelligence={() => {
              setIsAdminModalOpen(false);
              setIsMunicipalIntelligenceOpen(true);
            }}
          />
        )}

        {/* Admin Knowledge Review Modal */}
        {isKnowledgeReviewModalOpen && (
          <AdminKnowledgeReviewModal user={user} onClose={() => setIsKnowledgeReviewModalOpen(false)} />
        )}

        {/* Dewas Municipal Data Registry Modal */}
        {isMunicipalRegistryModalOpen && (
          <MunicipalDataRegistryModal
            user={user}
            onClose={() => setIsMunicipalRegistryModalOpen(false)}
            onOpenIntelligence={() => {
              setIsMunicipalRegistryModalOpen(false);
              setIsMunicipalIntelligenceOpen(true);
            }}
            onOpenAdministration={() => {
              setIsMunicipalRegistryModalOpen(false);
              setIsMunicipalAdminModalOpen(true);
            }}
            onOpenWardOperations={() => {
              setIsMunicipalRegistryModalOpen(false);
              setIsWardOperationsOpen(true);
            }}
            onOpenCivicIssues={() => {
              setIsMunicipalRegistryModalOpen(false);
              setIsMunicipalIssuesOpen(true);
            }}
          />
        )}

        {/* Dewas Municipal Administration & Ward Master Modal */}
        {isMunicipalAdminModalOpen && (
          <MunicipalAdminModal
            user={user}
            onClose={() => setIsMunicipalAdminModalOpen(false)}
            onOpenIntelligence={() => {
              setIsMunicipalAdminModalOpen(false);
              setIsMunicipalIntelligenceOpen(true);
            }}
            onOpenDataRegistry={() => {
              setIsMunicipalAdminModalOpen(false);
              setIsMunicipalRegistryModalOpen(true);
            }}
            onOpenWardOperations={() => {
              setIsMunicipalAdminModalOpen(false);
              setIsWardOperationsOpen(true);
            }}
            onOpenCivicIssues={() => {
              setIsMunicipalAdminModalOpen(false);
              setIsMunicipalIssuesOpen(true);
            }}
          />
        )}

        {/* Dewas Ward Operations & Field Inspection Dashboard Modal */}
        {isWardOperationsOpen && (
          <WardOperationsDashboard
            user={user}
            onClose={() => setIsWardOperationsOpen(false)}
            onOpenIntelligence={() => {
              setIsWardOperationsOpen(false);
              setIsMunicipalIntelligenceOpen(true);
            }}
            onOpenDataRegistry={() => {
              setIsWardOperationsOpen(false);
              setIsMunicipalRegistryModalOpen(true);
            }}
            onOpenAdministration={() => {
              setIsWardOperationsOpen(false);
              setIsMunicipalAdminModalOpen(true);
            }}
            onOpenCivicIssues={() => {
              setIsWardOperationsOpen(false);
              setIsMunicipalIssuesOpen(true);
            }}
          />
        )}

        {/* Citizen Civic Waste Issue Reporting Modal (Stage 3D) */}
        {isCivicReportOpen && (
          <CivicIssueReportModal
            user={user}
            onClose={() => setIsCivicReportOpen(false)}
            onOpenTracker={(issueId: string, trackingToken: string) => {
              setIsCivicReportOpen(false);
              setTrackerInitialCreds({ issueId, trackingToken });
              setIsCivicTrackerOpen(true);
            }}
          />
        )}

        {/* Citizen Civic Waste Issue Tracking Modal (Stage 3D) */}
        {isCivicTrackerOpen && (
          <CivicIssueTrackerModal
            initialIssueId={trackerInitialCreds?.issueId}
            initialTrackingToken={trackerInitialCreds?.trackingToken}
            onClose={() => {
              setIsCivicTrackerOpen(false);
              setTrackerInitialCreds(null);
            }}
            onOpenReportModal={() => {
              setIsCivicTrackerOpen(false);
              setIsCivicReportOpen(true);
            }}
          />
        )}

        {/* Dewas Municipal Civic Waste Issues Management Dashboard (Stage 3D) */}
        {isMunicipalIssuesOpen && (
          <DewasIssuesManagementDashboard
            user={user}
            onClose={() => setIsMunicipalIssuesOpen(false)}
            onOpenIntelligence={() => {
              setIsMunicipalIssuesOpen(false);
              setIsMunicipalIntelligenceOpen(true);
            }}
            onOpenDataRegistry={() => {
              setIsMunicipalIssuesOpen(false);
              setIsMunicipalRegistryModalOpen(true);
            }}
            onOpenOperations={() => {
              setIsMunicipalIssuesOpen(false);
              setIsWardOperationsOpen(true);
            }}
            onOpenAdministration={() => {
              setIsMunicipalIssuesOpen(false);
              setIsMunicipalAdminModalOpen(true);
            }}
          />
        )}

        {/* Dewas Municipal Waste Intelligence Dashboard (Stage 3E) */}
        {isMunicipalIntelligenceOpen && (
          <DewasIntelligenceDashboard
            user={user}
            onClose={() => setIsMunicipalIntelligenceOpen(false)}
            onOpenProductAnalytics={() => {
              setIsMunicipalIntelligenceOpen(false);
              setIsAdminModalOpen(true);
            }}
            onOpenDataRegistry={() => {
              setIsMunicipalIntelligenceOpen(false);
              setIsMunicipalRegistryModalOpen(true);
            }}
            onOpenAdministration={() => {
              setIsMunicipalIntelligenceOpen(false);
              setIsMunicipalAdminModalOpen(true);
            }}
            onOpenOperations={() => {
              setIsMunicipalIntelligenceOpen(false);
              setIsWardOperationsOpen(true);
            }}
            onOpenCivicIssues={() => {
              setIsMunicipalIntelligenceOpen(false);
              setIsMunicipalIssuesOpen(true);
            }}
          />
        )}

        {/* Public Transparency Dashboard Modal (Stage 3E Citizen-Safe View) */}
        {isPublicTransparencyOpen && (
          <PublicTransparencyDashboardModal
            onClose={() => setIsPublicTransparencyOpen(false)}
            onOpenReportModal={() => {
              setIsPublicTransparencyOpen(false);
              setIsCivicReportOpen(true);
            }}
            onOpenTrackerModal={() => {
              setIsPublicTransparencyOpen(false);
              setTrackerInitialCreds(null);
              setIsCivicTrackerOpen(true);
            }}
          />
        )}

        {/* Privacy Notice Modal */}
        {isPrivacyModalOpen && (
          <PrivacyNoticeModal
            onClose={() => setIsPrivacyModalOpen(false)}
            language={selectedLanguage}
            onLanguageChange={onSelectLanguage}
          />
        )}

        {/* Product Suggestion Modal */}
        {isSuggestionModalOpen && (
          <ProductSuggestionModal
            isOpen={isSuggestionModalOpen}
            onClose={() => setIsSuggestionModalOpen(false)}
            language={selectedLanguage}
            onLanguageChange={onSelectLanguage}
          />
        )}

        {/* Business & Establishment Workspace Modal */}
        {isEstablishmentModalOpen && (
          <EstablishmentWorkspaceModal
            isOpen={isEstablishmentModalOpen}
            onClose={() => setIsEstablishmentModalOpen(false)}
            user={user}
            accessProfile={municipalAccess}
          />
        )}
      </div>
    );
  };
