/**
 * Product Improvement Suggestion Modal.
 *
 * Provides a dedicated channel for users to suggest general app improvements,
 * report missing taxonomy items, confusing instructions, or accessibility issues.
 *
 * Architectural & Privacy Safeguards:
 * - Strictly separated from AI classification accuracy feedback.
 * - Works for guest visitors and authenticated users without forced registration.
 * - Enforces character limits (up to 250 characters), validation, and tag sanitization.
 * - Discloses that dedicated customer support email is not yet configured for this prototype.
 * - Never mutates RulesEngine, classifications, or verified waste action logs.
 */

import React, { useState } from 'react';
import {
  X,
  MessageSquarePlus,
  Send,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  RotateCcw,
  Sparkles,
  Shield,
  Layers,
  FileQuestion,
  Lightbulb,
  Eye,
} from 'lucide-react';
import { IndianLanguageCode } from '../../core/types/language';
import { SuggestionCategory, UserSuggestionSubmission } from '../../core/types/telemetry';
import { Button } from '../../ui/components/Button';
import { telemetryService } from '../../core/services/TelemetryService';
import { auth } from '../../lib/firebase/config';

export interface ProductSuggestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: IndianLanguageCode;
  onLanguageChange?: (lang: IndianLanguageCode) => void;
}

export interface SuggestionCategoryOption {
  id: SuggestionCategory;
  label: Record<IndianLanguageCode, string>;
  icon: React.ReactNode;
}

export const SUGGESTION_CATEGORIES: SuggestionCategoryOption[] = [
  {
    id: 'missing_item',
    label: {
      en: 'Missing Waste Item',
      te: 'మిస్సయిన చెత్త వస్తువు',
      hi: 'छूटी हुई कचरा वस्तु',
    },
    icon: <Layers size={16} className="text-blue-400 shrink-0" />,
  },
  {
    id: 'confusing_instructions',
    label: {
      en: 'Confusing or Unclear Instructions',
      te: 'అస్పష్టమైన లేదా గందరగోళ సూచనలు',
      hi: 'अस्पष्ट या भ्रमित करने वाले निर्देश',
    },
    icon: <FileQuestion size={16} className="text-amber-400 shrink-0" />,
  },
  {
    id: 'feature_request',
    label: {
      en: 'Feature Suggestion or Idea',
      te: 'కొత్త ఫీచర్ సూచన లేదా ఆలోచన',
      hi: 'सुझाव या नया फीचर विचार',
    },
    icon: <Lightbulb size={16} className="text-emerald-400 shrink-0" />,
  },
  {
    id: 'accessibility',
    label: {
      en: 'Accessibility or Language Issue',
      te: 'యాక్సెస్ లేదా భాష సమస్య',
      hi: 'पहुंच या भाषा संबंधी समस्या',
    },
    icon: <Eye size={16} className="text-purple-400 shrink-0" />,
  },
  {
    id: 'other',
    label: {
      en: 'Other Improvement',
      te: 'ఇతర అభిప్రాయం',
      hi: 'अन्य सुधार',
    },
    icon: <MessageSquarePlus size={16} className="text-slate-400 shrink-0" />,
  },
];

export const ProductSuggestionModal: React.FC<ProductSuggestionModalProps> = ({
  isOpen,
  onClose,
  language = 'en',
  onLanguageChange,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<SuggestionCategory>('missing_item');
  const [description, setDescription] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const charCount = description.length;
  const maxChars = 250;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmed = description.trim();
    if (!trimmed) {
      setErrorMessage(
        language === 'te'
          ? 'దయచేసి మీ సూచనను నమోదు చేయండి.'
          : language === 'hi'
          ? 'कृपया अपना सुझाव दर्ज करें।'
          : 'Please enter a brief description of your suggestion.'
      );
      return;
    }

    if (trimmed.length > maxChars) {
      setErrorMessage(
        language === 'te'
          ? 'సూచన గరిష్టంగా 250 అక్షరాల లోపు ఉండాలి.'
          : language === 'hi'
          ? 'सुझाव अधिकतम 250 अक्षरों का होना चाहिए।'
          : 'Suggestion must not exceed 250 characters.'
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      // Retrieve optional auth token if user is signed in
      let idToken: string | undefined;
      if (auth?.currentUser) {
        try {
          idToken = await auth.currentUser.getIdToken();
        } catch {
          // Send as guest visitor
        }
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/suggestions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category: selectedCategory,
          description: trimmed,
          language,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to submit suggestion');
      }

      const resData = await res.json().catch(() => ({}));

      // Dual-persistence: Also sync to Firestore for multi-instance Cloud Run durability
      if (resData?.id) {
        try {
          const { doc, setDoc } = await import('firebase/firestore');
          const { db } = await import('../../lib/firebase/config');
          if (db) {
            const docPayload = {
              id: resData.id,
              category: selectedCategory,
              description: trimmed,
              language,
              timestamp: Date.now(),
              isGuest: !auth?.currentUser,
              ...(auth?.currentUser?.uid ? { userId: auth.currentUser.uid } : {}),
            };
            try {
              await setDoc(doc(db, 'productSuggestions', resData.id), docPayload);
            } catch {
              // One immediate retry on transient network glitch
              await new Promise((r) => setTimeout(r, 400));
              await setDoc(doc(db, 'productSuggestions', resData.id), docPayload);
            }
          }
        } catch (firestoreErr) {
          // Secondary cloud sync failure is non-blocking since primary API succeeded
          console.debug('[Suggestion Sync] Non-blocking cloud sync notice:', firestoreErr);
        }
      }

      // Track telemetry event
      telemetryService.track('general_suggestion_submitted', {
        suggestionCategory: selectedCategory,
        suggestionLength: trimmed.length,
        language,
      });

      setIsSuccess(true);
    } catch (err: any) {
      setErrorMessage(
        language === 'te'
          ? 'ప్రస్తుతం మీ సూచనను సమర్పించడం సాధ్యం కాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.'
          : language === 'hi'
          ? 'सुझाव सबमिट नहीं हो सका। कृपया पुनः प्रयास करें।'
          : 'Could not submit your suggestion right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setDescription('');
    setSelectedCategory('missing_item');
    setIsSuccess(false);
    setErrorMessage(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="suggestion-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-md max-h-[92vh] bg-slate-900 border border-slate-700/80 rounded-3xl flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header Bar */}
        <div className="px-5 py-3.5 bg-slate-850 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <MessageSquarePlus size={18} />
            </div>
            <div>
              <h2 id="suggestion-modal-title" className="text-sm font-bold text-white tracking-tight">
                {language === 'te'
                  ? 'మెరుగుదల సూచనను పంపండి'
                  : language === 'hi'
                  ? 'सुझाव या सुधार भेजें'
                  : 'Suggest an Improvement'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {language === 'te'
                  ? 'యాప్ మరియు చెత్త విభజనను మెరుగుపరచండి'
                  : language === 'hi'
                  ? 'ऐप और कचरा वर्गीकरण को बेहतर बनाएं'
                  : 'Help improve waste segregation in Segregate'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close suggestion modal"
            className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-400 hover:text-white active:scale-95 transition-all min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!isSuccess ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Category Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  {language === 'te' ? 'సూచన వర్గం' : language === 'hi' ? 'सुझाव श्रेणी' : 'Suggestion Category'}
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {SUGGESTION_CATEGORIES.map((cat) => {
                    const isSelected = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`w-full p-2.5 rounded-xl border text-xs flex items-center gap-2.5 transition-all text-left min-h-[44px] ${
                          isSelected
                            ? 'bg-emerald-950/70 border-emerald-500 text-white font-semibold ring-1 ring-emerald-500/40'
                            : 'bg-slate-800/40 border-slate-700/60 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {cat.icon}
                        <span>{cat.label[language] || cat.label.en}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Textarea Description */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="suggestion-description" className="font-semibold text-slate-300">
                    {language === 'te'
                      ? 'వివరణ (గరిష్టంగా 250 అక్షరాలు)'
                      : language === 'hi'
                      ? 'विवरण (अधिकतम 250 अक्षर)'
                      : 'Description (max 250 characters)'}
                  </label>
                  <span className={`text-[11px] ${charCount > maxChars ? 'text-rose-400 font-bold' : 'text-slate-400'}`}>
                    {charCount} / {maxChars}
                  </span>
                </div>
                <textarea
                  id="suggestion-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value.slice(0, maxChars))}
                  rows={4}
                  placeholder={
                    language === 'te'
                      ? 'ఉదాహరణకు: తప్పిపోయిన చెత్త వస్తువు పేరు లేదా స్పష్టత అవసరమైన సూచన...'
                      : language === 'hi'
                      ? 'उदाहरण: छूटी हुई वस्तु का नाम या ऐसा निर्देश जिसमें स्पष्टता की आवश्यकता है...'
                      : 'e.g. A waste item you couldn\'t find, or an instruction that was hard to follow...'
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-2xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none leading-relaxed"
                />
              </div>

              {/* Honest Customer Support Status Notice */}
              <div className="p-3 rounded-2xl bg-slate-800/40 border border-slate-700/50 text-[11px] text-slate-400 space-y-1 leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold text-slate-300">
                  <Shield size={14} className="text-emerald-400 shrink-0" />
                  <span>
                    {language === 'te'
                      ? 'కస్టమర్ సపోర్ట్ సమాచారం'
                      : language === 'hi'
                      ? 'ग्राहक सहायता सूचना'
                      : 'Customer Support Transparency'}
                  </span>
                </div>
                <p>
                  {language === 'te'
                    ? 'ఈ ప్రయోగాత్మక వెర్షన్‌లో ప్రత్యేక కస్టమర్ సపోర్ట్ ఇమెయిల్ ఇంకా కాన్ఫిగర్ చేయబడలేదు. మీ సలహాలు సమీక్షించబడతాయి మరియు ప్రైవసీ నిబంధనల ప్రకారం రక్షించబడతాయి.'
                    : language === 'hi'
                    ? 'इस प्रोटोटाइप के लिए समर्पित ग्राहक सहायता ईमेल अभी कॉन्फ़िगर नहीं की गई है। आपके सुझावों की समीक्षा की जाएगी और नियमों के तहत सुरक्षित रखा जाएगा।'
                    : 'A dedicated customer support email channel is not yet configured for this prototype. Submissions are reviewed securely by the administrator.'}
                </p>
              </div>

              {/* Error Banner */}
              {errorMessage && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-xs text-rose-200 flex items-center justify-between">
                  <span>{errorMessage}</span>
                  <button
                    type="button"
                    onClick={() => setErrorMessage(null)}
                    className="text-rose-400 font-bold ml-2 px-1"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetAndClose}
                  className="text-xs"
                >
                  {language === 'te' ? 'రద్దు చేయండి' : language === 'hi' ? 'रद्द करें' : 'Cancel'}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmitting || charCount === 0 || charCount > maxChars}
                  className="flex items-center gap-1.5 text-xs font-bold min-h-[44px]"
                >
                  <Send size={14} />
                  <span>
                    {isSubmitting
                      ? language === 'te'
                        ? 'సమర్పిస్తోంది...'
                        : language === 'hi'
                        ? 'सबमिट हो रहा है...'
                        : 'Submitting...'
                      : language === 'te'
                      ? 'సూచనను పంపండి'
                      : language === 'hi'
                      ? 'सुझाव भेजें'
                      : 'Submit Suggestion'}
                  </span>
                </Button>
              </div>
            </form>
          ) : (
            /* Success Confirmation Screen */
            <div className="py-6 flex flex-col items-center text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border-2 border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <CheckCircle2 size={36} />
              </div>

              <div>
                <h3 className="text-base font-bold text-white">
                  {language === 'te'
                    ? 'ధన్యవాదాలు! మీ సూచన అందింది'
                    : language === 'hi'
                    ? 'धन्यवाद! आपका सुझाव प्राप्त हुआ'
                    : 'Thank You! Suggestion Received'}
                </h3>
                <p className="text-xs text-slate-300 mt-1 max-w-xs leading-relaxed">
                  {language === 'te'
                    ? 'మీ ఆలోచన భారతదేశ వ్యర్థాల విభజన అనుభవాన్ని మరింత మెరుగ్గా మార్చడానికి సహాయపడుతుంది.'
                    : language === 'hi'
                    ? 'आपका सुझाव भारत में कचरा छंटाई अनुभव को और बेहतर बनाने में मदद करेगा।'
                    : 'Your suggestion helps make household waste segregation clearer and easier for everyone.'}
                </p>
              </div>

              <div className="w-full pt-2">
                <Button
                  type="button"
                  variant="primary"
                  fullWidth
                  onClick={handleResetAndClose}
                  className="text-xs font-bold min-h-[48px]"
                >
                  {language === 'te' ? 'పూర్తయింది' : language === 'hi' ? 'सम्पन्न' : 'Done'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
