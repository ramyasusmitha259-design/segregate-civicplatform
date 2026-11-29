/**
 * First-Time Onboarding & Optional Sign-In Guidance Modal.
 *
 * Provides a short, skippable introduction for first-time users explaining:
 * 1. The 5 Core Principles: Scan, Understand, Act Safely, Learn, Know the Limits.
 * 2. Optional, skippable building waste collection arrangement question.
 * 3. Transparent choice between Guest Mode (no account needed, local-only) and
 *    Google Sign-In (syncing sorting actions across sessions/devices).
 *
 * Fully localized in English, Telugu, and Hindi.
 */

import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ShieldCheck,
  Building2,
  LogIn,
  ArrowRight,
  ArrowLeft,
  X,
  Globe,
  Sparkles,
  HelpCircle,
  AlertTriangle,
  RotateCcw,
  BookOpen,
} from 'lucide-react';
import { IndianLanguageCode } from '../../core/types/language';
import { WasteCollectionContext, COLLECTION_CONTEXT_OPTIONS } from '../../core/types/household';
import { telemetryService } from '../../core/services/TelemetryService';
import { loginWithGoogle } from '../../lib/firebase/auth';
import { behaviorService } from '../../core/services/BehaviorService';
import { Button } from '../../ui/components/Button';
import { User as FirebaseUser } from 'firebase/auth';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: (mode: 'guest' | 'authenticated') => void;
  language: IndianLanguageCode;
  onLanguageChange: (lang: IndianLanguageCode) => void;
  isRevisit?: boolean;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  language,
  onLanguageChange,
  isRevisit = false,
}) => {
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [selectedContext, setSelectedContext] = useState<WasteCollectionContext | null>(() => {
    return (localStorage.getItem('sortwise_collection_context') as WasteCollectionContext) || null;
  });
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  if (!isOpen) return null;

  const t = {
    en: {
      skip: 'Skip Introduction',
      stepIndicator: (step: number) => `Step ${step} of 3`,
      step1Title: 'How Segregate Works',
      step1Subtitle: '5 essential principles for effective household waste segregation under National Rules 2026.',
      principles: [
        {
          num: '1',
          title: 'Scan or Search',
          desc: 'Capture a photo of the item with your camera or search the built-in waste guide.',
        },
        {
          num: '2',
          title: 'Understand the Stream',
          desc: 'See the designated national stream (Wet, Dry, Sanitary, or Special-Care) and practical prep instructions.',
        },
        {
          num: '3',
          title: 'Act Safely — Never Guess',
          desc: 'If an item is uncertain, answer a quick clarification or follow safe-abstention steps rather than guessing.',
        },
        {
          num: '4',
          title: 'Learn & Track Habits',
          desc: 'Claim sorting actions to review your household progress and build consistent sorting habits.',
        },
        {
          num: '5',
          title: 'Know the Limits',
          desc: 'Segregate provides authoritative national guidance, but cannot guarantee that your local collector accepts an item or that it will be recycled.',
        },
      ],
      step2Title: 'Building Collection Context',
      step2Subtitle: 'Optional: How is waste collected at your residence or building?',
      step2PrivacyNotice:
        'This information is stored only in this device\'s browser storage to tailor practical tips. It is never used to infer your exact location or building identity. You can change or remove it anytime from Profile.',
      skipContextBtn: 'Skip this question',
      saveContextBtn: 'Continue',
      step3Title: 'Choose How to Use Segregate',
      step3Subtitle: 'You do not need to create an account to start scanning.',
      guestCardTitle: 'Continue as Guest',
      guestCardDesc:
        'Scan immediately with zero sign-up. Sorting claims are stored strictly on this device. Clear browser data anytime to delete.',
      guestCardAction: 'Start Scanning as Guest',
      authCardTitle: 'Sign in with Google',
      authCardDesc:
        'Sync your claimed sorting actions across sessions and devices. Any actions you took as a guest on this device will be securely migrated to your account.',
      authCardAction: 'Sign in with Google',
      authCardDisclaimer:
        'Truthful guarantee: Photos are never stored or backed up to the cloud. Independent collector verification is not claimed.',
      nextBtn: 'Next',
      backBtn: 'Back',
      closeBtn: 'Close Guide',
    },
    te: {
      skip: 'పరిచయాన్ని దాటవేయండి',
      stepIndicator: (step: number) => `దశ ${step} / 3`,
      step1Title: 'సెగ్రిగేట్ ఎలా పనిచేస్తుంది',
      step1Subtitle: 'జాతీయ నిబంధనలు 2026 ప్రకారం గృహ వ్యర్థాల వేర్పాటు కోసం 5 ముఖ్య సూత్రాలు.',
      principles: [
        {
          num: '1',
          title: 'స్కాన్ లేదా వెతకండి',
          desc: 'కెమెరాతో వస్తువు ఫోటో తీయండి లేదా గైడ్‌లో పేరును వెతకండి.',
        },
        {
          num: '2',
          title: 'వర్గాన్ని అర్థం చేసుకోండి',
          desc: 'జాతీయ వ్యర్థ వర్గం (తడి, పొడి, శానిటరీ, ప్రత్యేక శ్రద్ధ) మరియు తయారీ సూచనలను చూడండి.',
        },
        {
          num: '3',
          title: 'సురక్షితంగా వ్యవహరించండి',
          desc: 'సందేహం ఉంటే ఊహించకుండా స్పష్టత ప్రశ్నలకు సమాధానం ఇవ్వండి లేదా నిరాకరణ సూచనలను పాటించండి.',
        },
        {
          num: '4',
          title: 'నేర్చుకోండి & ట్రాక్ చేయండి',
          desc: 'మీ వేర్పాటు పనులను నమోదు చేసుకుని కుటుంబ పురోగతిని సమీక్షించండి.',
        },
        {
          num: '5',
          title: 'పరిమితులను తెలుసుకోండి',
          desc: 'సెగ్రిగేట్ జాతీయ మార్గదర్శకాలను అందిస్తుంది, కానీ స్థానిక కలెక్టర్ స్వీకరిస్తారని లేదా రీసైకిల్ అవుతుందని హామీ ఇవ్వదు.',
        },
      ],
      step2Title: 'భవన సేకరణ విధానం',
      step2Subtitle: 'ఐచ్ఛికం: మీ నివాసం లేదా భవనంలో వ్యర్థాలను ఎలా సేకరిస్తారు?',
      step2PrivacyNotice:
        'ఈ సమాచారం చిట్కాలను అనుకూలీకరించడానికి మీ బ్రౌజర్‌లో మాత్రమే భద్రపరచబడుతుంది. లొకేషన్ ట్రాక్ చేయబడదు. ప్రొఫైల్ నుండి ఎప్పుడైనా మార్చవచ్చు.',
      skipContextBtn: 'ఈ ప్రశ్నను దాటవేయండి',
      saveContextBtn: 'కొనసాగించండి',
      step3Title: 'సెగ్రిగేట్ ఎలా ఉపయోగించాలనుకుంటున్నారు?',
      step3Subtitle: 'స్కాన్ చేయడానికి ఎటువంటి ఖాతా లేదా సైన్-ఇన్ అవసరం లేదు.',
      guestCardTitle: 'అతిథిగా కొనసాగండి',
      guestCardDesc:
        'లాగిన్ లేకుండా వెంటనే స్కాన్ చేయండి. వివరాలు మీ పరికరంలో మాత్రమే ఉంటాయి.',
      guestCardAction: 'అతిథిగా స్కాన్ ప్రారంభించండి',
      authCardTitle: 'గూగుల్‌తో సైన్-ఇన్ చేయండి',
      authCardDesc:
        'మీ వేర్పాటు రికార్డులను సెషన్లలో సురక్షితంగా సింక్ చేయండి. పెండింగ్ అతిథి పనులు మీ ఖాతాకు బదిలీ అవుతాయి.',
      authCardAction: 'గూగుల్‌తో సైన్-ఇన్',
      authCardDisclaimer:
        'ఫోటోలు క్లౌడ్‌లో సేవ్ కావు. కలెక్టర్ తనిఖీని తప్పుగా క్లెయిమ్ చేయము.',
      nextBtn: 'తరువాత',
      backBtn: 'వెనుకకు',
      closeBtn: 'మూసివేయండి',
    },
    hi: {
      skip: 'परिचय छोड़ें',
      stepIndicator: (step: number) => `चरण ${step} / 3`,
      step1Title: 'सेग्रिगेट कैसे काम करता है',
      step1Subtitle: 'राष्ट्रीय नियम 2026 के तहत घरेलू कचरा पृथक्करण के 5 महत्वपूर्ण सिद्धांत।',
      principles: [
        {
          num: '1',
          title: 'स्कैन करें या खोजें',
          desc: 'कैमरे से वस्तु की तस्वीर लें या गाइड में उसका नाम खोजें।',
        },
        {
          num: '2',
          title: 'श्रेणी को समझें',
          desc: 'राष्ट्रीय कचरा श्रेणी (गीला, सूखा, सैनिटरी, विशेष देखभाल) और तैयारी निर्देश देखें।',
        },
        {
          num: '3',
          title: 'सुरक्षित रहें — अनुमान न लगाएं',
          desc: 'संदेह होने पर अनुमान लगाने के बजाय स्पष्टीकरण या सुरक्षित पृथक्करण निर्देशों का पालन करें।',
        },
        {
          num: '4',
          title: 'सीखें और प्रगति देखें',
          desc: 'छंटाई कार्यों को दर्ज करें और अपनी घरेलू प्रगति की समीक्षा करें।',
        },
        {
          num: '5',
          title: 'सीमाएं जानें',
          desc: 'सेग्रिगेट राष्ट्रीय दिशानिर्देश प्रदान करता है, लेकिन कचरा उठाने वाले द्वारा स्वीकार किए जाने या रीसायकल होने की गारंटी नहीं देता है।',
        },
      ],
      step2Title: 'भवन में कचरा संग्रहण व्यवस्था',
      step2Subtitle: 'वैकल्पिक: आपके भवन या घर में कचरा कैसे एकत्र किया जाता है?',
      step2PrivacyNotice:
        'यह जानकारी केवल सुझावों को अनुकूलित करने के लिए आपके ब्राउज़र में सहेजी जाती है। स्थान ट्रैक नहीं किया जाता। इसे प्रोफ़ाइल से कभी भी हटाया जा सकता है।',
      skipContextBtn: 'यह प्रश्न छोड़ें',
      saveContextBtn: 'जारी रखें',
      step3Title: 'उपयोग का तरीका चुनें',
      step3Subtitle: 'स्कैन करने के लिए खाता बनाना या साइन-इन करना आवश्यक नहीं है।',
      guestCardTitle: 'अतिथि के रूप में जारी रखें',
      guestCardDesc:
        'बिना किसी साइन-अप के तुरंत स्कैन करें। रिकॉर्ड केवल आपके इस डिवाइस पर सुरक्षित रहते हैं।',
      guestCardAction: 'अतिथि के रूप में स्कैन शुरू करें',
      authCardTitle: 'गूगल से साइन-इन करें',
      authCardDesc:
        'विभिन्न सत्रों में अपने कार्यों को सुरक्षित सिंक करें। आपके पुराने अतिथि कार्य खाते में स्थानांतरित हो जाएंगे।',
      authCardAction: 'गूगल से साइन इन करें',
      authCardDisclaimer:
        'तस्वीरें कभी क्लाउड पर सहेजी नहीं जातीं। आधिकारिक सत्यापन का झूठा दावा नहीं किया जाता।',
      nextBtn: 'आगे',
      backBtn: 'पीछे',
      closeBtn: 'बंद करें',
    },
  }[language];

  const handleSkip = () => {
    localStorage.setItem('sortwise_onboarding_completed', 'true');
    telemetryService.track('onboarding_skipped', {
      onboardingStep: currentStep,
      language,
    });
    onComplete('guest');
    onClose();
  };

  const handleSaveContext = () => {
    if (selectedContext) {
      localStorage.setItem('sortwise_collection_context', selectedContext);
      telemetryService.track('household_context_selected', {
        collectionContext: selectedContext,
        language,
      });
    }
    setCurrentStep(3);
    telemetryService.track('sign_in_prompt_shown', {
      onboardingStep: 3,
      language,
    });
  };

  const handleSkipContext = () => {
    telemetryService.track('household_context_skipped', {
      onboardingStep: 2,
      language,
    });
    setCurrentStep(3);
    telemetryService.track('sign_in_prompt_shown', {
      onboardingStep: 3,
      language,
    });
  };

  const handleContinueAsGuest = () => {
    localStorage.setItem('sortwise_onboarding_completed', 'true');
    telemetryService.track('onboarding_completed', {
      onboardingStep: 3,
      authProvider: 'guest',
      collectionContext: selectedContext || undefined,
      language,
    });
    telemetryService.track('guest_scan_started_after_onboarding', {
      language,
    });
    onComplete('guest');
    onClose();
  };

  const handleSignInGoogle = async () => {
    setIsSigningIn(true);
    setSignInError(null);
    telemetryService.track('sign_in_started', {
      onboardingStep: 3,
      authProvider: 'google',
      language,
    });

    try {
      const user = await loginWithGoogle();
      if (!user) {
        return;
      }
      try {
        await behaviorService.syncGuestActions(user);
      } catch (syncErr) {
        console.warn('Post-onboarding guest sync note:', syncErr);
      }
      localStorage.setItem('sortwise_onboarding_completed', 'true');
      telemetryService.track('onboarding_completed', {
        onboardingStep: 3,
        authProvider: 'google',
        collectionContext: selectedContext || undefined,
        language,
      });
      onComplete('authenticated');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed';
      setSignInError(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200"
    >
      <div className="w-full max-w-md bg-slate-900 border border-slate-700/80 rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header Bar */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-800/40">
              {t.stepIndicator(currentStep)}
            </span>
            {isRevisit && (
              <span className="text-[10px] text-slate-400 font-medium">(Revisit)</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Language Selector */}
            <div className="flex items-center gap-1 bg-slate-800/80 p-0.5 rounded-lg border border-slate-700">
              {(['en', 'te', 'hi'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onLanguageChange(code)}
                  className={`px-1.5 py-0.5 text-[10px] rounded font-semibold transition-all ${
                    language === code
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {code === 'en' ? 'EN' : code === 'te' ? 'తె' : 'हिं'}
                </button>
              ))}
            </div>

            {/* Close / Skip Button */}
            {isRevisit ? (
              <button
                type="button"
                onClick={onClose}
                aria-label={t.closeBtn}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSkip}
                className="text-xs text-slate-400 hover:text-slate-200 font-medium px-2 py-1 rounded-lg hover:bg-slate-800"
              >
                {t.skip}
              </button>
            )}
          </div>
        </div>

        {/* STEP 1: 5 Core Principles */}
        {currentStep === 1 && (
          <div className="space-y-4">
            <div>
              <h2 id="onboarding-modal-title" className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
                <Sparkles size={18} className="text-emerald-400" />
                <span>{t.step1Title}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {t.step1Subtitle}
              </p>
            </div>

            <div className="space-y-2">
              {t.principles.map((item) => (
                <div
                  key={item.num}
                  className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-3 flex items-start gap-3"
                >
                  <div className="w-6 h-6 rounded-lg bg-emerald-950 border border-emerald-600/40 text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    {item.num}
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-white">{item.title}</h3>
                    <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 flex items-center justify-end">
              <Button
                variant="primary"
                size="md"
                fullWidth
                onClick={() => {
                  setCurrentStep(2);
                }}
                className="flex items-center justify-center gap-2 font-bold min-h-[46px]"
              >
                <span>{t.nextBtn}</span>
                <ArrowRight size={16} />
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: Optional Building Collection Context */}
        {currentStep === 2 && (
          <div className="space-y-4">
            <div>
              <h2 id="onboarding-modal-title" className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
                <Building2 size={18} className="text-emerald-400" />
                <span>{t.step2Title}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {t.step2Subtitle}
              </p>
            </div>

            {/* Collection Arrangement Options */}
            <div className="space-y-2">
              {COLLECTION_CONTEXT_OPTIONS.map((opt) => {
                const isSelected = selectedContext === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedContext(opt.id)}
                    className={`w-full text-left p-3 rounded-2xl border text-xs transition-all space-y-1 ${
                      isSelected
                        ? 'bg-emerald-950/70 border-emerald-500 text-white shadow-sm'
                        : 'bg-slate-950/50 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{opt.label[language] || opt.label.en}</span>
                      {isSelected && <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {opt.description[language] || opt.description.en}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Privacy Disclosure Note */}
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 text-[11px] text-slate-400 leading-relaxed flex items-start gap-2">
              <ShieldCheck size={16} className="text-emerald-400 shrink-0 mt-0.5" />
              <span>{t.step2PrivacyNotice}</span>
            </div>

            {/* Actions */}
            <div className="pt-2 flex items-center justify-between gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentStep(1)}
                className="text-xs text-slate-400 hover:text-white"
              >
                <ArrowLeft size={14} className="mr-1" />
                <span>{t.backBtn}</span>
              </Button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSkipContext}
                  className="text-xs text-slate-400 hover:text-slate-200 underline font-medium px-2 py-1"
                >
                  {t.skipContextBtn}
                </button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveContext}
                  className="font-bold min-w-[90px]"
                >
                  <span>{t.saveContextBtn}</span>
                  <ArrowRight size={14} className="ml-1" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Choice of Guest Access vs Google Sign-In */}
        {currentStep === 3 && (
          <div className="space-y-4">
            <div>
              <h2 id="onboarding-modal-title" className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-400" />
                <span>{t.step3Title}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {t.step3Subtitle}
              </p>
            </div>

            {signInError && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800/80 text-xs text-rose-300">
                {signInError}
              </div>
            )}

            {/* Choice 1: Continue as Guest */}
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 space-y-3">
              <div>
                <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
                  {t.guestCardTitle}
                </h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {t.guestCardDesc}
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                fullWidth
                onClick={handleContinueAsGuest}
                className="font-bold flex items-center justify-center gap-2 min-h-[44px]"
              >
                <Camera size={16} />
                <span>{t.guestCardAction}</span>
              </Button>
            </div>

            {/* Choice 2: Sign In with Google */}
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 space-y-3">
              <div>
                <h3 className="text-xs font-bold text-sky-400 uppercase tracking-wide">
                  {t.authCardTitle}
                </h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {t.authCardDesc}
                </p>
              </div>
              <Button
                variant="outline"
                size="md"
                fullWidth
                disabled={isSigningIn}
                onClick={handleSignInGoogle}
                className="font-bold flex items-center justify-center gap-2 min-h-[44px] border-sky-500/40 text-sky-300 hover:bg-sky-950/40"
              >
                <LogIn size={16} />
                <span>{isSigningIn ? 'Signing in...' : t.authCardAction}</span>
              </Button>
              <p className="text-[10px] text-slate-500 leading-relaxed italic">
                {t.authCardDisclaimer}
              </p>
            </div>

            {/* Back button */}
            <div className="pt-1 flex items-center justify-start">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentStep(2)}
                className="text-xs text-slate-400 hover:text-white"
              >
                <ArrowLeft size={14} className="mr-1" />
                <span>{t.backBtn}</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
