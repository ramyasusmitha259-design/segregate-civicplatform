/**
 * Junior Explorer: Child-Friendly Educational Sorting Practice Mode.
 *
 * Teaches everyday waste identification under Solid Waste Management Rules, 2026.
 *
 * Child Privacy & Safety Constitution:
 * - 100% session-only in React state (no accounts, no persistent profiles, no PII collected).
 * - Zero child tracking, zero photos, zero voice recordings, zero third-party ads.
 * - Does NOT mutate real-world `/wasteActions` logs or RulesEngine.
 * - Gentle, supportive, encouraging tone with zero shame, fear, or guilt.
 * - Clear "I'm not sure / Ask an Adult" option for uncertain or hazardous items.
 */

import React, { useState } from 'react';
import {
  X,
  Sparkles,
  RotateCcw,
  ArrowRight,
  HelpCircle,
  CheckCircle2,
  AlertCircle,
  Smile,
  ShieldCheck,
  Apple,
  RefreshCw,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import { IndianLanguageCode } from '../../core/types/language';
import { WasteStreamId } from '../../core/types/waste';
import { INDIA_V1_STREAMS } from '../../ui/tokens/streams';
import { Button } from '../../ui/components/Button';
import { telemetryService } from '../../core/services/TelemetryService';

export interface JuniorExplorerModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: IndianLanguageCode;
  onLanguageChange?: (lang: IndianLanguageCode) => void;
}

export type QuizStreamChoice = WasteStreamId | 'not_sure';

export interface JuniorQuizItem {
  id: string;
  name: Record<IndianLanguageCode, string>;
  categoryLabel: Record<IndianLanguageCode, string>;
  correctStream: QuizStreamChoice;
  iconName: 'banana' | 'cardboard' | 'milk_pouch' | 'bandage' | 'battery' | 'mystery_liquid';
  isUnresolvedOrHazardous?: boolean;
  explanation: Record<IndianLanguageCode, string>;
  whyItMatters: Record<IndianLanguageCode, string>;
}

export const JUNIOR_EXPLORER_ITEMS: JuniorQuizItem[] = [
  {
    id: 'banana_peels',
    name: {
      en: 'Banana Peel & Fruit Scraps',
      te: 'అరటి తొక్క & పండ్ల వ్యర్థాలు',
      hi: 'केले का छिलका और फलों के टुकड़े',
    },
    categoryLabel: {
      en: 'Kitchen Food Waste',
      te: 'వంటగది ఆహార వ్యర్థాలు',
      hi: 'रसोई का जैविक कचरा',
    },
    correctStream: 'wet',
    iconName: 'banana',
    explanation: {
      en: 'Fruit peels are biodegradable organic waste. When placed in the green Wet Waste container, they naturally turn into nutrient-rich compost for plants and gardens!',
      te: 'పండ్ల తొక్కలు సహజంగా కుళ్ళిపోయే ఆహార వ్యర్థాలు. వీటిని ఆకుపచ్చ తడి చెత్త డబ్బాలో వేస్తే, మొక్కలకు ఉపయోగపడే సారవంతమైన ఎరువుగా మారుతాయి!',
      hi: 'फलों के छिलके जैविक गीला कचरा हैं। जब इन्हें हरे गीले कचरे के डिब्बे में डालते हैं, तो ये पौधों के लिए अच्छी प्राकृतिक खाद बन जाते हैं!',
    },
    whyItMatters: {
      en: 'Separating food waste keeps it away from dumps and lets mother earth turn it into healthy soil.',
      te: 'ఆహార వ్యర్థాలను వేరు చేయడం వల్ల భూమికి మేలు చేసే సహజమైన ఎరువు తయారవుతుంది.',
      hi: 'खाने के कचरे को अलग रखने से यह कचरे के ढेरों में नहीं सड़ता और पौधों को पोषण देता है।',
    },
  },
  {
    id: 'cardboard_box',
    name: {
      en: 'Clean Delivery Cardboard Box',
      te: 'శుభ్రమైన కార్డ్‌బోర్డ్ డబ్బా',
      hi: 'साफ डिलीवरी कार्डबोर्ड बॉक्स',
    },
    categoryLabel: {
      en: 'Clean Paper & Cardboard',
      te: 'శుభ్రమైన కాగితం & గట్టా',
      hi: 'साफ कागज़ और गत्ता',
    },
    correctStream: 'dry',
    iconName: 'cardboard',
    explanation: {
      en: 'Clean cardboard is dry recyclable waste! Flatten the box to save space and put it in the blue Dry Waste bin so paper mills can make new boxes.',
      te: 'శుభ్రమైన కార్డ్‌బోర్డ్ పునర్వినియోగించదగిన పొడి వ్యర్థం! స్థలం ఆదా చేయడానికి దీన్ని మడతపెట్టి నీలిరంగు పొడి చెత్త డబ్బాలో వేయండి.',
      hi: 'साफ गत्ता रीसायकल होने वाला सूखा कचरा है! जगह बचाने के लिए इसे चपटा करें और नीले सूखे कचरे के डिब्बे में डालें ताकि नए डिब्बे बन सकें।',
    },
    whyItMatters: {
      en: 'Recycling cardboard and paper saves trees, clean water, and energy.',
      te: 'కార్డ్‌బోర్డ్‌ను రీసైక్లింగ్ చేయడం వల్ల చెట్లను కాపాడవచ్చు మరియు అడవులను రక్షించవచ్చు.',
      hi: 'कागज़ और गत्ते को रीसायकल करने से पेड़ों की कटाई रुकती है और पानी व बिजली की बचत होती है।',
    },
  },
  {
    id: 'plastic_milk_pouch',
    name: {
      en: 'Empty Plastic Milk Pouch',
      te: 'ఖాళీ పాల ప్యాకెట్ (ప్లాస్టిక్)',
      hi: 'दूध का खाली प्लास्टिक पैकेट',
    },
    categoryLabel: {
      en: 'Clean Recyclable Plastic',
      te: 'శుభ్రమైన రీసైక్లబుల్ ప్లాస్టిక్',
      hi: 'साफ रीसायकल होने वाला प्लास्टिक',
    },
    correctStream: 'dry',
    iconName: 'milk_pouch',
    explanation: {
      en: 'Give the empty milk pouch a quick rinse with water, let it dry, and place it in the blue Dry Waste bin for plastic recycling.',
      te: 'పాల ప్యాకెట్‌ను కొద్దిగా నీటితో కడిగి ఆరబెట్టిన తర్వాత, ప్లాస్టిక్ రీసైక్లింగ్ కోసం నీలిరంగు పొడి చెత్త డబ్బాలో వేయండి.',
      hi: 'दूध के पैकेट को थोड़े पानी से धोकर सुखा लें, फिर प्लास्टिक रीसाइक्लिंग के लिए नीले सूखे कचरे के डिब्बे में डालें।',
    },
    whyItMatters: {
      en: 'Rinsing keeps recycling clean and odor-free so recyclers can transform it into useful items.',
      te: 'కడగడం వల్ల దుర్వాసన రాదు మరియు రీసైక్లర్లు సులభంగా కొత్త వస్తువులుగా మార్చగలరు.',
      hi: 'साफ धोने से दुर्गंध नहीं आती और प्लास्टिक को आसानी से दोबारा काम में लाया जा सकता है।',
    },
  },
  {
    id: 'used_bandage',
    name: {
      en: 'Used Adhesive Bandage / Cotton',
      te: 'వాడిన బ్యాండేజ్ / మెడికల్ దూది',
      hi: 'इस्तेमाल किया हुआ बैंडेज / कॉटन',
    },
    categoryLabel: {
      en: 'Sanitary Waste',
      te: 'శానిటరీ వ్యర్థాలు',
      hi: 'सैनिटरी अपशिष्ट',
    },
    correctStream: 'sanitary',
    iconName: 'bandage',
    explanation: {
      en: 'Used bandages are sanitary waste. Under Indian rules, wrap them securely in paper and mark with a red cross (+) so waste collectors know to handle them with extra care.',
      te: 'వాడిన బ్యాండేజ్ శానిటరీ వ్యర్థం. జాతీయ నిబంధనల ప్రకారం, దీన్ని కాగితంలో చుట్టి, ఎరుపు రంగు గుర్తు (+) వేసి ప్రత్యేకంగా అందించాలి.',
      hi: 'इस्तेमाल किए गए बैंडेज सैनिटरी कचरा हैं। नियमों के अनुसार, इन्हें कागज़ में लपेटें और लाल निशान (+) लगाकर अलग दें।',
    },
    whyItMatters: {
      en: 'Wrapping sanitary waste and marking with a red cross protects our hardworking sanitation helpers from germs and infections.',
      te: 'శానిటరీ వ్యర్థాలను కాగితంలో చుట్టి ఎరుపు గుర్తు వేయడం వల్ల పారిశుద్ధ్య కార్మికులు రోగాల బారిన పడకుండా ఉంటారు.',
      hi: 'सैनिटरी कचरे को कागज़ में लपेटकर लाल निशान लगाने से हमारे सफाई मित्रों की सेहत सुरक्षित रहती है।',
    },
  },
  {
    id: 'dry_cell_battery',
    name: {
      en: 'AA Torch Battery (Used)',
      te: 'వాడిన AA టార్చ్ బ్యాటరీ',
      hi: 'इस्तेमाल की गई AA टॉर्च बैटरी',
    },
    categoryLabel: {
      en: 'Special-Care Household Hazard',
      te: 'ప్రత్యేక శ్రద్ధ గృహ ప్రమాదకర వ్యర్థం',
      hi: 'विशेष देखभाल घरेलू खतरनाक कचरा',
    },
    correctStream: 'special_care',
    iconName: 'battery',
    explanation: {
      en: 'Batteries contain metals and chemicals that must NEVER be mixed with food or compost bins. Store them dry in a box and hand them over during battery collection drives!',
      te: 'బ్యాటరీలలో రసాయనాలు ఉంటాయి, కాబట్టి వీటిని సాధారణ లేదా తడి చెత్త డబ్బాల్లో ఎప్పుడూ వేయకూడదు! ప్రత్యేక బ్యాటరీ సేకరణలో ఇవ్వాలి.',
      hi: 'बैटरी में रासायनिक तत्व होते हैं, इसलिए इन्हें कभी भी सामान्य कचरे या गीले डिब्बे में न फेंकें! अलग सुरक्षित रखें।',
    },
    whyItMatters: {
      en: 'Batteries can cause fire sparks in waste trucks and leak chemicals into soil if thrown in open dumps.',
      te: 'బ్యాటరీల వల్ల చెత్త వాహనాలలో మంటలు రావచ్చు మరియు నేలలో విష రసాయనాలు కలవకుండా ప్రత్యేక జాగ్రత్త అవసరం.',
      hi: 'बैटरी से कचरा गाड़ियों में चिंगारी लग सकती है और रसायन ज़मीन में जा सकते हैं, इसलिए विशेष देखभाल जरूरी है।',
    },
  },
  {
    id: 'mystery_liquid_broken_mug',
    name: {
      en: 'Unmarked Bottle with Unknown Liquid',
      te: 'గుర్తు తెలియని ద్రవం ఉన్న సీసా / పగిలిన పింగాణీ',
      hi: 'अज्ञात तरल की बोतल / टूटी क्रॉकरी',
    },
    categoryLabel: {
      en: 'Ambiguous & Hazardous / Ask an Adult',
      te: 'అస్పష్టమైన & ప్రమాదకరమైన / పెద్దలను అడగండి',
      hi: 'अस्पष्ट व खतरनाक / बड़ों से पूछें',
    },
    correctStream: 'not_sure',
    iconName: 'mystery_liquid',
    isUnresolvedOrHazardous: true,
    explanation: {
      en: 'Whenever an item has unknown liquids, sharp broken edges, or unclear markings, never guess! The safest and smartest choice is always to Ask an Adult and check verified local guidelines.',
      te: 'గుర్తు తెలియని ద్రవాలు లేదా పదునైన పగిలిన అంచులు ఉన్నప్పుడు అస్సలు ఊహించకూడదు! బాధ్యతాయుతమైన పెద్దలను అడిగి తెలుసుకోవడమే అత్యంత సురక్షితమైన మార్గం.',
      hi: 'जब किसी बोतल में अज्ञात तरल हो या टूटी धारदार चीजें हों, तो कभी अनुमान न लगाएं! सबसे सुरक्षित और सही तरीका है कि किसी बड़े से पूछें।',
    },
    whyItMatters: {
      en: 'Pausing and asking an adult protects you, your family, and sanitation workers from cuts or chemical spills.',
      te: 'సందేహం ఉన్నప్పుడు ఊహించకుండా పెద్దలను అడగడం వల్ల ప్రమాదాలు జరగకుండా ఉంటాయి.',
      hi: 'संदेह होने पर बड़ों से पूछने से दुर्घटनाएं टलती हैं और सभी सुरक्षित रहते हैं।',
    },
  },
];

export const JuniorExplorerModal: React.FC<JuniorExplorerModalProps> = ({
  isOpen,
  onClose,
  language = 'en',
  onLanguageChange,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedChoice, setSelectedChoice] = useState<QuizStreamChoice | null>(null);
  const [hasAnswered, setHasAnswered] = useState<boolean>(false);
  const [score, setScore] = useState<number>(0);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [attempts, setAttempts] = useState<number>(0);

  if (!isOpen) return null;

  const currentItem = JUNIOR_EXPLORER_ITEMS[currentIndex];
  const isLastQuestion = currentIndex === JUNIOR_EXPLORER_ITEMS.length - 1;

  const handleSelectChoice = (choice: QuizStreamChoice) => {
    if (hasAnswered && selectedChoice === choice) return;
    setSelectedChoice(choice);
    setHasAnswered(true);
    setAttempts((prev) => prev + 1);

    const isCorrect = choice === currentItem.correctStream;
    if (isCorrect) {
      setScore((prev) => prev + 1);
    }
  };

  const handleTryAgain = () => {
    setSelectedChoice(null);
    setHasAnswered(false);
  };

  const handleNextQuestion = () => {
    if (isLastQuestion) {
      setIsCompleted(true);
      // Track aggregate completion without individual child answer history
      telemetryService.track('junior_explorer_completed', {
        completedQuestions: JUNIOR_EXPLORER_ITEMS.length,
        language,
      });
    } else {
      setCurrentIndex((prev) => prev + 1);
      setSelectedChoice(null);
      setHasAnswered(false);
    }
  };

  const handleRestartQuiz = () => {
    setCurrentIndex(0);
    setSelectedChoice(null);
    setHasAnswered(false);
    setScore(0);
    setIsCompleted(false);
    setAttempts(0);
    telemetryService.track('junior_explorer_started', {
      language,
    });
  };

  const handleExit = () => {
    telemetryService.track('junior_explorer_exited', {
      completedQuestions: currentIndex,
      language,
    });
    onClose();
  };

  // Render Item Visual Illustration
  const renderItemIllustration = (iconName: JuniorQuizItem['iconName']) => {
    switch (iconName) {
      case 'banana':
        return (
          <div className="w-20 h-20 rounded-3xl bg-emerald-950/60 border-2 border-emerald-500/40 flex items-center justify-center text-4xl shadow-inner">
            🍌
          </div>
        );
      case 'cardboard':
        return (
          <div className="w-20 h-20 rounded-3xl bg-blue-950/60 border-2 border-blue-500/40 flex items-center justify-center text-4xl shadow-inner">
            📦
          </div>
        );
      case 'milk_pouch':
        return (
          <div className="w-20 h-20 rounded-3xl bg-cyan-950/60 border-2 border-cyan-500/40 flex items-center justify-center text-4xl shadow-inner">
            🥛
          </div>
        );
      case 'bandage':
        return (
          <div className="w-20 h-20 rounded-3xl bg-amber-950/60 border-2 border-amber-500/40 flex items-center justify-center text-4xl shadow-inner">
            🩹
          </div>
        );
      case 'battery':
        return (
          <div className="w-20 h-20 rounded-3xl bg-purple-950/60 border-2 border-purple-500/40 flex items-center justify-center text-4xl shadow-inner">
            🔋
          </div>
        );
      case 'mystery_liquid':
        return (
          <div className="w-20 h-20 rounded-3xl bg-rose-950/60 border-2 border-rose-500/40 flex items-center justify-center text-4xl shadow-inner">
            ❓
          </div>
        );
      default:
        return (
          <div className="w-20 h-20 rounded-3xl bg-slate-800 flex items-center justify-center text-3xl">
            ✨
          </div>
        );
    }
  };

  const streamButtons: {
    id: QuizStreamChoice;
    label: Record<IndianLanguageCode, string>;
    color: string;
    border: string;
    bg: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'wet',
      label: {
        en: 'Wet Waste (Green Bin)',
        te: 'తడి చెత్త (ఆకుపచ్చ డబ్బా)',
        hi: 'गीला कचरा (हरा डिब्बा)',
      },
      color: 'text-emerald-400',
      border: 'border-emerald-500',
      bg: 'bg-emerald-950/40',
      icon: <Apple size={18} className="text-emerald-400 shrink-0" />,
    },
    {
      id: 'dry',
      label: {
        en: 'Dry Waste (Blue Bin)',
        te: 'పొడి చెత్త (నీలిరంగు డబ్బా)',
        hi: 'सूखा कचरा (नीला डिब्बा)',
      },
      color: 'text-blue-400',
      border: 'border-blue-500',
      bg: 'bg-blue-950/40',
      icon: <RefreshCw size={18} className="text-blue-400 shrink-0" />,
    },
    {
      id: 'sanitary',
      label: {
        en: 'Sanitary Waste (Red Cross +)',
        te: 'శానిటరీ వ్యర్థాలు (ఎరుపు గుర్తు +)',
        hi: 'सैनिटरी कचरा (लाल निशान +)',
      },
      color: 'text-amber-400',
      border: 'border-amber-500',
      bg: 'bg-amber-950/40',
      icon: <ShieldAlert size={18} className="text-amber-400 shrink-0" />,
    },
    {
      id: 'special_care',
      label: {
        en: 'Special-Care (Batteries/Hazard)',
        te: 'ప్రత్యేక శ్రద్ధ (బ్యాటరీలు/ప్రమాదం)',
        hi: 'विशेष देखभाल (बैटरी/खतरा)',
      },
      color: 'text-purple-400',
      border: 'border-purple-500',
      bg: 'bg-purple-950/40',
      icon: <AlertTriangle size={18} className="text-purple-400 shrink-0" />,
    },
    {
      id: 'not_sure',
      label: {
        en: "I'm Not Sure / Ask an Adult 👨‍👩‍👧",
        te: 'నాకు తెలియదు / పెద్దలను అడగండి 👨‍👩‍👧',
        hi: 'मुझे नहीं पता / बड़ों से पूछें 👨‍👩‍👧',
      },
      color: 'text-indigo-300',
      border: 'border-indigo-400',
      bg: 'bg-indigo-950/40',
      icon: <HelpCircle size={18} className="text-indigo-300 shrink-0" />,
    },
  ];

  const isChoiceCorrect = selectedChoice === currentItem.correctStream;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="junior-explorer-heading"
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-md max-h-[94vh] bg-slate-900 border border-slate-700/80 rounded-3xl flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header Bar */}
        <div className="px-5 py-3.5 bg-slate-850 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 text-lg">
              🌟
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="junior-explorer-heading" className="text-sm font-bold text-white tracking-tight">
                  {language === 'te'
                    ? 'జూనియర్ ఎక్స్‌ప్లోరర్'
                    : language === 'hi'
                    ? 'जूनियर एक्सप्लोरर'
                    : 'Junior Explorer'}
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 uppercase tracking-wider">
                  Practice Mode
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {language === 'te'
                  ? 'పిల్లల కోసం సులభమైన వ్యర్థాల అభ్యాసం'
                  : language === 'hi'
                  ? 'बच्चों के लिए मजेदार कचरा छंटाई अभ्यास'
                  : 'Fun, child-friendly sorting practice'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Language Toggle */}
            {onLanguageChange && (
              <div className="flex items-center bg-slate-800 rounded-xl p-0.5 border border-slate-700 text-[10px]">
                {(['en', 'te', 'hi'] as IndianLanguageCode[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onLanguageChange(code)}
                    className={`px-1.5 py-0.5 rounded-lg font-medium transition-all ${
                      language === code ? 'bg-emerald-600 text-white font-bold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {code.toUpperCase()}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleExit}
              aria-label={
                language === 'te'
                  ? 'ఎక్స్‌ప్లోరర్ నుండి నిష్క్రమించండి'
                  : language === 'hi'
                  ? 'एक्सप्लोरर से बाहर निकलें'
                  : 'Exit Junior Explorer'
              }
              className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-400 hover:text-white active:scale-95 transition-all min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!isCompleted ? (
            <>
              {/* Progress & Item Counter */}
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-slate-300">
                  {language === 'te'
                    ? `అంశం ${currentIndex + 1} / ${JUNIOR_EXPLORER_ITEMS.length}`
                    : language === 'hi'
                    ? `वस्तु ${currentIndex + 1} / ${JUNIOR_EXPLORER_ITEMS.length}`
                    : `Item ${currentIndex + 1} of ${JUNIOR_EXPLORER_ITEMS.length}`}
                </span>
                <span className="text-emerald-400 font-medium">
                  {language === 'te' ? `స్కోర్: ${score}` : language === 'hi' ? `स्कोर: ${score}` : `Score: ${score}`}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-300"
                  style={{ width: `${((currentIndex + 1) / JUNIOR_EXPLORER_ITEMS.length) * 100}%` }}
                />
              </div>

              {/* Item Card with Illustration */}
              <div className="bg-slate-800/60 border border-slate-700/60 rounded-3xl p-5 flex flex-col items-center text-center space-y-3 shadow-md">
                {renderItemIllustration(currentItem.iconName)}
                <div>
                  <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wide">
                    {currentItem.categoryLabel[language] || currentItem.categoryLabel.en}
                  </span>
                  <h3 className="text-lg font-bold text-white mt-0.5">
                    {currentItem.name[language] || currentItem.name.en}
                  </h3>
                </div>
                <p className="text-xs text-slate-300 max-w-xs leading-relaxed">
                  {language === 'te'
                    ? 'ఈ వస్తువును ఏ డబ్బాలో వేయాలి? సరైన విభాగాన్ని ఎంచుకోండి:'
                    : language === 'hi'
                    ? 'इस वस्तु को किस डिब्बे में डालना चाहिए? सही विकल्प चुनें:'
                    : 'Where should this item go? Choose the best waste stream:'}
                </p>
              </div>

              {/* Four Streams + "I'm not sure" Options */}
              <div className="space-y-2 pt-1">
                {streamButtons.map((btn) => {
                  const isSelected = selectedChoice === btn.id;
                  const isCorrectStream = btn.id === currentItem.correctStream;

                  let buttonStyle = 'bg-slate-800/60 border-slate-700 text-slate-200 hover:border-slate-600';
                  if (hasAnswered) {
                    if (isSelected) {
                      buttonStyle = isCorrectStream
                        ? 'bg-emerald-950/70 border-emerald-500 text-white font-bold ring-2 ring-emerald-500/30'
                        : 'bg-rose-950/70 border-rose-500 text-rose-200 font-bold';
                    } else if (isCorrectStream && selectedChoice !== null) {
                      // Highlight correct answer gently if mistake was made
                      buttonStyle = 'bg-emerald-950/40 border-emerald-600 text-emerald-300 font-medium';
                    } else {
                      buttonStyle = 'opacity-40 bg-slate-900 border-slate-800 text-slate-500';
                    }
                  }

                  return (
                    <button
                      key={btn.id}
                      type="button"
                      disabled={hasAnswered}
                      onClick={() => handleSelectChoice(btn.id)}
                      className={`w-full p-3 rounded-2xl border text-xs flex items-center justify-between transition-all min-h-[48px] active:scale-[0.99] ${buttonStyle}`}
                    >
                      <div className="flex items-center gap-2.5">
                        {btn.icon}
                        <span className="font-semibold text-left">{btn.label[language] || btn.label.en}</span>
                      </div>
                      {hasAnswered && isCorrectStream && (
                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                      )}
                      {hasAnswered && isSelected && !isCorrectStream && (
                        <AlertCircle size={16} className="text-rose-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Feedback and Explanation Box after answering */}
              {hasAnswered && (
                <div
                  className={`p-4 rounded-2xl border space-y-2 text-xs leading-relaxed animate-in fade-in duration-200 ${
                    isChoiceCorrect
                      ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
                      : 'bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm">
                    {isChoiceCorrect ? (
                      <>
                        <Smile size={18} className="text-emerald-400" />
                        <span className="text-emerald-300">
                          {language === 'te'
                            ? 'చాలా బాగుంది! సరైన సమాధానం!'
                            : language === 'hi'
                            ? 'बहुत बढ़िया! बिल्कुल सही जवाब!'
                            : 'Great job! Spot on!'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={18} className="text-amber-400" />
                        <span className="text-amber-300">
                          {language === 'te'
                            ? 'మంచి ప్రయత్నం! వివరాలు తెలుసుకుందాం:'
                            : language === 'hi'
                            ? 'अच्छा प्रयास! आइए इसे समझें:'
                            : "Good try! Here is how it works:"}
                        </span>
                      </>
                    )}
                  </div>

                  <p className="text-slate-300 text-xs">
                    {currentItem.explanation[language] || currentItem.explanation.en}
                  </p>

                  <div className="pt-1.5 border-t border-slate-700/50 text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-300">
                      {language === 'te' ? 'ఇది ఎందుకు ముఖ్యం: ' : language === 'hi' ? 'यह क्यों जरूरी है: ' : 'Why this matters: '}
                    </span>
                    {currentItem.whyItMatters[language] || currentItem.whyItMatters.en}
                  </div>

                  {/* Actions: Try Again (if wrong) or Next Item */}
                  <div className="flex items-center justify-end gap-2 pt-2">
                    {!isChoiceCorrect && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleTryAgain}
                        className="flex items-center gap-1.5 text-xs"
                      >
                        <RotateCcw size={14} />
                        <span>{language === 'te' ? 'మళ్లీ ప్రయత్నించండి' : language === 'hi' ? 'पुनः प्रयास करें' : 'Try Again'}</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleNextQuestion}
                      className="flex items-center gap-1.5 text-xs font-bold"
                    >
                      <span>
                        {isLastQuestion
                          ? language === 'te'
                            ? 'అభ్యాసం పూర్తి చేయండి'
                            : language === 'hi'
                            ? 'अभ्यास पूरा करें'
                            : 'Finish Practice'
                          : language === 'te'
                          ? 'తరువాతి అంశం'
                          : language === 'hi'
                          ? 'अगली वस्तु'
                          : 'Next Item'}
                      </span>
                      <ArrowRight size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Practice Completion Screen */
            <div className="py-6 flex flex-col items-center text-center space-y-4">
              <div className="w-20 h-20 rounded-3xl bg-amber-500/20 border-2 border-amber-500/40 flex items-center justify-center text-4xl shadow-lg">
                🏆
              </div>

              <div>
                <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                  {language === 'te' ? 'అభ్యాసం పూర్తయింది' : language === 'hi' ? 'अभ्यास संपन्न' : 'Practice Complete'}
                </span>
                <h3 className="text-xl font-bold text-white mt-1">
                  {language === 'te'
                    ? 'మీరు జూనియర్ ఎక్స్‌ప్లోరర్ బ్యాడ్జ్ పొందారు!'
                    : language === 'hi'
                    ? 'आपने जूनियर एक्सप्लोरर बैज प्राप्त किया!'
                    : 'Junior Explorer Badge Earned!'}
                </h3>
                <p className="text-xs text-slate-300 mt-2 max-w-xs leading-relaxed">
                  {language === 'te'
                    ? `మీరు ${JUNIOR_EXPLORER_ITEMS.length} అంశాలలో ${score} సరిగ్గా గుర్తించారు. చెత్తను జాగ్రత్తగా వేరు చేయడం మనందరి బాధ్యత!`
                    : language === 'hi'
                    ? `आपने ${JUNIOR_EXPLORER_ITEMS.length} में से ${score} वस्तुओं को सही पहचाना। सही छंटाई सभी की सुरक्षा के लिए जरूरी है!`
                    : `You identified ${score} out of ${JUNIOR_EXPLORER_ITEMS.length} items correctly. Understanding waste keeps our homes and helpers safe!`}
                </p>
              </div>

              {/* Honest Educational Disclaimer */}
              <div className="p-3.5 rounded-2xl bg-slate-800/40 border border-slate-700/50 text-[11px] text-slate-400 max-w-xs text-left leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold text-slate-300 mb-1">
                  <ShieldCheck size={14} className="text-emerald-400" />
                  <span>
                    {language === 'te'
                      ? 'విద్యా అవగాహన సూచన'
                      : language === 'hi'
                      ? 'शैक्षणिक सूचना'
                      : 'Educational Practice Notice'}
                  </span>
                </div>
                {language === 'te'
                  ? 'ఈ క్విజ్ అవగాహన కోసం మాత్రమే. ఇది నిజమైన చెత్త రికార్డులను ప్రభావితం చేయదు మరియు వ్యక్తిగత వివరాలను సేకరించదు.'
                  : language === 'hi'
                  ? 'यह अभ्यास केवल सीखने के लिए है। यह वास्तविक कचरा रिकॉर्ड को प्रभावित नहीं करता और न ही बच्चों की कोई जानकारी सहेजता है।'
                  : 'This quiz is solely for educational practice under SWM 2026. It never modifies real household action logs or records personal child data.'}
              </div>

              {/* Bottom Buttons */}
              <div className="w-full flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  fullWidth
                  onClick={handleRestartQuiz}
                  className="flex items-center justify-center gap-2 text-xs font-semibold min-h-[48px]"
                >
                  <RotateCcw size={16} />
                  <span>
                    {language === 'te'
                      ? 'మళ్లీ సాధన చేయండి'
                      : language === 'hi'
                      ? 'पुनः अभ्यास करें'
                      : 'Practise Again'}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  fullWidth
                  onClick={handleExit}
                  className="flex items-center justify-center gap-2 text-xs font-bold min-h-[48px]"
                >
                  <span>
                    {language === 'te'
                      ? 'యాప్‌కు తిరిగి వెళ్లండి'
                      : language === 'hi'
                      ? 'ऐप पर वापस जाएं'
                      : 'Back to App'}
                  </span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
